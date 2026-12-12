'use client';

import Link from 'next/link';
import { Fragment, useMemo, useState, useTransition, type ReactNode } from 'react';
import { IoChevronDown, IoChevronForward, IoFunnel } from 'react-icons/io5';
import { LuThumbsDown, LuThumbsUp } from 'react-icons/lu';

import {
  deleteAllChatLogsAction,
  deleteChatLogDayAction,
  deleteChatLogEntriesAction,
  exportChatLogsAction,
} from '@/app/admin/chatbot/actions';
import { ChatReviewDialog } from '@/components/Admin/ChatReviewDialog';
import { BUTTON_DANGER, BUTTON_PLAIN, BUTTON_SMALL_DANGER, BUTTON_SMALL_PLAIN, ConfirmDialog } from '@/components/Admin/ConfirmDialog';
import { buildChatExport, exportNotice } from '@/lib/chatExport';
import {
  CHAT_DATASETS,
  conversationKeyOf,
  DATASET_LABEL,
  DELETE_ALL_CONFIRM_TEXT,
  DELETE_ENTRIES_MAX,
  RATING_LABEL,
  SOURCE_LABEL,
  STATUS_LABEL,
  type ChatAdminData,
  type ChatAdminResult,
  type ChatAdminSettings,
  type ChatDataset,
  type ChatLogEntry,
  type ChatQuestionSource,
  type ChatRating,
  type ChatReviewScope,
} from '@/lib/chatAdminShared';

/**
 * 관리자 챗봇 화면의 본문 (/admin/chatbot). 날짜를 골라 그날의 질문과 답변을 대화 단위로 읽고, 지운다.
 * 데이터는 page(서버)가 넘겨 주고, 지우는 일과 내보내는 일은 서버 액션(`app/admin/chatbot/actions.ts`)이 한다.
 * 액션이 성공하면 page가 다시 그려져 새 목록이 props로 들어온다.
 *
 * 운영 기록과 개발용 기록 중 하나를 골라 본다 (주소의 ?data=). 날짜도 주소에 있다 (?day=). 삭제는 지금 고른 쪽에만 적용된다.
 * 왼쪽의 날짜 표에는 기록이 있는 날짜마다 질문 수, 대화 수, 방문자 수가 있다 (세는 방법은 `src/lib/chatAdmin.ts`의 readChatAdminData).
 *
 * 삭제는 되돌릴 수 없어서 모두 확인 창을 거친다. 하루치와 전체는 확인 문구를 직접 입력해야 실행된다
 * (하루치는 그 날짜, 전체는 "전체 삭제". 같은 문구를 서버에서도 다시 확인한다).
 *
 * 목록에는 기록 한 건이 한 줄이다: 질문이 도착한 시각, 질문, (버튼으로 보낸 질문이면) 표시, (정상으로 끝나지 않았으면) 표시, (평가가 있으면) 엄지 아이콘, 삭제.
 * 질문을 보낸 방법은 셋이다: 직접 입력, 예시 질문, 후속 질문. 위젯이 질문마다 알려 준 값이다 (`src/lib/chat/contract.ts`의 ChatQuestionSource).
 * 예시 질문과 후속 질문은 질문 옆의 표시로, 직접 입력은 질문 글자의 노란 바탕으로 알린다 (굵기는 그대로다).
 * 그 값이 없는 기록(이 값을 남기기 전의 기록, 위젯을 거치지 않은 요청)에는 표시도 바탕도 없다.
 * 질문을 누르면 그 아래에 답변이 펼쳐지고, 다시 누르면 접힌다 (질문 앞의 화살표).
 *   - 답변 앞의 시각은 답변이 나오기 시작한 때다. 답변 아래에 부가 정보(첫 글자까지 걸린 시간, 전체 시간, 페이지, 모델)가 한 줄 붙는다.
 *   - 같은 부가 정보가 질문의 시각에 마우스를 올려도 뜬다. 터치 화면에는 올리는 동작이 없으므로 펼쳐서 본다.
 *   - 답변이 없는 기록(실패 등)도 펼칠 수 있고, 그때는 부가 정보만 나온다.
 * 검색어가 답변에 들어 있으면 그 답변은 처음부터 펼쳐 둔다 (왜 걸렸는지 보이도록).
 *
 * 대화도 접을 수 있다. 대화 머리줄의 시각("10:52:02 – 10:53:01")을 누르면 그 대화의 질문들이 접히고 머리줄만 남는다 (시각 앞의 화살표).
 * 처음에는 모두 펼쳐져 있다. 걸러 보기 줄 오른쪽의 "대화 모두 접기 / 대화 모두 펼치기"는 그날의 대화를 한꺼번에 접고 편다.
 *   - 대화 하나를 접었다 펴면 그 안에서 펼쳐 둔 답변은 그대로다.
 *   - "대화 모두 접기"는 펼쳐 둔 답변도 함께 닫는다. 그 뒤에 대화를 펴면 질문만 보이는 처음 모습이다.
 *   - 검색어가 바뀌면 접어 둔 것을 잊고 모두 펼친다 (걸린 질문이 접힌 대화 속에 숨지 않도록).
 *
 * 방문자가 답변에 남긴 평가(위젯의 "도움이 됐어요 / 안 됐어요")는 질문 옆에 글자 없는 엄지 아이콘으로 붙는다 (초록 엄지 위 = 도움됨, 노란 엄지 아래 = 도움 안 됨).
 * 글자가 든 표시는 질문을 보낸 방법과 상태이고 아이콘은 평가여서, 나란히 있어도 모양으로 갈린다. 그날의 평가 수는 따로 적지 않는다.
 * 평가로 걸러 볼 수 있다: "전체" 옆의 엄지 아이콘 둘이 도움됨만, 도움 안 됨만이다.
 * 평가는 기록과 함께 지워진다.
 *
 * 걸러 보기는 조건마다 단위가 다르다.
 *   - 평가: 질문·답변 한 쌍 단위다. 그 평가를 받은 줄만 보이고, 같은 대화의 다른 질문은 숨는다. 대화 머리줄은 남아서 누구의 어느 대화인지 알려 주고,
 *     "질문 5개 중 1개"처럼 숨은 줄이 있다는 것을 적는다. 머리줄의 "추출"과 "대화 삭제"는 걸러 보는 중에도 그 대화 전체에 적용된다 (확인 창에 개수가 나온다).
 *   - 검색어, 방문자: 대화 단위다. 조건에 맞는 질문이 하나라도 있으면 그 대화의 줄을 모두 보여 준다 (찾은 질문의 앞뒤를 같이 읽을 수 있게).
 *     평가로도 거르는 중이면, 그 평가를 받은 줄 가운데 검색어가 든 것이 있는 대화만 남는다.
 * 실패한 답변만 걸러 보는 버튼은 없다. 실패는 질문 옆의 빨간 표시와 날짜 아래 줄의 건수로 알린다.
 *
 * "추출" 버튼은 기록을 파일 하나(.md)로 내려받는다. LLM에 넣어 답변을 검토받는 데 쓴다. 삭제 버튼마다 옆에 하나씩, 셋이 있다.
 *   - "전체 삭제" 옆: 남아 있는 기록 전부 (지금 고른 데이터의 모든 날짜). 서버가 기록을 읽어 파일의 내용을 만든다.
 *   - "날짜 삭제" 옆: 지금 펼친 날짜. 걸러 보는 조건과 상관없이 그날 기록이 모두 들어간다.
 *   - "대화 삭제" 옆: 그 대화 하나.
 * 날짜와 대화는 화면에 이미 있는 기록으로 브라우저가 만든다 (서버에 묻지 않는다). 형식은 셋이 같다 (`src/lib/chatExport.ts`).
 * 방문자 해시와 위치는 파일에 들어가지 않는다.
 *
 * "검토" 버튼은 파일을 내려받아 LLM에 직접 묻는 대신, 서버가 그 대화들을 모델에 보내 chat.yaml에 무엇을 넣으면 좋을지 받아 온다
 * (`src/lib/chatReview.ts`). "추출"과 같은 자리에 셋이 있다: "전체 삭제" 옆은 남아 있는 기록 전부, "날짜 삭제" 옆은 지금 펼친 날짜,
 * "대화 삭제" 옆은 그 대화 하나. 대화의 검토도 걸러 보는 조건과 상관없이 그 대화의 질문을 모두 본다.
 * 검토는 범위마다 따로 저장된다: 대화 하나를 검토한 것은 그 대화의 "검토"에서만 다시 보이고, 날짜나 전체의 검토에는 섞이지 않는다.
 * 누르면 검토 창(`ChatReviewDialog.tsx`)이 열리고, 저장된 검토가 있으면 그것부터 보여 준다. 창을 여는 것만으로는 모델을 부르지 않는다.
 * 검토에 쓰는 모델과 추론 강도는 답변을 만드는 모델과 따로, 검토 창에서 고른다. 위쪽 "LLM 모델" 칸에는 그 기본값이 함께 적혀 있다.
 */

/** 평가로 걸러 보기: 전체, 도움됨을 받은 답변만, 도움 안 됨을 받은 답변만 */
type RatingFilter = 'all' | ChatRating;

type Dialog =
  | { type: 'entries'; target: 'entry' | 'conversation'; entries: ChatLogEntry[] }
  | { type: 'day' }
  | { type: 'all' };

interface ChatLogAdminProps {
  data: ChatAdminData;
  /** 지금 접속한 서버의 챗봇 설정 */
  settings: ChatAdminSettings;
}

interface Conversation {
  key: string;
  visitor: string;
  /** 시간순 */
  entries: ChatLogEntry[];
}

/** 대화 목록 안의 검토 버튼과 추출 버튼. 옆의 삭제 버튼과 크기가 같다 */
const LIST_REVIEW_BUTTON = BUTTON_SMALL_PLAIN;
const LIST_EXPORT_BUTTON = BUTTON_SMALL_PLAIN;

/** 대화 목록 안의 삭제 버튼. 목록을 촘촘하게 보이려고 공용 버튼(BUTTON_DANGER)보다 작게 둔다 */
const LIST_DELETE_BUTTON = BUTTON_SMALL_DANGER;

/** 답변이 정상으로 끝나지 않았는지. 방문자가 멈춘 것은 실패로 보지 않고 회색으로만 알린다 */
const isFailed = (entry: ChatLogEntry) => entry.status !== 'ok' && entry.status !== 'stopped';

const FILTER_ON = 'bg-interactive-primary text-white';
const FILTER_OFF = 'bg-white text-gray-700 hover:bg-gray-100';

/** 평가의 아이콘. 채팅창의 평가 버튼(`ChatWidget.tsx`의 RATING_ICONS)과 같은 것을 쓴다: 선으로 된 엄지이고, 고르거나 남긴 쪽은 안을 채운다 */
const RATING_ICONS = { up: LuThumbsUp, down: LuThumbsDown } as const;

/** 평가로 걸러 보는 버튼. 평가는 아이콘으로 보이고, 이름은 버튼의 설명(title, aria-label)에 있다 */
const RATING_FILTERS: { value: ChatRating; label: string; Icon: typeof LuThumbsUp }[] = [
  { value: 'up', label: `${RATING_LABEL.up}만 보기`, Icon: RATING_ICONS.up },
  { value: 'down', label: `${RATING_LABEL.down}만 보기`, Icon: RATING_ICONS.down },
];

/**
 * 방문자가 질문을 어떻게 보냈는지를 보여 주는 방법은 둘이다.
 *   - 버튼을 눌러 보낸 질문(예시, 후속)은 질문 옆에 표시를 붙인다 (SOURCE_BADGE). 이름은 SOURCE_LABEL에 있고, 여기는 모양과 마우스를 올렸을 때의 설명이다.
 *     색은 상태 표시(빨강, 회색)가 쓰지 않는 것을 골랐다. 방문자의 평가는 글자 없는 엄지 아이콘이라 (ratingMark) 모양부터 다르다.
 *   - 직접 입력한 질문은 표시를 붙이지 않고 질문 글자에 노란 바탕을 깐다 (TYPED_QUESTION). 방문자가 자기 말로 쓴 질문이 목록에서 먼저 눈에 띈다.
 * 그 값이 없는 기록(이 값을 남기기 전의 기록, 위젯을 거치지 않은 요청)은 표시도 바탕도 없다.
 */
const SOURCE_BADGE: Record<Exclude<ChatQuestionSource, 'typed'>, { style: string; title: string }> = {
  example: { style: 'bg-sky-50 text-sky-700', title: '방문자가 예시 질문 목록에서 골라 보낸 질문입니다.' },
  followUp: { style: 'bg-violet-50 text-violet-700', title: '방문자가 답변 아래의 후속 질문 버튼을 눌러 보낸 질문입니다.' },
};

/**
 * 직접 입력한 질문의 글자에 까는 노란 바탕. 사이트 본문의 강조(globals.css의 .highlight)와 같은 색이고, 굵기는 바꾸지 않는다 (다른 질문과 같다).
 *   - 글자가 있는 곳에만 깔린다: 질문이 여러 줄이면 줄마다 글자 끝까지만 칠한다 (안쪽 span이 inline이라서다).
 *   - 양옆으로 3px씩 더 칠하는 것은 그림자로 한다. padding으로 하면 글자가 그만큼 밀려 다른 줄의 질문과 시작 자리가 어긋난다.
 *     box-decoration-clone: 줄이 바뀌는 자리에서도 줄마다 양옆을 칠한다.
 */
const TYPED_QUESTION = 'bg-[#ffff99] box-decoration-clone shadow-[3px_0_0_#ffff99,-3px_0_0_#ffff99]';
const TYPED_QUESTION_TITLE = '방문자가 입력칸에 직접 적어 보낸 질문입니다.';

/** 글을 파일로 내려받는다 (브라우저의 내려받기 폴더에 저장된다) */
function downloadText(filename: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/markdown;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  // 내려받기가 시작된 뒤에 치운다
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/**
 * 날짜 표의 숫자 칸(질문, 대화, 방문). "방문"은 그날의 방문자 수다.
 * 세 칸은 폭(COUNT_COLUMN)과 좌우 여백이 같아서, 숫자의 오른쪽 끝이 같은 간격으로 놓인다.
 */
const COUNT_CELL = 'py-1.5 pl-1 pr-3 text-right tabular-nums whitespace-nowrap';

/**
 * 날짜 표의 숫자 칸 하나의 폭: 표 너비의 15%. 표가 table-fixed라 머리줄에 적은 이 값이 그대로 칸 폭이 되고, 날짜 칸이 나머지(55%)를 쓴다.
 * 가장 좁은 곳은 넓은 화면의 왼쪽 단(19rem)이다. 거기서 날짜 칸에 "2026.12.06 (일) 오늘"이 한 줄로 들어가는 값이라, 더 키우면 날짜가 옆 칸으로 넘친다.
 */
const COUNT_COLUMN = 'w-[15%]';

/**
 * 날짜 표와 질문·답변의 글자 크기: 15px, 좁은 화면(md 미만)에서는 14px. 검토 창(`ChatReviewDialog.tsx`)의 본문도 같다.
 *
 * 이 화면과 검토 창, 공용 버튼(`ConfirmDialog.tsx`)이 쓰는 글자 크기 (넓은 화면 / 좁은 화면)
 *   15px / 14px     읽는 글과 누르는 것 (날짜 표, 질문·답변, 검토 본문, 대화 머리줄, 모델 이름, 버튼 · 필터 · 입력창 · 선택 상자)
 *   14px / 13px     덧붙이는 글 (시각, 부가 정보, 상태 칸의 이름과 작은 글, 목록 안의 작은 버튼)
 *   13px / 12px     상태 표시, 코드 상자
 *   26px / 22px     화면 제목
 *   19px / 17px     단 제목(날짜, 고른 날짜)과 창 제목(검토 창, 확인 창)
 *   19px, 16px, 15px  상태 칸의 큰 숫자, 검토 창의 소제목, 바깥 틀. 화면 폭과 상관없이 같다
 * 글자 크기를 새로 적을 때도 이 짝을 따른다: `text-[14px] md:text-[15px]`, `text-[13px] md:text-[14px]`,
 * `text-[12px] md:text-[13px]`, `text-[17px] md:text-[19px]`.
 */
const LIST_TEXT = 'text-[14px] md:text-[15px]';

/** 모델 API의 기본 주소. 이 주소일 때는 "LLM 모델" 칸에 주소를 적지 않는다 */
const OPENAI_HOST = 'api.openai.com';

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
const pad = (value: number) => String(value).padStart(2, '0');

const formatCount = (count: number) => count.toLocaleString('en-US');

/**
 * 날짜("2026-11-30")를 "2026.11.30 (월)"처럼 적는다.
 * Intl이나 toLocaleString을 쓰지 않는다. 서버(Node)와 브라우저의 표기가 조금만 달라도 hydration 경고가 나기 때문이다.
 */
function formatDay(day: string): string {
  const weekday = WEEKDAYS[new Date(`${day}T00:00:00Z`).getUTCDay()];
  return `${day.replaceAll('-', '.')} (${weekday})`;
}

/** 시각을 한국 시간으로 "08:59:07"처럼 적는다 */
function formatClock(at: number): string {
  const kst = new Date(at + KST_OFFSET_MS);
  return `${pad(kst.getUTCHours())}:${pad(kst.getUTCMinutes())}:${pad(kst.getUTCSeconds())}`;
}

const formatSeconds = (ms: number) => `${(ms / 1000).toFixed(1)}초`;

/** 기록 한 건의 부가 정보 한 줄: 첫 글자까지 걸린 시간, 전체 시간, 질문할 때 보던 페이지, 모델, (있으면) 방문자의 평가 */
function describeEntry(entry: ChatLogEntry, rating: ChatRating | undefined): string {
  return [
    entry.firstMs != null && `첫 글자까지 ${formatSeconds(entry.firstMs)}`,
    `전체 ${formatSeconds(entry.ms)}`,
    entry.page && `페이지 ${entry.page}`,
    entry.model,
    rating && `방문자 평가 ${RATING_LABEL[rating]}`,
  ]
    .filter(Boolean)
    .join(' · ');
}

/** 한국의 지역 코드(ISO 3166-2:KR의 뒷부분) → 이름. 숫자만으로는 알아보기 어려워서 풀어 쓴다. 다른 나라는 코드를 그대로 보여 준다 */
const KOREA_REGIONS: Record<string, string> = {
  '11': '서울', '26': '부산', '27': '대구', '28': '인천', '29': '광주', '30': '대전', '31': '울산', '50': '세종',
  '41': '경기', '42': '강원', '43': '충북', '44': '충남', '45': '전북', '46': '전남', '47': '경북', '48': '경남', '49': '제주',
};

/** 대화 머리줄에 보여 줄 위치: "나라 · 지역 · 도시". 값이 없는 칸은 건너뛴다. 위치가 없는 기록이면 빈 문자열 */
function describePlace(entry: ChatLogEntry | undefined): string {
  const place = entry?.place;
  if (!place) return '';
  const region = place.country === 'KR' ? (KOREA_REGIONS[place.region] ?? place.region) : place.region;
  return [place.country, region, place.city].filter(Boolean).join(' · ');
}

/** 대화가 오간 시각: "19:57:07 – 19:58:39". 질문이 하나뿐이거나 같은 초 안에 끝났으면 시각 하나만 적는다 */
function formatSpan(entries: ChatLogEntry[]): string {
  const first = formatClock(entries[0].at);
  const last = formatClock(entries[entries.length - 1].at);
  return last === first ? first : `${first} – ${last}`;
}

/** 방문자 해시의 앞부분. 화면에서 방문자를 구분하는 이름으로 쓴다 */
const shortVisitor = (visitor: string) => visitor.slice(0, 6) || '알 수 없음';

/**
 * 기록을 대화 단위로 묶는다. 최근에 질문이 있었던 대화가 앞에 온다.
 * 무엇을 같은 대화로 보는지는 conversationKeyOf가 정한다 (날짜 표의 대화 수도 같은 기준으로 센다).
 */
function groupConversations(entries: ChatLogEntry[]): Conversation[] {
  const groups = new Map<string, Conversation>();
  for (const entry of entries) {
    const key = conversationKeyOf(entry);
    const group = groups.get(key);
    if (group) group.entries.push(entry);
    else groups.set(key, { key, visitor: entry.visitor, entries: [entry] });
  }
  const lastAt = (group: Conversation) => group.entries[group.entries.length - 1].at;
  return [...groups.values()].sort((a, b) => lastAt(b) - lastAt(a));
}

export function ChatLogAdmin({ data, settings }: ChatLogAdminProps) {
  const { dataset, day, days, entries, ratings, today, usedToday } = data;

  const [ratingFilter, setRatingFilter] = useState<RatingFilter>('all');
  const [query, setQuery] = useState('');
  const [visitorFilter, setVisitorFilter] = useState<string | null>(null);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  /** 검토 창을 열어 둔 범위. 닫혀 있으면 null */
  const [reviewScope, setReviewScope] = useState<ChatReviewScope | null>(null);
  const [notice, setNotice] = useState<ChatAdminResult | null>(null);
  /** 기록 id → 답변을 펼쳤는지. 사용자가 질문을 눌러 바꾼 것만 들어 있고, 없는 기록은 기본 상태를 따른다. 검색어가 바뀌면 비운다 */
  const [answerToggles, setAnswerToggles] = useState<Record<string, boolean>>({});
  /** 대화 key → 그 대화를 펼쳤는지. 사용자가 머리줄을 눌러 바꾼 것만 들어 있고, 없는 대화는 conversationsOpen을 따른다 */
  const [conversationToggles, setConversationToggles] = useState<Record<string, boolean>>({});
  /** 따로 누르지 않은 대화가 펼쳐져 있는지. 처음에는 모두 펼쳐져 있고, "대화 모두 접기"를 누르면 false가 된다 */
  const [conversationsOpen, setConversationsOpen] = useState(true);
  const [isPending, startTransition] = useTransition();

  const conversations = useMemo(() => groupConversations(entries), [entries]);

  const needle = query.trim().toLowerCase();

  /** 답변을 펼쳐 보일지. 누른 적이 없으면 접혀 있고, 검색어가 답변에 들어 있을 때만 펼쳐 둔다 */
  const isAnswerOpen = (entry: ChatLogEntry) =>
    answerToggles[entry.id] ?? (needle !== '' && entry.answer.toLowerCase().includes(needle));

  const toggleAnswer = (entry: ChatLogEntry) =>
    setAnswerToggles((current) => ({ ...current, [entry.id]: !isAnswerOpen(entry) }));

  const isConversationOpen = (conversation: Conversation) => conversationToggles[conversation.key] ?? conversationsOpen;

  const toggleConversation = (conversation: Conversation) =>
    setConversationToggles((current) => ({ ...current, [conversation.key]: !isConversationOpen(conversation) }));

  /**
   * 그날의 대화를 한꺼번에 접거나 편다. 하나씩 눌러 바꿔 둔 것은 잊는다.
   * 접을 때는 펼쳐 둔 답변도 함께 닫아, 나중에 대화를 펴면 질문만 보이게 한다
   * (검색 중이면 검색어가 든 답변은 isAnswerOpen의 기본 상태대로 펼쳐져 보인다).
   */
  const setAllConversationsOpen = (open: boolean) => {
    setConversationsOpen(open);
    setConversationToggles({});
    if (!open) setAnswerToggles({});
  };

  /**
   * 지금 조건에서 보이는 대화와, 대화마다 보이는 줄(shown).
   * 평가로 거르면 그 평가를 받은 줄만 남는다 (질문·답변 한 쌍 단위). 검색어와 방문자는 대화를 고른다: 남은 줄 가운데 검색어가 든 것이 있는 대화만 보인다.
   */
  const visibleConversations = useMemo(() => {
    return conversations.flatMap((conversation) => {
      if (visitorFilter != null && conversation.visitor !== visitorFilter) return [];
      const shown = ratingFilter === 'all' ? conversation.entries : conversation.entries.filter((entry) => ratings[entry.id] === ratingFilter);
      const found = shown.some(
        (entry) => needle === '' || entry.question.toLowerCase().includes(needle) || entry.answer.toLowerCase().includes(needle)
      );
      return found ? [{ conversation, shown }] : [];
    });
  }, [conversations, ratingFilter, needle, visitorFilter, ratings]);

  /** 지금 보이는 줄 수 (평가로 거르는 중일 때 "질문 N건 중 M건"에 쓴다) */
  const shownCount = visibleConversations.reduce((sum, { shown }) => sum + shown.length, 0);

  // 보이는 대화 중 하나라도 펼쳐져 있으면 버튼은 "모두 접기"다. 모두 접혀 있을 때만 "모두 펼치기"가 된다.
  const anyConversationOpen = visibleConversations.some(({ conversation }) => isConversationOpen(conversation));

  const summary = useMemo(
    () => ({
      failed: entries.filter(isFailed).length,
      stopped: entries.filter((entry) => entry.status === 'stopped').length,
    }),
    [entries]
  );

  /** 날짜 아래에 적을 것들: 실패, 중단. 있는 것만 들어간다. 평가 수는 적지 않는다 (평가는 질문 옆의 엄지 아이콘과 걸러 보기 버튼으로 본다) */
  const notable: ReactNode[] = [];
  if (summary.failed > 0) {
    notable.push(
      <>
        실패 <span className="font-medium text-red-700">{formatCount(summary.failed)}</span>건
      </>
    );
  }
  if (summary.stopped > 0) notable.push(<>중단 {formatCount(summary.stopped)}건</>);

  // 표에는 기록이 있는 날만 둔다. 오늘과 지금 펼친 날은 비어 있어도 둔다.
  const listedDays = days.filter(
    (item) => item.questions > 0 || item.day === today || item.day === day
  );
  const totalQuestions = days.reduce((sum, item) => sum + item.questions, 0);
  const daysWithData = days.filter((item) => item.questions > 0).length;
  const limitReached = usedToday >= settings.limits.totalPerDay;
  // 사용량 막대: 하루 한도 가운데 쓴 비율. 조금이라도 썼으면 보이게 2%부터 그리고, 한도에 가까우면(80%) 색을 바꾼다
  const usageRatio = settings.limits.totalPerDay > 0 ? usedToday / settings.limits.totalPerDay : 0;
  const usagePercent = usedToday > 0 ? Math.min(100, Math.max(2, Math.round(usageRatio * 100))) : 0;
  const usageBarColor = limitReached ? 'bg-red-600' : usageRatio >= 0.8 ? 'bg-amber-500' : 'bg-interactive-primary';

  /**
   * 검토 창에 넘길 것: 범위의 이름과, 지금 그 범위에 남아 있는 질문 수.
   * 대화 하나면 이름은 "2026.12.05 (금) 19:57:07 – 19:58:39 대화"이고, 질문 수는 걸러 보는 조건과 상관없이 그 대화 전체다.
   */
  const reviewTarget = useMemo(() => {
    if (!reviewScope) return null;
    if (reviewScope.type === 'all') return { key: 'all', label: '남아 있는 기록 전부', questions: totalQuestions };
    if (reviewScope.type === 'day') return { key: reviewScope.day, label: formatDay(reviewScope.day), questions: entries.length };
    const reviewed = conversations.find((conversation) => conversation.entries.some((entry) => entry.id === reviewScope.entry));
    return {
      key: `${reviewScope.day}/${reviewScope.entry}`,
      label: reviewed ? `${formatDay(reviewScope.day)} ${formatSpan(reviewed.entries)} 대화` : `${formatDay(reviewScope.day)}의 대화`,
      questions: reviewed?.entries.length ?? 0,
    };
  }, [reviewScope, conversations, entries.length, totalQuestions]);

  /** 서버 액션을 실행하고 결과를 알린다. 성공하면 열려 있던 확인 창을 닫는다 */
  const run = (action: () => Promise<ChatAdminResult>) => {
    startTransition(async () => {
      try {
        const result = await action();
        setNotice(result);
        if (result.ok) setDialog(null);
      } catch {
        setNotice({ ok: false, message: '요청이 거부되었거나 실패했습니다. 페이지를 새로 고쳐 다시 로그인한 뒤 시도하세요.' });
      }
    });
  };

  /** 남아 있는 기록 전부를 파일로 내려받는다. 글은 서버가 만들어 돌려준다. 기록을 읽기만 하므로 화면은 그대로다 */
  const exportAll = () => {
    startTransition(async () => {
      try {
        const result = await exportChatLogsAction(dataset);
        if (result.ok) downloadText(result.filename, result.text);
        setNotice({ ok: result.ok, message: result.message });
      } catch {
        setNotice({ ok: false, message: '요청이 거부되었거나 실패했습니다. 페이지를 새로 고쳐 다시 로그인한 뒤 시도하세요.' });
      }
    });
  };

  /**
   * 화면에 이미 있는 기록(지금 펼친 날짜, 또는 그 가운데 대화 하나)을 파일로 내려받는다.
   * 서버에 묻지 않으므로 Redis 명령이 들지 않는다
   */
  const exportShown = (list: ChatLogEntry[]) => {
    const file = buildChatExport(dataset, list, ratings, Date.now());
    downloadText(file.filename, file.text);
    setNotice({ ok: true, message: exportNotice(file) });
  };

  const hrefFor = (nextDataset: ChatDataset, nextDay?: string) =>
    `/admin/chatbot/?data=${nextDataset}${nextDay ? `&day=${nextDay}` : ''}`;

  const datasetWarning = (
    <p className={`mt-2 ${dataset === 'production' ? 'text-red-700' : 'text-gray-600'}`}>
      {dataset === 'production'
        ? '운영 데이터입니다. 실제 방문자의 대화 기록이 지워집니다.'
        : '개발용 데이터입니다. 실제 방문자의 대화 기록은 그대로입니다.'}
    </p>
  );

  /** 방문자가 버튼을 눌러 보낸 질문의 표시 (예시 질문, 후속 질문). 직접 입력한 질문은 질문 글자의 노란 바탕으로 알리고, 그 값이 없는 기록이면 아무것도 없다 */
  const sourceBadge = (entry: ChatLogEntry) => {
    if (!entry.source || entry.source === 'typed') return null;
    const { style, title } = SOURCE_BADGE[entry.source];
    return (
      <span title={title} className={`whitespace-nowrap px-1.5 py-0.5 rounded text-[12px] font-medium md:text-[13px] md:leading-[18.5px] ${style}`}>
        {SOURCE_LABEL[entry.source]}
      </span>
    );
  };

  const statusBadge = (entry: ChatLogEntry) => {
    if (entry.status === 'ok') return null;
    const detail =
      entry.status === 'upstream_error' && entry.upstream != null
        ? entry.upstream === 0
          ? ' (연결 실패)'
          : ` (HTTP ${entry.upstream})`
        : '';
    return (
      <span
        className={`px-1.5 py-0.5 rounded text-[12px] font-medium md:text-[13px] md:leading-[18.5px] ${
          isFailed(entry) ? 'bg-red-50 text-red-700' : 'bg-gray-100 text-gray-600'
        }`}
      >
        {STATUS_LABEL[entry.status]}
        {detail}
      </span>
    );
  };

  /**
   * 방문자가 그 답변에 남긴 평가의 표시. 남기지 않았으면 없다.
   * 글자 없이 엄지 아이콘만 둔다: 초록 엄지 위가 도움됨, 노란 엄지 아래가 도움 안 됨이다. 초록은 사이트의 brand 색이다 (채팅창이 누른 평가 버튼에 쓰는 색). 아이콘은 채팅창이 남긴 평가를 보여 줄 때와 같이
   * 안을 채운 모양이다 (RATING_ICONS). 글자가 든 표시(질문을 보낸 방법, 상태)와
   * 모양이 달라서 나란히 있어도 평가인 줄 바로 안다. 이름은 마우스를 올리면 뜨고 (title), 화면 읽기 프로그램에는 aria-label로 읽힌다.
   * 펼친 답변 아래의 부가 정보에도 글자로 적혀 있다 (describeEntry).
   * h-[1.5em]: 질문 한 줄의 높이만큼의 칸을 두고 아이콘을 그 가운데에 둔다 (질문 앞의 화살표와 같은 방법).
   */
  const ratingMark = (entry: ChatLogEntry) => {
    const rating = ratings[entry.id];
    if (!rating) return null;
    const Icon = RATING_ICONS[rating];
    return (
      <span
        role="img"
        aria-label={`방문자 평가: ${RATING_LABEL[rating]}`}
        title={`방문자가 이 답변을 "${RATING_LABEL[rating]}"으로 평가했습니다.`}
        className={`flex h-[1.5em] shrink-0 items-center ${rating === 'up' ? 'text-brand-primary' : 'text-amber-600'}`}
      >
        <Icon aria-hidden="true" size={15} fill="currentColor" />
      </span>
    );
  };

  return (
    <div className="max-w-screen-xl mx-auto px-3 pt-10 text-[15px] md:px-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 mb-6">
        <h1 className="text-[22px] font-medium tracking-tight md:text-[26px]">챗봇 관리</h1>
        {/* 볼 데이터 고르기. 주소(?data=)가 바뀌면 page가 그쪽 기록을 읽어 다시 그린다. 운영은 빨간색으로 구분한다 */}
        <nav aria-label="데이터 선택" className="inline-flex border border-gray-300 rounded-lg overflow-hidden text-[14px] md:text-[15px]">
          {CHAT_DATASETS.map((value) => {
            const active = value === dataset;
            const activeStyle = value === 'production' ? 'bg-red-600 text-white' : 'bg-gray-700 text-white';
            return (
              <Link
                key={value}
                href={hrefFor(value)}
                replace
                scroll={false}
                prefetch={false}
                aria-current={active ? 'page' : undefined}
                className={`px-3 py-1.5 ${active ? activeStyle : 'bg-white text-gray-700 hover:bg-gray-100'}`}
              >
                {DATASET_LABEL[value]} 데이터
              </Link>
            );
          })}
        </nav>
      </div>

      {/*
        현재 상태: 오늘 사용량 · LLM 모델 · 남아 있는 기록. 칸마다 자주 바뀌는 값을 크게, 정해 둔 값(한도, 보관 기간)을 작게 적는다.
        칸은 넓은 화면에서 한 줄에 셋, 중간 폭에서 둘(셋째는 아래에 길게), 좁은 화면에서 세로로 쌓인다.
        칸마다 세 줄이다 (이름 + 큰 글 + 작은 글 한 줄, LLM 모델은 이름 + 두 줄). 줄을 더하면 이 구역 전체가 그만큼 길어진다.
      */}
      <section aria-label="현재 상태" className="mb-8 border border-gray-200 rounded-lg">
        <dl className="grid sm:grid-cols-2 lg:grid-cols-3">
          <div className="px-4 py-3">
            <dt className="text-gray-500 text-[13px] md:text-[14px] mb-0.5">오늘 사용량 ({DATASET_LABEL[dataset]})</dt>
            <dd>
              {/* 화면에 적지 않은 설명은 마우스를 올리면 보인다 */}
              <div
                className="flex items-center gap-3"
                title="오늘 받은 질문 수 / 사이트 전체의 하루 한도. 거절된 요청도 포함해 세고, 오전 0시에 초기화됩니다."
              >
                <span className="shrink-0">
                  <span className={`text-[19px] font-medium tabular-nums ${limitReached ? 'text-red-700' : ''}`}>
                    {formatCount(usedToday)}
                  </span>
                  <span className="text-gray-500 tabular-nums"> / {formatCount(settings.limits.totalPerDay)}건</span>
                </span>
                {/* 하루 한도 가운데 쓴 만큼. 숫자가 바로 옆에 있어서 화면 읽기 프로그램에는 알리지 않는다 */}
                <span
                  aria-hidden="true"
                  data-usage-bar
                  className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-gray-100"
                >
                  <span className={`block h-full rounded-full ${usageBarColor}`} style={{ width: `${usagePercent}%` }} />
                </span>
              </div>
              {/* 작은 글은 한 줄뿐이다. 한 줄에 들어가는 길이로 적는다 (길어지면 좁은 칸에서 줄이 넘어가 이 구역 전체가 길어진다) */}
              <span className={`block text-[13px] md:text-[14px] ${limitReached ? 'text-red-700' : 'text-gray-500'}`}>
                {limitReached
                  ? '한도에 닿아 지금은 모든 질문이 거절됩니다.'
                  : `방문자 한 명: 1분 ${formatCount(settings.limits.perVisitorPerMinute)}건, 하루 ${formatCount(settings.limits.perVisitorPerDay)}건 · 0시 초기화`}
              </span>
            </dd>
          </div>
          <div className="px-4 py-3 border-t border-gray-100 sm:border-t-0 sm:border-l">
            <dt className="text-gray-500 text-[13px] md:text-[14px] mb-0.5">
              LLM 모델{' '}
              <span className={`ml-1 ${settings.hasApiKey ? 'text-interactive-primary' : 'text-red-700'}`}>
                <span aria-hidden="true">● </span>
                {settings.hasApiKey ? '켜짐' : '꺼짐'}
              </span>
            </dt>
            <dd className="text-[14px] md:text-[15px] leading-relaxed break-all">
              {settings.hasApiKey ? (
                <>
                  <span className="block">
                    <span className="text-gray-500">채팅:</span>{' '}
                    {/* 서버 주소는 OpenAI가 아닌 곳으로 바꿔 두었을 때만 적는다 (어느 서버를 부르는지 알 수 있게) */}
                    {[
                      settings.model,
                      settings.host !== OPENAI_HOST && settings.host,
                      settings.reasoningEffort && `추론 ${settings.reasoningEffort}`,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                  {/* 대화를 검토할 때 부르는 모델과 추론 강도의 기본값. 답변을 만드는 모델(위의 "채팅")과 따로 정하고, 검토 창에서 바꿔 고를 수 있다 */}
                  <span className="block">
                    <span className="text-gray-500">검토:</span>{' '}
                    {[settings.reviewModel, settings.reviewReasoningEffort && `추론 ${settings.reviewReasoningEffort}`]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </>
              ) : (
                'OPENAI_API_KEY가 없어 모든 질문에 "설정되지 않았습니다"라고 답합니다.'
              )}
            </dd>
          </div>
          <div className="px-4 py-3 border-t border-gray-100 sm:col-span-2 lg:col-span-1 lg:border-t-0 lg:border-l">
            <dt className="text-gray-500 text-[13px] md:text-[14px] mb-0.5">남아 있는 기록</dt>
            {/* 중간 폭에서는 이 칸이 아래에 혼자 길게 놓이므로, 보관 기간을 숫자 옆에 적어 한 줄을 아낀다 */}
            <dd className="sm:flex sm:items-baseline sm:gap-3 lg:block">
              <span className="block">
                <span className="text-gray-500">질문 </span>
                <span className="text-[19px] font-medium tabular-nums">{formatCount(totalQuestions)}</span>
                <span className="text-gray-500 tabular-nums">건 · {daysWithData}일치</span>
              </span>
              <span className="block text-[13px] md:text-[14px] text-gray-500">
                {settings.retentionDays}일이 지나면 자동으로 지워집니다.
              </span>
            </dd>
          </div>
        </dl>
      </section>

      {/* 실행 결과. 화면 읽기 프로그램에도 알린다 */}
      <div aria-live="polite" className="min-h-[28px] mb-2">
        {notice && <p className={notice.ok ? 'text-interactive-primary' : 'text-red-700'}>{notice.message}</p>}
      </div>

      <div className="grid gap-8 lg:grid-cols-[19rem_minmax(0,1fr)] items-start">
        <section aria-label="날짜별 기록">
          <div className="flex items-center justify-between gap-3 mb-3">
            <h2 className="text-[17px] font-medium md:text-[19px]">날짜</h2>
            <div className="flex items-center gap-2">
              <button
                type="button"
                className={BUTTON_PLAIN}
                disabled={daysWithData === 0}
                onClick={() => setReviewScope({ type: 'all' })}
                aria-label="전체 검토"
                title="남아 있는 대화 기록 전부를 모델에 보내, chat.yaml에 무엇을 넣으면 좋을지 받아 봅니다. 저장된 검토가 있으면 그것부터 보여 줍니다."
              >
                검토
              </button>
              <button
                type="button"
                className={BUTTON_PLAIN}
                disabled={isPending || daysWithData === 0}
                onClick={exportAll}
                aria-label="전체 추출"
                title="남아 있는 대화 기록을 모두 파일 하나(.md)로 내려받습니다. LLM에 넣어 검토받기 좋은 형식입니다."
              >
                추출
              </button>
              <button
                type="button"
                className={BUTTON_DANGER}
                disabled={isPending || daysWithData === 0}
                onClick={() => setDialog({ type: 'all' })}
              >
                전체 삭제
              </button>
            </div>
          </div>
          <div className="border border-gray-200 rounded-lg overflow-hidden">
            <table className={`w-full table-fixed border-collapse ${LIST_TEXT}`}>
              <thead className="bg-gray-50 text-left text-gray-700 border-b border-gray-200">
                <tr>
                  <th scope="col" className="pl-3 pr-2 py-1.5 font-medium">날짜</th>
                  <th scope="col" className={`${COUNT_CELL} ${COUNT_COLUMN} font-medium`}>질문</th>
                  <th scope="col" className={`${COUNT_CELL} ${COUNT_COLUMN} font-medium`}>대화</th>
                  <th scope="col" className={`${COUNT_CELL} ${COUNT_COLUMN} font-medium`}>방문</th>
                </tr>
              </thead>
              <tbody>
                {listedDays.map((item) => {
                  const active = item.day === day;
                  return (
                    <tr
                      key={item.day}
                      className={`border-b border-gray-100 last:border-b-0 ${active ? 'bg-gray-100' : 'hover:bg-gray-50'}`}
                    >
                      <td className="pl-3 pr-2 py-1.5 whitespace-nowrap">
                        <Link
                          href={hrefFor(dataset, item.day)}
                          replace
                          scroll={false}
                          prefetch={false}
                          aria-current={active ? 'page' : undefined}
                          className={`tabular-nums hover:text-interactive-primary ${active ? 'font-medium' : 'underline underline-offset-2 decoration-gray-300'}`}
                        >
                          {formatDay(item.day)}
                        </Link>
                        {item.day === today && <span className="ml-1.5 text-[13px] md:text-[14px] text-gray-500">오늘</span>}
                      </td>
                      <td className={COUNT_CELL}>{formatCount(item.questions)}</td>
                      <td className={COUNT_CELL}>{formatCount(item.conversations)}</td>
                      <td className={COUNT_CELL}>{formatCount(item.visitors)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        <section aria-label="선택한 날짜의 기록" className="min-w-0">
          <div className={`flex flex-wrap items-center justify-between gap-3 ${notable.length > 0 ? 'mb-1' : 'mb-3'}`}>
            <h2 className="text-[17px] font-medium tabular-nums md:text-[19px]">
              {formatDay(day)}
              {day === today && <span className="ml-2 text-[14px] md:text-[15px] font-normal text-gray-500">오늘</span>}
            </h2>
            <div className="flex items-center gap-2">
              <button
                type="button"
                className={BUTTON_PLAIN}
                disabled={entries.length === 0}
                onClick={() => setReviewScope({ type: 'day', day })}
                aria-label="날짜 검토"
                title="이 날짜의 대화를 모델에 보내, chat.yaml에 무엇을 넣으면 좋을지 받아 봅니다. 저장된 검토가 있으면 그것부터 보여 줍니다."
              >
                검토
              </button>
              <button
                type="button"
                className={BUTTON_PLAIN}
                disabled={entries.length === 0}
                onClick={() => exportShown(entries)}
                aria-label="날짜 추출"
                title="이 날짜의 대화 기록을 모두 파일 하나(.md)로 내려받습니다. 걸러 보는 조건과 상관없이 그날 기록이 모두 들어갑니다."
              >
                추출
              </button>
              <button
                type="button"
                className={BUTTON_DANGER}
                disabled={isPending || entries.length === 0}
                onClick={() => setDialog({ type: 'day' })}
              >
                날짜 삭제
              </button>
            </div>
          </div>
          {/* 그날 눈여겨볼 것만 적는다. 질문·대화·방문자 수는 왼쪽 날짜 표에 있다. 적을 것이 없는 날에는 이 줄도 없다. */}
          {notable.length > 0 && (
            <p className="text-gray-600 mb-3">
              {notable.map((part, index) => (
                <Fragment key={index}>
                  {index > 0 && ' · '}
                  {part}
                </Fragment>
              ))}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-3 mb-4">
            <div className="inline-flex border border-gray-300 rounded-lg overflow-hidden" role="group" aria-label="평가로 걸러 보기">
              <button
                type="button"
                aria-pressed={ratingFilter === 'all'}
                onClick={() => setRatingFilter('all')}
                className={`px-2.5 py-1 text-[14px] md:text-[15px] ${ratingFilter === 'all' ? FILTER_ON : FILTER_OFF}`}
              >
                전체
              </button>
              {RATING_FILTERS.map(({ value, label, Icon }) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={ratingFilter === value}
                  aria-label={label}
                  title={label}
                  onClick={() => setRatingFilter(value)}
                  className={`inline-flex items-center px-2.5 py-1 ${ratingFilter === value ? FILTER_ON : FILTER_OFF}`}
                >
                  {/* 채팅창의 평가 버튼과 같다: 선으로 된 아이콘이고, 고른 쪽은 안을 같은 색으로 채운다 */}
                  <Icon aria-hidden="true" size={15} fill={ratingFilter === value ? 'currentColor' : 'none'} />
                </button>
              ))}
            </div>
            <input
              type="search"
              aria-label="질문과 답변에서 찾기"
              placeholder="질문·답변에서 찾기"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                // 검색어가 바뀌면 직접 펼치거나 접은 것을 잊고, 새 검색어에 맞는 답변만 펼친 상태에서 다시 시작한다.
                setAnswerToggles({});
                // 대화도 모두 펼친다. 검색에 걸린 질문이 접힌 대화 속에 숨으면 왜 걸렸는지 보이지 않는다.
                setAllConversationsOpen(true);
              }}
              className="w-56 max-w-full px-2.5 py-1 border border-gray-300 rounded-lg text-[14px] md:text-[15px] focus:outline-none focus:border-interactive-primary"
            />
            {/* 한 방문자의 대화만 보는 중이라는 표시. 누르면 해제한다. */}
            {visitorFilter != null && (
              <button
                type="button"
                title="이 방문자의 대화만 보는 중입니다. 누르면 해제합니다."
                onClick={() => setVisitorFilter(null)}
                // h-[31px] md:h-[32.5px]: 옆의 검색칸과 높이를 맞춘다 (고정폭 글자가 섞여 있어 줄 높이만으로는 2px 커진다). 검색칸의 글자 크기나 여백을 바꾸면 함께 바꾼다
                className="inline-flex h-[31px] items-center gap-1.5 rounded-lg border md:h-[32.5px] border-interactive-primary px-2 text-[14px] md:text-[15px] text-interactive-primary transition-colors hover:bg-gray-100"
              >
                <IoFunnel aria-hidden="true" size={13} />
                <span>
                  방문자 <span className="font-mono">{shortVisitor(visitorFilter)}</span>
                </span>
                <span className="sr-only">만 보는 중. 누르면 해제</span>
              </button>
            )}
            {/* 평가로 거르면 줄 단위라서 질문 수로, 그 밖에는(검색어, 방문자) 대화 단위라서 대화 수로 적는다. */}
            {ratingFilter !== 'all' ? (
              <span className="text-gray-600">
                질문 {formatCount(entries.length)}건 중 {formatCount(shownCount)}건
              </span>
            ) : (
              visibleConversations.length !== conversations.length && (
                <span className="text-gray-600">
                  대화 {formatCount(conversations.length)}개 중 {formatCount(visibleConversations.length)}개
                </span>
              )
            )}
            {/* 그날의 대화를 한꺼번에 접고 편다. 걸러 보는 중이어도 보이지 않는 대화까지 함께 바뀐다. */}
            {visibleConversations.length > 0 && (
              <button
                type="button"
                onClick={() => setAllConversationsOpen(!anyConversationOpen)}
                // 안쪽 여백은 위의 검토 · 추출 · 삭제 버튼(공용 BUTTON_PLAIN의 px-2.5 py-1)과 같게 둔다
                className="ml-auto rounded-lg border border-gray-300 bg-white px-2.5 py-1 text-[14px] md:text-[15px] text-gray-700 transition-colors hover:bg-gray-100"
              >
                {anyConversationOpen ? '대화 모두 접기' : '대화 모두 펼치기'}
              </button>
            )}
          </div>

          {entries.length === 0 ? (
            <p className="text-gray-500">이 날짜에는 기록이 없습니다.</p>
          ) : visibleConversations.length === 0 ? (
            <p className="text-gray-500">{ratingFilter !== 'all' ? '조건에 맞는 질문이 없습니다.' : '조건에 맞는 대화가 없습니다.'}</p>
          ) : (
            <ol className="space-y-2.5">
              {visibleConversations.map(({ conversation, shown }) => {
                // 머리줄(시각, 위치, 질문 수)은 걸러 보는 중에도 대화 전체를 가리킨다. 그 아래의 줄만 shown을 따른다.
                const first = conversation.entries[0];
                // 위치는 대화 안에서 위치가 남아 있는 첫 기록의 것을 쓴다 (한 대화는 같은 방문자라 위치도 같다).
                const placed = conversation.entries.find((entry) => entry.place);
                const place = describePlace(placed);
                const conversationOpen = isConversationOpen(conversation);
                return (
                  <li key={conversation.key} className="border border-gray-200 rounded-lg">
                    {/* 접혀 있으면 머리줄만 남는다: 아래 경계선을 빼고 네 모서리를 모두 둥글린다. */}
                    <div
                      className={`flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-1.5 bg-gray-50 text-[14px] md:text-[15px] ${
                        conversationOpen ? 'rounded-t-lg border-b border-gray-200' : 'rounded-lg'
                      }`}
                    >
                      {/* 대화가 오간 시각. 이 대화를 접고 펴는 단추다. */}
                      <button
                        type="button"
                        title={conversationOpen ? '이 대화 접기' : '이 대화 펼치기'}
                        aria-expanded={conversationOpen}
                        aria-controls={`conversation-${first.id}`}
                        onClick={() => toggleConversation(conversation)}
                        className="group flex items-center gap-1.5 rounded tabular-nums font-medium hover:text-interactive-primary
                          focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-interactive-primary"
                      >
                        <span aria-hidden="true" className="shrink-0 text-gray-500 group-hover:text-interactive-primary">
                          {conversationOpen ? <IoChevronDown size={14} /> : <IoChevronForward size={14} />}
                        </span>
                        {formatSpan(conversation.entries)}
                      </button>
                      <button
                        type="button"
                        title="이 방문자의 대화만 보기"
                        aria-pressed={visitorFilter === conversation.visitor}
                        onClick={() =>
                          setVisitorFilter(visitorFilter === conversation.visitor ? null : conversation.visitor)
                        }
                        className="text-gray-600 hover:text-interactive-primary"
                      >
                        방문자 <span className="font-mono">{shortVisitor(conversation.visitor)}</span>
                      </button>
                      <span className="text-gray-600">
                        질문 {formatCount(conversation.entries.length)}개
                        {/* 평가로 걸러서 숨은 줄이 있으면 알린다. 머리줄의 추출과 대화 삭제는 숨은 줄까지 대화 전체에 적용되기 때문이다. */}
                        {shown.length !== conversation.entries.length && ` 중 ${formatCount(shown.length)}개`}
                      </span>
                      {!first.conversation && <span className="text-gray-500">위젯 밖에서 온 요청</span>}
                      <span className="ml-auto flex items-center gap-2">
                        {/* 대략의 위치 (나라 · 지역 · 도시). IP로 추정한 값이다. 마우스를 올리면 우편번호가 뜬다. */}
                        {place && (
                          <span
                            className="text-gray-600"
                            title={placed?.place?.postal ? `우편번호 ${placed.place.postal} (IP로 추정한 위치)` : 'IP로 추정한 위치'}
                          >
                            {place}
                          </span>
                        )}
                        {/* 대화는 그 날짜와 첫 질문의 id로 가리킨다. 서버가 그 질문과 같은 대화의 기록을 모두 찾아 검토한다 */}
                        <button
                          type="button"
                          className={LIST_REVIEW_BUTTON}
                          onClick={() => setReviewScope({ type: 'conversation', day, entry: first.id })}
                          aria-label="대화 검토"
                          title="이 대화를 모델에 보내, chat.yaml에 무엇을 넣으면 좋을지 받아 봅니다. 걸러 보는 중이어도 이 대화의 질문이 모두 들어갑니다. 저장된 검토가 있으면 그것부터 보여 줍니다."
                        >
                          검토
                        </button>
                        <button
                          type="button"
                          className={LIST_EXPORT_BUTTON}
                          onClick={() => exportShown(conversation.entries)}
                          aria-label="대화 추출"
                          title="이 대화를 파일(.md)로 내려받습니다."
                        >
                          추출
                        </button>
                        <button
                          type="button"
                          className={LIST_DELETE_BUTTON}
                          disabled={isPending || conversation.entries.length > DELETE_ENTRIES_MAX}
                          onClick={() => setDialog({ type: 'entries', target: 'conversation', entries: conversation.entries })}
                        >
                          대화 삭제
                        </button>
                      </span>
                    </div>
                    {conversationOpen && (
                      <ol id={`conversation-${first.id}`} className="divide-y divide-gray-100">
                        {shown.map((entry) => {
                          const open = isAnswerOpen(entry);
                          const details = describeEntry(entry, ratings[entry.id]);
                          return (
                            // 한 줄에 시각 · 질문 · 삭제. 펼치면 그 아래에 답변이 시작된 시각 · 답변과 부가 정보가 온다.
                            // 위아래 여백은 좁은 화면에서 4px, 넓은 화면(md 이상)에서 6px다. 시각의 줄 높이(21px / 22.5px)는 질문 한 줄의 높이(글자 크기 × 1.5)에 맞춘 것이다.
                            // 시각 칸: 좁은 화면에서는 글자 폭만큼(auto)이라 시각과 화살표 사이가 8px다. 시각은 모두 여덟 글자에 숫자 폭이 같아(tabular-nums) 행마다 칸 폭이 같다. 넓은 화면에서는 4rem.
                            <li
                              key={entry.id}
                              className={`grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-x-2 gap-y-0.5 px-3 py-1 leading-normal md:grid-cols-[4rem_minmax(0,1fr)_auto] md:py-1.5 ${LIST_TEXT}`}
                            >
                              {/* 질문이 도착한 시각. 마우스를 올리면 부가 정보가 뜬다 (펼친 답변 아래에도 같은 내용이 있어, 터치 화면에서는 펼쳐서 본다). */}
                              <span className="group/time relative cursor-help text-[13px] leading-[21px] tabular-nums text-gray-500 md:text-[14px] md:leading-[22.5px]">
                                <time dateTime={new Date(entry.at).toISOString()}>{formatClock(entry.at)}</time>
                                <span
                                  role="tooltip"
                                  className="pointer-events-none absolute left-0 top-full z-20 mt-0.5 hidden whitespace-nowrap rounded-md bg-gray-900 px-2 py-1 text-[12px] leading-normal text-white shadow-lg group-hover/time:block md:text-[13px]"
                                >
                                  {details}
                                </span>
                              </span>
                              <div className="flex min-w-0 flex-wrap items-start gap-x-2 gap-y-0.5">
                                {/* 질문 자체가 펼치는 단추다. 누르다가 글자가 긁혀 선택되지 않게 한다 (select-none). */}
                                <div
                                  role="button"
                                  tabIndex={0}
                                  aria-expanded={open}
                                  aria-controls={`answer-${entry.id}`}
                                  onClick={() => toggleAnswer(entry)}
                                  onKeyDown={(event) => {
                                    if (event.key !== 'Enter' && event.key !== ' ') return;
                                    event.preventDefault();
                                    toggleAnswer(entry);
                                  }}
                                  className="group flex min-w-0 cursor-pointer select-none items-start gap-1.5 rounded font-medium hover:text-interactive-primary
                                    focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-interactive-primary"
                                >
                                  {/* h-[1.5em]: 질문 한 줄의 높이(글자 크기 × 1.5)만큼의 칸을 두고 화살표를 그 가운데에 둔다. 글자 크기가 바뀌어도 첫 줄에 맞는다 */}
                                  <span
                                    aria-hidden="true"
                                    className="flex h-[1.5em] shrink-0 items-center text-gray-500 group-hover:text-interactive-primary"
                                  >
                                    {open ? <IoChevronDown size={14} /> : <IoChevronForward size={14} />}
                                  </span>
                                  <span className="min-w-0 whitespace-pre-wrap break-words">
                                    {entry.source === 'typed' ? (
                                      <span title={TYPED_QUESTION_TITLE} className={TYPED_QUESTION}>
                                        {entry.question}
                                      </span>
                                    ) : (
                                      entry.question
                                    )}
                                  </span>
                                </div>
                                {sourceBadge(entry)}
                                {statusBadge(entry)}
                                {ratingMark(entry)}
                              </div>
                              <button
                                type="button"
                                className={LIST_DELETE_BUTTON}
                                disabled={isPending}
                                onClick={() => setDialog({ type: 'entries', target: 'entry', entries: [entry] })}
                              >
                                삭제
                              </button>
                              {open && (
                                <>
                                  {/* 답변이 나오기 시작한 시각. 글자가 한 번도 나오지 않았으면 비워 둔다. */}
                                  <span className="text-[13px] leading-[21px] tabular-nums text-gray-400 md:text-[14px] md:leading-[22.5px]">
                                    {entry.answer && entry.firstMs != null && (
                                      <time dateTime={new Date(entry.at + entry.firstMs).toISOString()}>
                                        {formatClock(entry.at + entry.firstMs)}
                                      </time>
                                    )}
                                  </span>
                                  {/* pl-5: 질문 글자와 같은 자리에서 시작한다 (화살표 14px + 틈 6px) */}
                                  <div id={`answer-${entry.id}`} className="col-span-2 min-w-0 pl-5">
                                    {entry.answer && <p className="whitespace-pre-wrap break-words text-gray-800">{entry.answer}</p>}
                                    {/* 답변 바로 아래에 붙으면 답변의 마지막 줄처럼 보여서, 답변이 있을 때는 조금 띄운다 */}
                                    <p className={`text-[13px] md:text-[14px] text-gray-500 ${entry.answer ? 'mt-1.5' : ''}`}>{details}</p>
                                  </div>
                                </>
                              )}
                            </li>
                          );
                        })}
                      </ol>
                    )}
                  </li>
                );
              })}
            </ol>
          )}
        </section>
      </div>

      {dialog?.type === 'entries' && (
        <ConfirmDialog
          title={dialog.target === 'conversation' ? '대화 삭제' : '기록 삭제'}
          confirmLabel="삭제"
          danger
          pending={isPending}
          onClose={() => setDialog(null)}
          onConfirm={() =>
            run(() =>
              deleteChatLogEntriesAction(
                dataset,
                day,
                dialog.entries.map((entry) => entry.id)
              )
            )
          }
        >
          <p>
            {dialog.target === 'conversation' ? (
              <>
                이 대화의 질문 <strong>{formatCount(dialog.entries.length)}개</strong>와 그 답변을 지웁니다.
              </>
            ) : (
              '이 질문과 답변을 지웁니다.'
            )}{' '}
            되돌릴 수 없습니다.
          </p>
          <p className="mt-2 px-3 py-2 bg-gray-50 rounded-md text-gray-700 line-clamp-3 whitespace-pre-wrap break-words">
            {dialog.entries[0].question}
          </p>
          {datasetWarning}
        </ConfirmDialog>
      )}

      {dialog?.type === 'day' && (
        <ConfirmDialog
          title="하루치 기록 삭제"
          confirmLabel="날짜 삭제"
          danger
          pending={isPending}
          acceptedTexts={[day]}
          promptText={day}
          onClose={() => setDialog(null)}
          onConfirm={(typed) => run(() => deleteChatLogDayAction(dataset, day, typed))}
        >
          <p>
            <strong>{formatDay(day)}</strong>의 기록 <strong>{formatCount(entries.length)}건</strong>을 지웁니다. 지금 걸러 보는
            조건과 상관없이 그날 기록이 모두 지워지고, 되돌릴 수 없습니다.
          </p>
          {datasetWarning}
        </ConfirmDialog>
      )}

      {dialog?.type === 'all' && (
        <ConfirmDialog
          title="전체 기록 삭제"
          confirmLabel="전체 삭제"
          danger
          pending={isPending}
          acceptedTexts={[DELETE_ALL_CONFIRM_TEXT]}
          promptText={DELETE_ALL_CONFIRM_TEXT}
          onClose={() => setDialog(null)}
          onConfirm={(typed) => run(() => deleteAllChatLogsAction(dataset, typed))}
        >
          <p>
            남아 있는 기록 <strong>전부</strong>({daysWithData}일치, 질문 {formatCount(totalQuestions)}건)를 지웁니다. 되돌릴 수
            없습니다.
          </p>
          <p className="mt-2 text-gray-600">사용 한도를 세는 숫자는 그대로라서, 오늘 남은 한도는 늘어나지 않습니다.</p>
          {datasetWarning}
        </ConfirmDialog>
      )}

      {reviewScope && reviewTarget && (
        <ChatReviewDialog
          // key: 범위가 바뀌면 창을 새로 띄운다 (창은 열릴 때 한 번만 저장된 검토를 읽는다)
          key={reviewTarget.key}
          dataset={dataset}
          scope={reviewScope}
          label={reviewTarget.label}
          questions={reviewTarget.questions}
          models={settings.reviewModels}
          defaultModel={settings.reviewModel}
          onClose={() => setReviewScope(null)}
        />
      )}
    </div>
  );
}
