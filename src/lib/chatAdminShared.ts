/**
 * 관리자 챗봇 화면(/admin/chatbot)의 서버 코드와 브라우저 코드가 함께 쓰는 타입과 상수.
 * 브라우저 쪽 컴포넌트가 가져다 쓰므로, 서버 전용 모듈(Redis, next/headers 등)을 여기서 import하면 안 된다.
 * (`import type`은 괜찮다. 타입만 가져오고 코드는 딸려 오지 않는다.)
 */

import type { ChatQuestionSource, ChatRating } from '@/lib/chat/contract';
import type { ChatLogEntry, ChatLogStatus } from '@/lib/chat/log';
import type { ChatDataset } from '@/lib/chat/store';

export type { ChatDataset, ChatLogEntry, ChatLogStatus, ChatQuestionSource, ChatRating };

/** 주소의 ?data= 값으로도 쓴다 */
export const CHAT_DATASETS: readonly ChatDataset[] = ['production', 'development'];

export function isChatDataset(value: unknown): value is ChatDataset {
  return value === 'production' || value === 'development';
}

/** 날짜 형식("2026-11-30")이고 실제로 있는 날짜인지. 주소의 ?day= 값과 삭제 요청을 확인할 때 쓴다 */
export function isLogDay(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value;
}

/** 기록 id의 형식 (`src/lib/chat/log.ts`의 newLogId가 만든다) */
export function isLogEntryId(value: unknown): value is string {
  return typeof value === 'string' && /^[a-z0-9]{1,16}-[a-z0-9]{1,16}$/.test(value);
}

/**
 * 기록이 속한 대화를 가리키는 값. 대화 id는 위젯이 만든 값이라, 방문자까지 같아야 같은 대화로 본다.
 * id가 없는 요청(위젯을 거치지 않음)은 한 건이 대화 하나다.
 */
export const conversationKeyOf = (entry: ChatLogEntry) =>
  entry.conversation ? `${entry.visitor}/${entry.conversation}` : `single/${entry.id}`;

export const DATASET_LABEL: Record<ChatDataset, string> = { production: '운영', development: '개발용' };

/** 답변이 정상으로 끝나지 않은 경우의 이름. 화면의 표시와 내보낸 파일이 같은 말을 쓴다 */
export const STATUS_LABEL: Record<Exclude<ChatLogStatus, 'ok'>, string> = {
  empty: '빈 답변',
  stopped: '중단됨',
  timeout: '시간 초과',
  upstream_error: '모델 호출 실패',
};

/**
 * 방문자가 질문을 어떻게 보냈는지의 이름 (`src/lib/chat/contract.ts`의 ChatQuestionSource). 관리자 화면이 질문 옆에 표시로 붙인다.
 * 그 값이 없는 기록(이 표시를 남기기 전의 기록, 위젯을 거치지 않은 요청)에는 표시가 없다.
 */
export const SOURCE_LABEL: Record<ChatQuestionSource, string> = { typed: '직접 입력', example: '예시 질문', followUp: '후속 질문' };

/** 방문자가 남긴 평가의 이름. 위젯의 버튼("도움이 됐어요", "도움이 안 됐어요")을 줄여 쓴다 */
export const RATING_LABEL: Record<ChatRating, string> = { up: '도움됨', down: '도움 안 됨' };

/** 전체 기록을 지우려면 확인 창에 이 문구를 직접 입력해야 한다. 하루치를 지울 때는 그 날짜를 입력한다 */
export const DELETE_ALL_CONFIRM_TEXT = '전체 삭제';

/** 한 번의 요청으로 지울 수 있는 기록 수 (대화 하나를 통째로 지울 때를 넉넉히 덮는다) */
export const DELETE_ENTRIES_MAX = 200;

/** 날짜 하나의 요약. 날짜는 한국 시간 기준이다 */
export interface ChatAdminDay {
  day: string;
  /** 기록으로 남아 있는 질문 수. 기록을 지우면 줄어든다 */
  questions: number;
  /** 그 질문들이 속한 대화 수. 화면의 대화 목록과 같은 기준으로 센다 (conversationKeyOf) */
  conversations: number;
  /** 그 질문들을 보낸 방문자 수 (IP 기준) */
  visitors: number;
}

export interface ChatAdminData {
  /** 이 기록이 운영 데이터인지 개발용 데이터인지 */
  dataset: ChatDataset;
  /** 오늘 (한국 날짜) */
  today: string;
  /** 보관 기간 안의 날짜들. 최근 날짜가 앞 */
  days: ChatAdminDay[];
  /** 지금 펼쳐 보는 날짜 */
  day: string;
  /** 그 날짜의 기록. 시간순 (오래된 것이 앞) */
  entries: ChatLogEntry[];
  /** 그 날짜의 기록에 방문자가 남긴 평가. 기록 id → 평가. 평가가 없는 기록은 들어 있지 않다 */
  ratings: Record<string, ChatRating>;
  /** 사이트 전체 하루 한도에서 오늘 지금까지 쓴 건수. 거절된 요청도 포함한다 (한국 날짜 기준이라 0시에 0이 된다) */
  usedToday: number;
}

/** 지금 접속한 서버의 챗봇 설정. 비밀 값(API 키)은 넣지 않고, 있는지만 알린다 */
export interface ChatAdminSettings {
  hasApiKey: boolean;
  model: string;
  /** 모델 API 서버의 호스트 (예: api.openai.com) */
  host: string;
  reasoningEffort: string | null;
  /**
   * 대화를 검토할 때 부르는 모델 (`src/lib/chatReview.ts`). 답변을 만드는 모델과 따로 정한다.
   * reviewModels는 검토 창에서 고를 수 있는 모델 전부이고 (API 키가 없으면 빈 배열),
   * reviewModel과 reviewReasoningEffort는 아무것도 고르지 않았을 때 쓰는 기본값이다.
   */
  reviewModels: ChatReviewModelOption[];
  reviewModel: string;
  reviewReasoningEffort: string | null;
  limits: { perVisitorPerMinute: number; perVisitorPerDay: number; totalPerDay: number };
  retentionDays: number;
}

export type ChatAdminResult = { ok: true; message: string } | { ok: false; message: string };

/** 남아 있는 기록 전부를 내보낸 결과 (날짜 표 위의 "추출"). 성공하면 브라우저가 text를 filename이라는 파일로 내려받는다 (`src/lib/chatExport.ts`) */
export type ChatExportResult = { ok: true; message: string; filename: string; text: string } | { ok: false; message: string };

/**
 * 대화 검토 (`src/lib/chatReview.ts`). 대화 기록과 지금의 챗봇 지시문을 모델에 보내, 챗봇이 더 잘 답하려면
 * chat.yaml에 무엇을 더해야 하는지 받아 보는 기능이다. 아래는 서버와 화면이 함께 쓰는 형식이다.
 */

/**
 * 검토할 범위: 대화 하나, 한 날짜의 대화, 또는 남아 있는 대화 전부.
 *
 * 대화 하나는 그 날짜(day)와, 그 대화에 속한 질문 하나의 기록 id(entry)로 가리킨다. 화면은 대화의 첫 질문을 보낸다.
 * 서버는 그 기록을 찾아, 그날의 기록 가운데 같은 대화(conversationKeyOf)인 것을 모두 검토한다 (화면이 걸러 보는 중이어도 대화 전체다).
 * 관리자 화면은 날짜별로 기록을 읽으므로, 자정을 넘긴 대화는 날짜마다 따로 있는 대화로 다룬다.
 */
export type ChatReviewScope = { type: 'conversation'; day: string; entry: string } | { type: 'day'; day: string } | { type: 'all' };

export function isChatReviewScope(value: unknown): value is ChatReviewScope {
  if (!value || typeof value !== 'object') return false;
  const scope = value as { type?: unknown; day?: unknown; entry?: unknown };
  if (scope.type === 'all') return true;
  if (scope.type === 'day') return isLogDay(scope.day);
  return scope.type === 'conversation' && isLogDay(scope.day) && isLogEntryId(scope.entry);
}

/** 검토 창에서 고를 수 있는 모델 하나. 목록은 서버가 정한다 (`src/lib/chatReview.ts`의 readChatReviewConfig) */
export interface ChatReviewModelOption {
  id: string;
  /** 이 모델에 고를 수 있는 추론 강도. null은 "보내지 않음"이다 (요청에 reasoning_effort를 넣지 않아 모델의 기본값을 따른다) */
  efforts: (string | null)[];
  /** 이 모델을 고르면 먼저 잡히는 추론 강도. efforts 가운데 하나다 */
  defaultEffort: string | null;
}

/**
 * 검토 글이 어떻게 끝났는지.
 *   complete     모델이 끝까지 씀
 *   timeout      서버의 시간 제한에 걸려 끊김. 글은 그때까지 받은 부분이다 (아래 둘도 같다)
 *   length       모델의 최대 출력 길이에 닿아 끊김
 *   interrupted  모델 서버와의 연결이 도중에 끊김
 */
export type ChatReviewEnd = 'complete' | 'timeout' | 'length' | 'interrupted';

/**
 * 범위(대화 하나, 한 날짜, 또는 전체)마다 저장해 두는 검토의 최대 개수. 다시 검토하면 덮어쓰지 않고 쌓이고,
 * 이 개수를 넘으면 가장 오래된 것부터 지운다. 검토 하나가 몇 KB이고 길면 160KB쯤이라(글과, 글이 가리킨 질문과 답) 끝없이 쌓이게 두지 않는다.
 */
export const CHAT_REVIEW_KEEP = 5;

/**
 * 범위마다 검토를 하나만 두던 때에 저장된 검토의 id. 그때는 저장소의 칸 이름에 id가 없었다 (`src/lib/chatReview.ts`의 reviewField).
 * 그런 검토는 쓴 때부터 30일 뒤에 저절로 사라진다. 검토를 쌓는 지금 방식이 배포되고 30일이 지나면 이 값을 쓰는 코드를 지워도 된다.
 */
export const CHAT_REVIEW_LEGACY_ID = 'legacy';

/** 검토의 id 형식인지: 저장한 시각(ms)을 36진수로 적은 것, 또는 CHAT_REVIEW_LEGACY_ID */
export function isChatReviewId(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-z]{1,12}$/.test(value);
}

/**
 * 검토 글이 번호로 가리키는 질문 하나와 챗봇의 답.
 * 모델은 질문과 답을 옮겨 적지 않고 번호만 쓴다 ("질문: 8"). 화면이 이것으로 그 자리에 질문과 답을 보여 준다.
 * 번호는 모델에 보낸 대화 기록에서 그 질문에 붙은 번호다 (`src/lib/chatExport.ts`의 "질문 8").
 * 기록 id, 방문자, 위치는 들어 있지 않다.
 */
export interface ChatReviewRecord {
  number: number;
  /** 질문한 시각 (ms) */
  at: number;
  source?: ChatQuestionSource;
  /** 질문과 챗봇의 답. 길면 앞부분만 있고 끝에 "…"가 붙는다 (CHAT_REVIEW_QUESTION_MAX, CHAT_REVIEW_ANSWER_MAX) */
  question: string;
  answer: string;
}

/** 검토 하나에 함께 두는 질문과 답의 최대 개수와, 하나의 최대 길이(글자). 검토가 저장소에서 차지하는 크기를 묶어 둔다 */
export const CHAT_REVIEW_RECORDS_MAX = 100;
export const CHAT_REVIEW_QUESTION_MAX = 200;
export const CHAT_REVIEW_ANSWER_MAX = 300;

/** 저장소나 스트림에서 읽은 값을 질문 목록으로 바꾼다. 형식이 다른 것은 뺀다 (이 목록이 없던 때의 검토는 빈 배열이 된다) */
export function toChatReviewRecords(value: unknown): ChatReviewRecord[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item): ChatReviewRecord[] => {
    if (!item || typeof item !== 'object') return [];
    const raw = item as Record<string, unknown>;
    if (!Number.isInteger(raw.number) || (raw.number as number) < 1 || typeof raw.at !== 'number') return [];
    if (typeof raw.question !== 'string' || typeof raw.answer !== 'string') return [];
    const source = typeof raw.source === 'string' && raw.source in SOURCE_LABEL ? (raw.source as ChatQuestionSource) : undefined;
    return [{ number: raw.number as number, at: raw.at, ...(source ? { source } : {}), question: raw.question, answer: raw.answer }];
  });
}

/**
 * 검토 글에서 질문을 번호로 가리키는 두 가지 줄. 모델이 이렇게 쓰도록 검토 지시문이 정해 두었다
 * (`src/lib/chatReview.ts`의 reviewInstructions). 서버와 화면이 아래 함수들로 똑같이 읽는다:
 * 서버는 글이 가리킨 질문을 골라 검토와 함께 저장하고, 화면은 그 줄을 질문 상자와 표로 바꿔 그린다.
 *   "질문: 8, 11"        고칠 것의 근거가 된 질문들 (parseReviewRefs)
 *   "8 | 아쉬움 | 1, 3"  질문별 판정의 한 줄: 질문 번호 | 판정 | 그 질문을 고치는 항목의 번호들 (parseReviewVerdict)
 * 모델이 조금 다르게 써도 읽는다: "질문 8", "8번", 표처럼 양 끝에 붙인 "|".
 */
const QUESTION_NUMBER = /^(?:질문\s*)?(\d{1,5})\s*번?$/;

/** "질문: 8, 11" 줄이면 그 번호들 (겹치는 것은 하나로). 그런 줄이 아니면 null */
export function parseReviewRefs(line: string): number[] | null {
  const match = /^질문\s*:\s*(.+?)\s*\.?$/.exec(line.trim());
  if (!match) return null;
  const numbers: number[] = [];
  for (const part of match[1].split(/\s*,\s*/)) {
    const number = QUESTION_NUMBER.exec(part);
    if (!number) return null;
    numbers.push(Number(number[1]));
  }
  return [...new Set(numbers)];
}

/**
 * 질문 하나에 대한 판정. 방문자가 그 답으로 물은 것을 온전히, 걸림 없이 알게 되었는지로 가른다
 * (기준의 글은 `src/lib/chatReview.ts`의 VERDICT_CRITERIA).
 *   좋음    물은 것에 맞게, 모자람 없이 답했다. 방문자에게 걸리지 않는 흠(말투 등)만 있는 답도 좋음이다
 *   아쉬움  틀린 말은 없지만 방문자에게 모자랐거나 걸리는 데가 있었다. 망설여지면 아쉬움으로 둔다
 *   틀림    연구실에 대해 사실을 틀리게 전했거나 지시문에 없는 것을 지어냈다
 */
export type ChatReviewVerdict = '좋음' | '아쉬움' | '틀림';

/**
 * 모델에게 "질문별 판정"에 어떤 질문을 적게 했는지.
 *   every  모든 질문 (대화 하나의 검토). 좋음도 모델이 직접 적는다. 그래서 적히지 않은 질문은 좋음이 아니라 모델이 빠뜨린 것이다
 *   needs  아쉬움이나 틀림인 질문만 (날짜나 전체의 검토). 적히지 않은 질문은 좋음이다
 */
export type ChatReviewJudged = 'every' | 'needs';

/**
 * 그 범위의 검토에서 모델에게 어떤 질문을 적게 할지.
 * 대화 하나는 질문이 많지 않아 모두 적게 한다: 모델이 좋다고 본 질문과 빠뜨린 질문이 표에서 구별된다.
 * 날짜나 전체는 질문이 수백 건일 수 있어, 글이 길어지지 않게 잘 답하지 못한 질문만 적게 한다.
 * 대화 하나여도 질문이 CHAT_REVIEW_RECORDS_MAX개를 넘으면 뒤쪽으로 한다: 화면이 그 질문을 모두 그릴 수 없다.
 */
export function chatReviewJudgedOf(scope: ChatReviewScope, questions: number): ChatReviewJudged {
  return scope.type === 'conversation' && questions <= CHAT_REVIEW_RECORDS_MAX ? 'every' : 'needs';
}

/** 저장소나 스트림에서 읽은 값을 ChatReviewJudged로 바꾼다. 이 값을 두기 전의 검토는 needs다 */
export function toChatReviewJudged(value: unknown): ChatReviewJudged {
  return value === 'every' ? 'every' : 'needs';
}

export interface ChatReviewVerdictRow {
  number: number;
  verdict: ChatReviewVerdict;
  /** 그 질문을 고치는 항목의 번호들: "1, 3". 없으면 빈 문자열 */
  fixes: string;
}

/** "8 | 아쉬움 | 1, 3" 줄이면 그 내용. 그런 줄이 아니면 null */
export function parseReviewVerdict(line: string): ChatReviewVerdictRow | null {
  const match = /^\|?\s*(?:질문\s*)?(\d{1,5})\s*번?\s*\|\s*(좋음|아쉬움|틀림)\s*(?:\|\s*(.*?)\s*)?\|?$/.exec(line.trim());
  if (!match) return null;
  const fixes = match[3] ?? '';
  return { number: Number(match[1]), verdict: match[2] as ChatReviewVerdict, fixes: /^(?:-|–|—|없음)?$/.test(fixes) ? '' : fixes };
}

/**
 * 검토 글이 번호로 가리킨 질문들 (겹치지 않게). 고칠 것의 근거로 든 질문이 앞이고, 판정 줄에만 나온 질문이 뒤다:
 * 함께 저장할 수 있는 개수에 한도가 있어서(CHAT_REVIEW_RECORDS_MAX) 더 자세히 다룬 것부터 둔다.
 * 코드 블록(``` 로 감싼, 그대로 붙여 넣을 글) 안은 보지 않는다.
 */
export function reviewQuestionNumbers(text: string): number[] {
  const cited: number[] = [];
  const judged: number[] = [];
  let inCode = false;
  for (const line of text.split('\n')) {
    if (line.trimStart().startsWith('```')) inCode = !inCode;
    else if (!inCode) {
      const refs = parseReviewRefs(line);
      if (refs) cited.push(...refs);
      else {
        const row = parseReviewVerdict(line);
        if (row) judged.push(row.number);
      }
    }
  }
  return [...new Set([...cited, ...judged])];
}

/** 검토 한 번에 대한 정보 (글은 빼고) */
export interface ChatReviewInfo {
  /** 저장소에서 이 검토를 가리키는 이름. 검토가 끝난 시각(at)을 36진수로 적은 것이다. 검토 하나를 지울 때 쓴다 */
  id: string;
  /** 검토가 끝난 시각 (ms) */
  at: number;
  /** 검토한 모델과, 그때 보낸 추론 강도 (보내지 않았으면 null) */
  model: string;
  reasoningEffort: string | null;
  /** 검토에 넣은 대화 수와 질문 수. 그 뒤에 기록이 늘거나 지워졌는지 화면이 견줘 본다 */
  conversations: number;
  questions: number;
  end: ChatReviewEnd;
  /**
   * 검토 글이 번호로 가리키는 질문과 답. 화면이 글의 "질문: 8" 줄과 판정 표를 이것으로 채운다.
   * 대화 하나의 검토면 그 대화의 질문 전부이고 (판정 표에 모든 질문을 그린다), 날짜나 전체의 검토면 글이 가리킨 질문만이다.
   * CHAT_REVIEW_RECORDS_MAX개까지 둔다. 이 목록을 두기 전의 검토는 빈 배열이다.
   */
  records: ChatReviewRecord[];
  /** 모델에게 판정 줄을 어떤 질문에 적게 했는지. 화면이 적히지 않은 질문을 어떻게 그릴지 정하는 데 쓴다 */
  judged: ChatReviewJudged;
}

/** 저장해 두는 검토 하나 */
export interface ChatReview extends ChatReviewInfo {
  text: string;
}

/** 검토를 시작하는 주소 (POST). 사이트가 주소 끝에 `/`를 붙이므로(trailingSlash) 끝의 `/`까지 적는다 */
export const CHAT_REVIEW_PATH = '/admin/chatbot/review/';

/**
 * 검토 요청의 본문 (JSON).
 * model과 reasoningEffort는 검토 창에서 고른 값이다. 서버가 고를 수 있는 목록(ChatReviewModelOption)에 있는 값인지 확인한다.
 * 빼고 보내면 기본값을 쓴다: 모델은 서버의 기본 모델, 추론 강도는 그 모델의 defaultEffort.
 * reasoningEffort가 null이면 추론 강도를 보내지 않는다 (그 모델이 "보내지 않음"을 고를 수 있을 때만 받는다).
 */
export interface ChatReviewRequest {
  dataset: ChatDataset;
  scope: ChatReviewScope;
  model?: string;
  reasoningEffort?: string | null;
}

/**
 * 검토 응답은 글자가 순서대로 오는 스트림이고, 이 글자로 세 부분이 나뉜다:
 *   머리(ChatReviewHead, JSON) + 이 글자 + 검토 글 + 이 글자 + 결과(ChatReviewTrailer, JSON)
 * 모델이 쓰는 글에는 나오지 않는 제어 문자(U+001E, 기록 구분자)라서 글과 섞이지 않는다 (JSON 안에서는 \u001e로 적힌다).
 * 결과가 오지 않고 스트림이 끝났으면 도중에 끊긴 것이다 (서버가 멈췄거나 연결이 끊김).
 */
export const CHAT_REVIEW_TRAILER_MARK = '\u001e';

/**
 * 스트림 맨 앞에 오는 머리. 글이 오는 동안에도 화면이 "질문: 8" 줄을 그 질문과 답으로 채워 보여 줄 수 있게, 글보다 먼저 보낸다.
 * records는 검토하는 질문 전부다. 질문이 CHAT_REVIEW_RECORDS_MAX개를 넘으면 비어 있고,
 * 그때는 글이 다 온 뒤에 결과(ChatReviewTrailer)의 records로 채운다.
 */
export interface ChatReviewHead {
  records: ChatReviewRecord[];
}

/** 스트림 맨 끝에 오는 결과. saved가 false면 저장되지 않았다 (글이 비었거나 저장소에 쓰지 못함) */
export interface ChatReviewTrailer extends ChatReviewInfo {
  saved: boolean;
}

/** 한 범위에 저장해 둔 검토들을 읽은 결과. 새것부터 늘어놓는다. 아직 검토한 적이 없으면 빈 배열 */
export type ChatReviewReadResult = { ok: true; reviews: ChatReview[] } | { ok: false; message: string };
