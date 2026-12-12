'use client';

import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';

import { deleteChatReviewAction, readChatReviewsAction } from '@/app/admin/chatbot/actions';
import { BUTTON_PLAIN, BUTTON_PRIMARY, BUTTON_SMALL_DANGER, BUTTON_SMALL_PLAIN } from '@/components/Admin/ConfirmDialog';
import { koreaDay } from '@/lib/chat/contract';
import {
  CHAT_REVIEW_KEEP,
  CHAT_REVIEW_PATH,
  CHAT_REVIEW_TRAILER_MARK,
  chatReviewJudgedOf,
  parseReviewRefs,
  parseReviewVerdict,
  SOURCE_LABEL,
  toChatReviewJudged,
  toChatReviewRecords,
  type ChatDataset,
  type ChatReview,
  type ChatReviewEnd,
  type ChatReviewModelOption,
  type ChatReviewRecord,
  type ChatReviewRequest,
  type ChatReviewScope,
  type ChatReviewTrailer,
  type ChatReviewVerdict,
  type ChatReviewVerdictRow,
} from '@/lib/chatAdminShared';

/**
 * 대화 검토 창. 관리자 챗봇 화면의 "검토" 버튼이 연다 (`ChatLogAdmin.tsx`). 무엇을 검토하는지는 `src/lib/chatReview.ts`에 있다.
 *
 * 열면 그 범위(대화 하나, 한 날짜, 또는 남아 있는 기록 전부)의 저장된 검토들을 읽어 가장 새것을 보여 준다 (서버 액션, Redis 명령 2개).
 * 범위가 달라도 창은 같다. 다른 것은 제목과 설명에 적는 범위의 이름(label)과 질문 수뿐이다.
 * 저장된 것이 없으면 무엇을 하는 기능인지 설명하고 "검토 시작"을 기다린다. 창을 여는 것만으로는 모델을 부르지 않는다.
 *
 * 검토는 쌓인다. 다시 검토해도 앞의 검토를 덮어쓰지 않고, 범위마다 CHAT_REVIEW_KEEP개까지 남는다 (넘으면 서버가 가장 오래된 것을 지운다).
 *   - 검토가 둘 이상이면 제목 아래에 탭이 생긴다. 새것이 왼쪽이고, 탭에는 검토한 시각과 모델(추론 강도)을 두 줄로 적는다.
 *     하나뿐일 때는 탭 없이 그 검토만 보인다 (제목 아래 한 줄에 같은 정보가 있다).
 *   - 보고 있는 검토는 "검토 삭제"로 지운다. 한 번 더 물어본 뒤에 지운다.
 *   - 검토하는 동안에도 다른 탭을 눌러 앞의 검토를 읽을 수 있다. 받고 있는 검토는 맨 왼쪽의 "검토하는 중" 탭에 있다.
 *
 * 검토에 쓸 모델과 추론 강도는 아래쪽에서 고른다. 고를 수 있는 것은 서버가 준 목록뿐이고, 서버도 요청을 받을 때 다시 확인한다.
 *   - 모델을 바꾸면 추론 강도는 그대로 두되, 새 모델이 받지 않는 값이면 그 모델의 기본값으로 바꾼다.
 *   - 고른 값은 이 브라우저에 적어 두어(localStorage) 다음에 창을 열 때도 그대로 잡혀 있다.
 *     적어 둔 값이 목록에서 사라졌으면(서버 설정이 바뀜) 서버의 기본값으로 돌아간다.
 *
 * 검토를 시작하면 검토 주소(`app/admin/chatbot/review/route.ts`)에 요청을 보내고, 글이 오는 대로 보여 준다.
 *   - 글이 늘어나도 화면을 따라 내리지 않는다. 위에서부터 읽으면 된다.
 *   - 검토하는 동안에는 창이 닫히지 않는다 (바깥을 눌러도, Esc를 눌러도). 요금이 드는 일이 실수로 끊기지 않게 하기 위해서다.
 *     멈추려면 "중지"를 누른다. 멈춘 검토는 저장되지 않고, 그 전에 보던 검토가 다시 보인다.
 *   - 글이 끝까지 오지 못한 경우(시간 제한 등)에도 받은 데까지는 서버가 저장하고, 창은 어디서 왜 끊겼는지 알린다. 탭에는 "끊김"이 붙는다.
 *   - 스트림 끝의 결과(ChatReviewTrailer)가 오지 않았으면 서버가 저장하기 전에 끊긴 것이다. 받은 글은 보여 주되 저장되지 않았다고 알린다.
 *     저장되지 않은 검토는 이 창에만 있는 탭이고(테두리가 점선이다), 창을 닫으면 사라진다.
 *
 * 글은 모델이 정해진 형식으로 쓴다 (세 구역: 한눈에 보기, 고칠 것, 질문별 판정). 창은 줄의 모양을 보고 꾸민다.
 *   - "## "로 시작하는 줄은 구역 제목이다.
 *   - "1. [규칙] …"처럼 번호로 시작하는 줄은 항목의 첫 줄이다. 형광펜처럼 바탕색을 칠해, 항목이 어디서 시작하는지가 한눈에 보이게 한다.
 *   - ``` 로 감싼 부분은 그대로 붙여 넣을 글이다. 상자로 그리고 복사 버튼을 붙인다.
 *   - "질문: 8, 11" 줄은 그 번호의 질문 상자들로 바꿔 그린다: 질문한 시각, 보낸 방법, 질문, 챗봇의 답(세 줄까지).
 *     한 항목이 가리킨 질문이 셋을 넘으면 넷째부터는 접어 둔다 ("질문 7, 8 더 보기").
 *   - "8 | 아쉬움 | 1, 3" 꼴의 판정 줄들은 표로 그린다.
 * 모델은 글을 짧게 쓰려고 질문과 답을 옮겨 적지 않고 번호만 쓴다. 상자와 표에 보이는 질문과 답은 모델이 쓴 글이 아니라
 * 서버가 기록에서 골라 검토와 함께 준 것이다 (ChatReview.records). 검토를 받는 동안에는 스트림 맨 앞의 머리(ChatReviewHead)에 든 것을 쓴다.
 * 판정 표는 검토의 범위에 따라 다르게 그린다 (모델에게 어떤 질문을 적게 했는지가 다르다: ChatReview.judged).
 *   - 대화 하나의 검토: 모델이 모든 질문에 판정을 적는다 (좋음도). 그 대화의 질문을 모두 그리고(좋음은 흐리게),
 *     모델이 빠뜨린 질문은 좋음으로 채우지 않고 "판정 없음"으로 그린다.
 *   - 날짜나 전체의 검토: 모델이 아쉬움이나 틀림인 질문만 적는다. 그 줄만 그린 뒤 "(나머지 N개) 좋음" 한 줄로 묶는다.
 * 받는 중이거나 끝까지 오지 못한 글에서는 모델이 적은 줄만 그린다 (아직 적지 않은 질문을 좋음이라고 할 수 없다).
 * "한눈에 보기"의 "개선필요: N / M"은 모델이 센 수 대신 판정 줄에서 센 수로 보여 준다 (withCountedNeeds): 표와 어긋나지 않게 한다.
 *
 * 나머지는 글자 그대로 보여 준다. 모델이 형식을 벗어나도 글은 그대로 읽힌다 (꾸밈만 빠진다).
 * 형식을 바꾸기 전에 저장된 검토(다섯 구역, 줄표로 시작하는 항목)도 그대로 읽힌다.
 * 모델이 쓴 글과 기록의 글은 HTML로 해석하지 않는다 (React가 글자로만 그린다).
 */

interface ChatReviewDialogProps {
  dataset: ChatDataset;
  /** 검토할 범위. 창은 열릴 때 한 번만 저장된 검토를 읽으므로, 다른 범위를 보려면 창을 새로 띄운다 (부르는 쪽이 key를 준다) */
  scope: ChatReviewScope;
  /** 범위의 이름: "2026.12.05 (금) 19:57:07 – 19:58:39 대화", "2026.12.05 (금)", 또는 "남아 있는 기록 전부" */
  label: string;
  /** 지금 그 범위에 남아 있는 질문 수. 검토한 뒤에 기록이 바뀌었는지 견줘 본다 */
  questions: number;
  /** 고를 수 있는 모델들 (서버가 정한 목록). 비어 있으면 API 키가 없어 검토할 수 없는 상태다 */
  models: ChatReviewModelOption[];
  /** 고른 적이 없을 때 잡혀 있는 모델 */
  defaultModel: string;
  onClose: () => void;
}

/** 고른 모델과 추론 강도. effort가 null이면 추론 강도를 보내지 않는다 */
interface Choice {
  model: string;
  effort: string | null;
}

/** 마지막으로 고른 모델과 추론 강도를 적어 두는 곳 (localStorage). 형식을 바꾸면 끝의 버전을 올린다 */
const CHOICE_STORAGE_KEY = 'gli-admin:chat-review-choice:v1';

/** 목록에 있는 모델이면 그 모델과 추론 강도를 돌려준다. 추론 강도가 그 모델의 목록에 없으면 모델의 기본값으로 바꾼다 */
function findChoice(models: ChatReviewModelOption[], model: unknown, effort: unknown): Choice | null {
  const option = models.find((item) => item.id === model);
  if (!option) return null;
  const allowed = option.efforts.some((item) => item === effort);
  return { model: option.id, effort: allowed ? (effort as string | null) : option.defaultEffort };
}

/** 창이 열릴 때 잡혀 있을 값: 지난번에 고른 것, 없거나 이제 고를 수 없으면 서버의 기본값 */
function initialChoice(models: ChatReviewModelOption[], defaultModel: string): Choice {
  let saved: Partial<Choice> | null = null;
  try {
    saved = JSON.parse(window.localStorage.getItem(CHOICE_STORAGE_KEY) ?? 'null') as Partial<Choice> | null;
  } catch {
    // 저장소를 쓸 수 없거나 적힌 값이 깨져 있으면 기본값으로 시작한다
  }
  return (
    (saved && findChoice(models, saved.model, saved.effort)) ??
    findChoice(models, defaultModel, undefined) ?? { model: '', effort: null }
  );
}

/** "gpt-6.2-astra (추론 low)". 추론 강도를 보내지 않았으면 모델 이름만 */
const modelLabel = (model: string, effort: string | null) => (effort ? `${model} (추론 ${effort})` : model);

/** 화면에 보이는 검토 하나: 저장된 것, 또는 저장하지 못해 이 창에만 있는 것(unsaved) */
type ShownReview = ChatReview & { unsaved?: boolean };

/** 받고 있는 검토의 탭. 저장된 검토의 id(36진수 시각)와 겹치지 않는다 */
const LIVE_TAB = '-live';

const tabDomId = (id: string) => `chat-review-tab-${id}`;
const PANEL_ID = 'chat-review-panel';

/** 탭에 적는 모델 이름: "gpt-6.2-astra" → "astra". 앞머리가 "gpt-<버전>-" 꼴이 아니면 그대로 둔다 */
const shortModel = (model: string) => model.replace(/^gpt-\d+(?:\.\d+)*-/, '') || model;

/** 탭의 둘째 줄: "astra (medium)". 추론 강도를 보내지 않았으면 모델 이름만 */
const tabModelLabel = (model: string, effort: string | null) => (effort ? `${shortModel(model)} (${effort})` : shortModel(model));

const TAB_ON = 'border-interactive-primary bg-white text-interactive-primary ring-1 ring-interactive-primary';
const TAB_OFF = 'border-gray-300 bg-white text-gray-700 hover:bg-gray-100';

const SELECT =
  'min-w-0 max-w-[15rem] rounded-md border border-gray-300 bg-white px-2 py-1 text-[14px] md:text-[15px] text-gray-900 disabled:cursor-not-allowed disabled:opacity-40';

/** loading: 저장된 검토를 읽는 중. ready: 보여 주는 중. running: 새 검토를 받는 중 */
type Phase = 'loading' | 'ready' | 'running';

const LOGIN_LOST = '요청이 거부되었습니다. 페이지를 새로 고쳐 다시 로그인한 뒤 시도하세요.';

/** 글이 끝까지 오지 못한 까닭. 받은 데까지는 보여 준다 */
const CUT_NOTICE: Record<Exclude<ChatReviewEnd, 'complete'>, string> = {
  timeout: '서버의 시간 제한에 걸려 글이 끝까지 오지 못했습니다. 아래는 받은 데까지입니다 (중요한 것부터 쓰게 되어 있습니다).',
  length: '모델의 최대 출력 길이에 닿아 글이 끝까지 오지 못했습니다. 아래는 받은 데까지입니다.',
  interrupted: '모델 서버와의 연결이 도중에 끊겨 글이 끝까지 오지 못했습니다. 아래는 받은 데까지입니다.',
};

/** 글이 한 글자도 오지 않고 끝난 까닭 */
const EMPTY_NOTICE: Record<ChatReviewEnd, string> = {
  complete: '모델이 글을 한 글자도 내지 않고 끝냈습니다. 다시 시도해 보세요.',
  timeout:
    '시간 제한 안에 글이 시작되지 않았습니다. 모델이 생각하는 데 시간을 다 쓴 것입니다. 추론을 더 낮게 고르거나, 하루치나 대화 하나처럼 더 작은 범위를 검토해 보세요.',
  length: '모델이 최대 출력 길이를 생각하는 데 다 써서 글이 나오지 않았습니다. 추론을 더 낮게 골라 보세요.',
  interrupted: '모델 서버와의 연결이 끊겨 글을 받지 못했습니다. 잠시 뒤에 다시 시도하세요.',
};

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

/** 시각을 한국 시간으로 "2026.12.05 14:02"처럼 적는다 */
function formatMoment(at: number): string {
  const clock = new Date(at + KST_OFFSET_MS).toISOString().slice(11, 16);
  return `${koreaDay(at).replaceAll('-', '.')} ${clock}`;
}

/** 탭의 첫 줄: "12.05 14:02". 검토는 30일까지만 남으므로 해는 적지 않는다 */
const formatTabMoment = (at: number) => formatMoment(at).slice(5);

const formatCount = (count: number) => count.toLocaleString('en-US');

type Block =
  | { type: 'heading' | 'item' | 'text' | 'code'; text: string }
  /** "질문: 8, 11" 줄: 고칠 것의 근거가 된 질문들 */
  | { type: 'refs'; numbers: number[] }
  /** 이어진 판정 줄들 ("8 | 아쉬움 | 1, 3") */
  | { type: 'verdicts'; rows: ChatReviewVerdictRow[] };

/**
 * 항목의 첫 줄: "1. …"처럼 번호로, 또는 "- …"처럼 줄표로 시작한다. 검토 지시문(`src/lib/chatReview.ts`의
 * reviewInstructions)이 항목을 이렇게 시작하게 한다. 모델이 다르게 쓰면 강조만 빠지고 글은 그대로 보인다.
 */
const ITEM_HEAD = /^(?:\d+\.|[-•])\s+\S/;

/**
 * 검토 글을 구역 제목, 항목의 첫 줄, 붙여 넣을 글(코드 블록), 질문을 가리키는 줄, 판정 줄들, 그 밖의 글로 나눈다.
 * 쓰는 중이라 닫히지 않은 코드 블록도 코드로 본다. 뒤의 두 가지 줄은 서버와 같은 함수로 읽는다 (`src/lib/chatAdminShared.ts`).
 */
function parseReview(text: string): Block[] {
  const blocks: Block[] = [];
  let lines: string[] = [];
  let inCode = false;

  const flush = () => {
    // 앞뒤의 빈 줄은 뗀다. 구역 사이의 간격은 꾸밈이 맡는다
    const body = lines.join('\n').replace(/^\n+|\s+$/g, '');
    if (body) blocks.push({ type: inCode ? 'code' : 'text', text: body });
    lines = [];
  };

  for (const line of text.split('\n')) {
    const fence = line.trimStart().startsWith('```');
    const refs = inCode || fence ? null : parseReviewRefs(line);
    const verdict = inCode || fence || refs ? null : parseReviewVerdict(line);
    if (fence) {
      flush();
      inCode = !inCode;
    } else if (!inCode && line.startsWith('## ')) {
      flush();
      // 쓰는 중이라 제목의 글자가 아직 오지 않았으면 빈 제목을 그리지 않는다
      const heading = line.slice(3).trim();
      if (heading) blocks.push({ type: 'heading', text: heading });
    } else if (refs) {
      flush();
      blocks.push({ type: 'refs', numbers: refs });
    } else if (verdict) {
      flush();
      // 이어진 판정 줄은 표 하나로 모은다 (사이에 빈 줄이 있어도 같은 표다)
      const last = blocks[blocks.length - 1];
      if (last?.type === 'verdicts') last.rows.push(verdict);
      else blocks.push({ type: 'verdicts', rows: [verdict] });
    } else if (!inCode && ITEM_HEAD.test(line)) {
      flush();
      // 줄표는 뗀다 (바탕색이 항목의 시작을 알린다). 번호는 둔다: 다른 항목이 "위 1번의 답"처럼 가리킨다.
      blocks.push({ type: 'item', text: line.trim().replace(/^[-•]\s+/, '') });
    } else {
      lines.push(line);
    }
  }
  flush();
  return blocks;
}

/** 복사 버튼을 누른 결과. unsupported는 클립보드 API가 없는 환경, failed는 브라우저가 거절한 경우 */
type CopyResult = 'done' | 'unsupported' | 'failed';

/**
 * 글을 클립보드에 복사한다. 표준 클립보드 API(navigator.clipboard.writeText)만 쓴다.
 * 예전 방식(document.execCommand('copy'))은 폐기 예정이고 브라우저마다 동작이 달라 쓰지 않는다.
 *
 * 어느 브라우저에서나 되려면 지킬 것
 *   - 버튼을 누른 그 자리에서 바로 부른다. 누른 뒤 다른 일을 기다렸다가(await) 부르면 Safari가 거절한다.
 *   - 이 API는 https와 localhost에서만 있다. 개발 서버를 IP 주소(http)로 열면 없다 → 'unsupported'.
 *     그때는 서버의 포트를 내 컴퓨터로 끌어와(포트 포워딩) http://localhost:3000 으로 연다.
 *   - 있어도 브라우저가 거절할 수 있다 (권한을 막아 둠, 창이 뒤에 있음) → 'failed'.
 */
function copyToClipboard(text: string): Promise<CopyResult> {
  if (typeof navigator.clipboard?.writeText !== 'function') return Promise.resolve('unsupported');
  try {
    return navigator.clipboard.writeText(text).then(
      (): CopyResult => 'done',
      (): CopyResult => 'failed'
    );
  } catch {
    return Promise.resolve('failed');
  }
}

/** 복사하지 못한 까닭. 버튼에 마우스를 올리면 보인다 */
function describeCopyProblem(result: CopyResult): string | null {
  if (result === 'unsupported') {
    return window.isSecureContext
      ? '이 브라우저는 클립보드 복사를 지원하지 않습니다. 글을 직접 선택해 복사하세요.'
      : '복사 버튼은 https나 localhost 주소에서만 동작합니다 (지금은 http 주소입니다). 글을 직접 선택해 복사할 수 있습니다.';
  }
  if (result === 'failed') return '브라우저가 복사를 막았습니다. 글을 직접 선택해 복사하세요.';
  return null;
}

const COPY_RESULT_LABEL: Record<CopyResult, string> = { done: '복사됨', unsupported: '복사 불가', failed: '복사 실패' };

function CopyButton({ text, label, className }: { text: string; label: string; className: string }) {
  const [result, setResult] = useState<CopyResult | null>(null);
  // 복사하지 못한 까닭은 버튼의 글자가 돌아간 뒤에도 남겨 둔다 (다음에 복사되면 지운다)
  const [problem, setProblem] = useState<string | null>(null);
  const timer = useRef<number | null>(null);

  const copy = () => {
    // 여기서 바로 부른다 (`copyToClipboard`의 설명)
    void copyToClipboard(text).then((next) => {
      setResult(next);
      setProblem(describeCopyProblem(next));
      if (timer.current != null) window.clearTimeout(timer.current);
      // 못 했다는 말은 조금 더 오래 보인다
      timer.current = window.setTimeout(() => setResult(null), next === 'done' ? 1500 : 3000);
    });
  };

  return (
    <button type="button" className={className} onClick={copy} title={problem ?? undefined}>
      {result ? COPY_RESULT_LABEL[result] : label}
    </button>
  );
}

/** 질문한 시각: "19:58:05". 여러 날의 기록을 검토한 것이면 날짜를 붙인다: "12.11 19:58:05" */
function formatAsked(at: number, dated: boolean): string {
  const clock = new Date(at + KST_OFFSET_MS).toISOString().slice(11, 19);
  return dated ? `${koreaDay(at).slice(5).replace('-', '.')} ${clock}` : clock;
}

/**
 * 판정 표에서 모델이 적지 않은 질문을 어떻게 그릴지.
 *   every  검토한 질문을 모두 그린다. 적히지 않은 질문은 "판정 없음"이다: 모델이 모든 질문을 적게 되어 있었는데 빠뜨린 것이다 (대화 하나의 검토)
 *   rest   모델이 적은 줄만 그리고, 나머지는 "(나머지 N개) 좋음" 한 줄로 묶는다 (날짜나 전체의 검토: 모델이 아쉬움과 틀림만 적는다)
 *   none   모델이 적은 줄만 그린다 (받는 중이거나 끝까지 오지 못한 글: 적히지 않은 질문이 어떤지 알 수 없다)
 */
type VerdictFill = 'every' | 'rest' | 'none';

/** 판정의 색: 좋음은 흐리게, 아쉬움은 노랑, 틀림은 빨강 */
const VERDICT_STYLE: Record<ChatReviewVerdict, string> = {
  좋음: 'text-gray-500',
  아쉬움: 'rounded bg-amber-100 px-1.5 py-0.5 text-amber-900',
  틀림: 'rounded bg-red-100 px-1.5 py-0.5 text-red-800',
};
/** 모델이 판정을 적지 않은 질문. 좋음과 헷갈리지 않게 점선 테두리를 두른다 */
const VERDICT_MISSING_STYLE = 'rounded border border-dashed border-gray-300 px-1.5 py-0.5 text-gray-600';

/** 글과 함께, 글이 번호로 가리키는 질문들을 어떻게 보여 줄지 */
interface ReviewView {
  /** 번호 → 질문과 답 */
  records: Map<number, ChatReviewRecord>;
  fill: VerdictFill;
  /** 검토한 질문 수. fill이 'rest'일 때 나머지를 센다 */
  total: number;
  /** 시각 앞에 날짜도 적을지 (여러 날의 기록을 검토한 경우) */
  dated: boolean;
}

/**
 * 질문 상자 하나: 질문한 시각, 보낸 방법, 질문, 챗봇의 답. 모델은 번호만 썼고, 질문과 답은 기록에서 온 것이다.
 * 그 번호의 기록이 없으면(머리가 비어 온 큰 검토를 받는 중, 모델이 없는 번호를 씀) 번호만 적는다.
 */
function QuestionRef({ number, view }: { number: number; view: ReviewView }) {
  const record = view.records.get(number);
  if (!record) return <p className="text-gray-600">질문 {number}</p>;
  return (
    <div className="rounded-md border border-gray-200 bg-white px-3 py-2">
      <p className="text-[13px] text-gray-500 md:text-[14px]">
        질문 {number} · <span className="tabular-nums">{formatAsked(record.at, view.dated)}</span>
        {record.source && ` · ${SOURCE_LABEL[record.source]}`}
      </p>
      <p className="mt-0.5 whitespace-pre-wrap break-words font-medium text-gray-900">{record.question || '(내용 없음)'}</p>
      {/* 챗봇의 답은 세 줄까지만 보인다. 전체는 관리자 화면의 기록에 있다 */}
      <p className="mt-1 line-clamp-3 whitespace-pre-wrap break-words border-l-2 border-gray-200 pl-2 text-gray-600">
        {record.answer || '(답변 없음)'}
      </p>
    </div>
  );
}

/**
 * 한 항목이 가리킨 질문 가운데 바로 보여 주는 개수. 그보다 많으면 나머지는 접어 둔다 ("질문 7, 8 더 보기").
 * 질문 상자가 길게 이어지면 그 아래의 "문제"와 붙여 넣을 글이 멀어져서다 (실제 모델로 해 보니 한 항목이 질문 여섯을 가리키기도 했다).
 */
const REFS_SHOWN = 3;

/** "질문: 8, 11" 줄의 자리에 그리는 질문 상자들 */
function QuestionRefs({ numbers, view }: { numbers: number[]; view: ReviewView }) {
  const folded = numbers.slice(REFS_SHOWN);
  return (
    <div className="my-2 space-y-1.5">
      {numbers.slice(0, REFS_SHOWN).map((number) => (
        <QuestionRef key={number} number={number} view={view} />
      ))}
      {folded.length > 0 && (
        <details>
          <summary className="cursor-pointer text-[13px] text-gray-600 hover:text-gray-900 md:text-[14px]">
            질문 {folded.join(', ')} 더 보기
          </summary>
          <div className="mt-1.5 space-y-1.5">
            {folded.map((number) => (
              <QuestionRef key={number} number={number} view={view} />
            ))}
          </div>
        </details>
      )}
    </div>
  );
}

const VERDICT_CELL = 'px-2.5 py-1.5';
/** 시각 칸은 좁은 화면(md 미만)에서 숨긴다: 질문 칸이 좁아져 질문이 여러 줄로 접히지 않게 한다 */
const VERDICT_TIME_CELL = `hidden whitespace-nowrap tabular-nums md:table-cell ${VERDICT_CELL}`;

/** 판정 줄들을 표로 그린다. 질문 칸은 기록에서 채운다 */
function VerdictTable({ rows, view }: { rows: ChatReviewVerdictRow[]; view: ReviewView }) {
  // 모델이 같은 질문을 두 번 적었으면 뒤의 것을 쓴다
  const written = new Map(rows.map((row) => [row.number, row]));
  const numbers =
    view.fill === 'every'
      ? // 기록에 없는 번호를 모델이 적었어도 버리지 않고 그린다
        [...new Set([...view.records.keys(), ...written.keys()])].sort((a, b) => a - b)
      : [...written.keys()].filter((number) => view.fill === 'none' || written.get(number)?.verdict !== '좋음');
  const rest = view.fill === 'rest' ? view.total - numbers.length : 0;

  return (
    <div className="my-2 overflow-hidden rounded-md border border-gray-200">
      <table className="w-full border-collapse text-left">
        <thead>
          <tr className="bg-gray-50 text-[13px] text-gray-600 md:text-[14px]">
            <th className={`whitespace-nowrap text-right font-medium ${VERDICT_CELL}`}>#</th>
            <th className={`font-medium ${VERDICT_TIME_CELL}`}>시각</th>
            <th className={`w-full font-medium ${VERDICT_CELL}`}>질문</th>
            <th className={`whitespace-nowrap font-medium ${VERDICT_CELL}`}>판정</th>
            <th className={`whitespace-nowrap font-medium ${VERDICT_CELL}`}>고칠 것</th>
          </tr>
        </thead>
        <tbody>
          {numbers.map((number) => {
            const record = view.records.get(number);
            const row = written.get(number);
            // 줄이 없는 것은 모든 질문을 그릴 때(fill이 'every')뿐이다: 모델이 그 질문을 빠뜨렸다
            const verdict = row?.verdict;
            const strong = verdict === '아쉬움' || verdict === '틀림';
            return (
              // 좋음인 줄은 흐리게 두어, 고칠 것이 있는 줄이 먼저 눈에 들어오게 한다
              <tr key={number} className={`border-t border-gray-100 align-top ${strong ? 'text-gray-900' : 'text-gray-500'}`}>
                <td className={`whitespace-nowrap text-right tabular-nums ${VERDICT_CELL}`}>{number}</td>
                <td className={VERDICT_TIME_CELL}>{record ? formatAsked(record.at, view.dated) : ''}</td>
                <td className={VERDICT_CELL}>
                  {/* 긴 질문은 두 줄까지만 보인다 (전체는 위 "고칠 것"의 질문 상자와 관리자 화면의 기록에 있다) */}
                  <span className="line-clamp-2 break-words">{record?.question ?? ''}</span>
                </td>
                <td className={`whitespace-nowrap ${VERDICT_CELL}`}>
                  {verdict ? <span className={VERDICT_STYLE[verdict]}>{verdict}</span> : <span className={VERDICT_MISSING_STYLE}>판정 없음</span>}
                </td>
                <td className={`whitespace-nowrap tabular-nums ${VERDICT_CELL}`}>{row?.fixes ?? ''}</td>
              </tr>
            );
          })}
          {rest > 0 && (
            <tr className="border-t border-gray-100 align-top text-gray-500">
              <td className={VERDICT_CELL} />
              <td className={VERDICT_TIME_CELL} />
              <td className={VERDICT_CELL}>(나머지 {formatCount(rest)}개)</td>
              <td className={`whitespace-nowrap ${VERDICT_CELL}`}>
                <span className={VERDICT_STYLE.좋음}>좋음</span>
              </td>
              <td className={VERDICT_CELL} />
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

/** 판정 구역의 제목. 검토 지시문(`src/lib/chatReview.ts`의 reviewInstructions)이 이 제목을 쓰게 한다 */
const VERDICT_HEADING = '질문별 판정';

/**
 * 모델이 "한눈에 보기"에 적은 "개선필요: N / M"의 수를, 판정 줄에서 센 수와 검토한 질문 수로 바꾼다.
 * 모델이 센 N은 아래 판정 줄의 수와 어긋날 때가 있다 (실제 모델로 해 본 네 번 가운데 한 번: 9라고 쓰고 8줄을 적음).
 * 화면의 표가 기준이므로 표와 같은 수를 보여 준다. 모델이 그 줄을 쓰지 않았으면 새로 넣지는 않는다.
 * 받는 중이거나 끝까지 오지 못한 글(fill이 'none')과, 판정 구역이 없는 글(예전 형식)은 그대로 둔다.
 */
function withCountedNeeds(text: string, view: ReviewView): string {
  if (view.fill === 'none') return text;
  const verdicts = new Map<number, ChatReviewVerdict>();
  let judged = false;
  let inCode = false;
  for (const line of text.split('\n')) {
    if (line.trimStart().startsWith('```')) inCode = !inCode;
    else if (!inCode) {
      if (line.startsWith('## ') && line.slice(3).trim() === VERDICT_HEADING) judged = true;
      const row = parseReviewVerdict(line);
      if (row) verdicts.set(row.number, row.verdict);
    }
  }
  if (!judged) return text;
  const needs = [...verdicts.values()].filter((verdict) => verdict !== '좋음').length;
  // 첫 줄만 바꾼다: 그 줄은 글의 맨 앞 구역에 있다
  return text.replace(/^개선필요\s*:\s*\d+\s*\/\s*\d+[ \t]*$/m, `개선필요: ${needs} / ${view.total}`);
}

/**
 * "전체 복사"로 복사할 글. 모델이 쓴 글에는 질문이 번호로만 있어서 다른 곳에 붙이면 무슨 질문인지 알 수 없다.
 * 그래서 화면에 보이는 것처럼, 번호가 있던 자리에 질문과 챗봇의 답을 채워 넣는다. 기록이 없는 번호의 줄은 그대로 둔다.
 * "개선필요"의 수도 화면과 같게 바로잡는다 (withCountedNeeds).
 */
function expandReviewText(text: string, view: ReviewView): string {
  const oneLine = (value: string) => value.replace(/\s+/g, ' ').trim();
  let inCode = false;
  return withCountedNeeds(text, view)
    .split('\n')
    .map((line) => {
      if (line.trimStart().startsWith('```')) {
        inCode = !inCode;
        return line;
      }
      if (inCode) return line;
      const refs = parseReviewRefs(line);
      if (refs) {
        return refs
          .map((number) => {
            const record = view.records.get(number);
            if (!record) return `질문 ${number}`;
            const marks = [formatAsked(record.at, view.dated), record.source && SOURCE_LABEL[record.source]].filter(Boolean).join(' · ');
            return `질문 ${number} (${marks}): ${oneLine(record.question)}\n챗봇의 답: ${oneLine(record.answer) || '(답변 없음)'}`;
          })
          .join('\n');
      }
      const row = parseReviewVerdict(line);
      const record = row && view.records.get(row.number);
      if (row && record) {
        return [row.number, formatAsked(record.at, view.dated), oneLine(record.question), row.verdict, row.fixes || '-'].join(' | ');
      }
      return line;
    })
    .join('\n');
}

function ReviewText({ text, view }: { text: string; view: ReviewView }) {
  const blocks = useMemo(() => parseReview(withCountedNeeds(text, view)), [text, view]);
  return (
    <div>
      {blocks.map((block, index) => {
        if (block.type === 'refs') return <QuestionRefs key={index} numbers={block.numbers} view={view} />;
        if (block.type === 'verdicts') return <VerdictTable key={index} rows={block.rows} view={view} />;
        if (block.type === 'heading') {
          return (
            <h3 key={index} className="mt-6 mb-2 border-b border-gray-200 pb-1 text-[16px] font-medium first:mt-0">
              {block.text}
            </h3>
          );
        }
        if (block.type === 'item') {
          // 앞 항목의 본문과는 띄우고, 구역 제목 바로 아래이거나 한 줄짜리 항목이 이어질 때는 붙인다.
          const previous = blocks[index - 1]?.type;
          const gap = previous === 'heading' || previous === 'item' ? 'mt-2' : 'mt-5';
          return (
            <p key={index} className={`mb-1 break-words font-medium text-gray-900 ${gap}`}>
              {/* box-decoration-clone: 줄이 넘어가도 줄마다 바탕색의 양 끝이 같은 모양이다 */}
              <mark className="rounded bg-yellow-100 box-decoration-clone px-1 py-0.5 text-inherit">{block.text}</mark>
            </p>
          );
        }
        if (block.type === 'code') {
          return (
            <div key={index} className="relative my-2">
              {/* pr-16: 오른쪽 위의 복사 버튼과 글이 겹치지 않게 한다 */}
              <pre className="whitespace-pre-wrap break-words rounded-md border border-gray-200 bg-gray-50 py-2 pl-3 pr-16 font-mono text-[12px] leading-snug text-gray-900 md:text-[13px]">
                {block.text}
              </pre>
              <CopyButton
                text={block.text}
                label="복사"
                className="absolute right-1.5 top-1.5 rounded border border-gray-300 bg-white px-1.5 py-0.5 text-[12px] text-gray-700 transition-colors hover:bg-gray-100 md:text-[13px]"
              />
            </div>
          );
        }
        return (
          <p key={index} className="my-2 whitespace-pre-wrap break-words">
            {block.text}
          </p>
        );
      })}
    </div>
  );
}

/** 스트림 끝에 붙어 온 결과를 읽는다. 오지 않았거나 형식이 다르면 null */
function parseTrailer(raw: string | undefined): ChatReviewTrailer | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<ChatReviewTrailer> | null;
    if (!value || typeof value.at !== 'number' || !value.end || !(value.end in EMPTY_NOTICE)) return null;
    return {
      // 서버가 정한 이름. 없으면(있을 수 없는 일이지만) 시각에서 만든다: 서버도 그렇게 만든다
      id: typeof value.id === 'string' && value.id ? value.id : value.at.toString(36),
      at: value.at,
      model: typeof value.model === 'string' ? value.model : '',
      reasoningEffort: typeof value.reasoningEffort === 'string' ? value.reasoningEffort : null,
      conversations: typeof value.conversations === 'number' ? value.conversations : 0,
      questions: typeof value.questions === 'number' ? value.questions : 0,
      end: value.end,
      records: toChatReviewRecords(value.records),
      judged: toChatReviewJudged(value.judged),
      saved: value.saved === true,
    };
  } catch {
    return null;
  }
}

/** 스트림 맨 앞에 온 머리에서 질문과 답의 목록을 읽는다. 형식이 다르면 빈 목록 (그때는 번호만 보인다) */
function parseHeadRecords(raw: string): ChatReviewRecord[] {
  try {
    return toChatReviewRecords((JSON.parse(raw) as { records?: unknown } | null)?.records);
  } catch {
    return [];
  }
}

const toRecordMap = (records: ChatReviewRecord[]) => new Map(records.map((record) => [record.number, record]));

export function ChatReviewDialog({ dataset, scope, label, questions, models, defaultModel, onClose }: ChatReviewDialogProps) {
  const [phase, setPhase] = useState<Phase>('loading');
  /** 검토에 쓸 모델과 추론 강도. 이 창은 버튼을 눌러야 생기므로(서버에서는 그리지 않는다) 처음부터 브라우저의 저장소를 읽어도 된다 */
  const [choice, setChoice] = useState<Choice>(() => initialChoice(models, defaultModel));
  /** 이 범위의 검토들, 새것부터: 저장되어 있던 것과 이 창에서 받은 것 */
  const [reviews, setReviews] = useState<ShownReview[]>([]);
  /** 고른 탭: 검토의 id, 또는 받고 있는 검토(LIVE_TAB). 그런 탭이 없으면 맨 앞의 탭을 보여 준다 (아래 shownId) */
  const [selectedId, setSelectedId] = useState<string | null>(null);
  /** 지금 받고 있는 글과, 그 글이 번호로 가리킬 질문들 (스트림의 머리에서 온다) */
  const [live, setLive] = useState('');
  const [liveRecords, setLiveRecords] = useState<ChatReviewRecord[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  /** "검토 삭제"를 눌러 한 번 더 묻고 있는지, 지우는 요청을 보내고 기다리는 중인지 */
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  /**
   * 본문 칸을 맨 위부터 다시 보여 줄 때마다 올리는 수 (본문 칸의 key). 탭을 바꾸거나, 보던 검토가 사라졌을 때 올린다.
   * 받던 검토가 끝나 저장된 검토로 바뀔 때는 올리지 않는다: 같은 글이라, 읽던 자리가 그대로 있어야 한다.
   */
  const [panelTurn, setPanelTurn] = useState(0);

  const abortRef = useRef<AbortController | null>(null);
  const readRef = useRef(false);
  /** reviews와 같은 값. 검토를 받는 동안(start)에는 그 사이에 바뀐 목록을 봐야 해서 따로 둔다. 목록은 putReviews로만 바꾼다 */
  const reviewsRef = useRef<ShownReview[]>([]);
  const putReviews = (next: ShownReview[]) => {
    reviewsRef.current = next;
    setReviews(next);
  };

  const running = phase === 'running';
  const title = `대화 검토 · ${label}`;
  /** 지금 고른 모델. API 키가 없으면(고를 모델이 없으면) undefined */
  const option = models.find((item) => item.id === choice.model);

  /** 탭의 순서: 받고 있는 검토가 맨 앞, 그 뒤로 새것부터 */
  const tabIds = [...(running ? [LIVE_TAB] : []), ...reviews.map((item) => item.id)];
  const shownId = selectedId != null && tabIds.includes(selectedId) ? selectedId : (tabIds[0] ?? null);
  const showingLive = shownId === LIVE_TAB;
  /** 보고 있는 검토. 받고 있는 검토를 보는 중이거나 검토가 하나도 없으면 null */
  const review = showingLive ? null : (reviews.find((item) => item.id === shownId) ?? null);
  const savedCount = reviews.filter((item) => !item.unsaved).length;

  /** 탭을 고른다. 앞의 탭에 대한 알림과 삭제 확인은 거둔다 */
  const select = (id: string) => {
    setSelectedId(id);
    setPanelTurn((turn) => turn + 1);
    setConfirming(false);
    setProblem(null);
    setNote(null);
  };

  const choose = (next: Choice) => {
    setChoice(next);
    try {
      window.localStorage.setItem(CHOICE_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // 적어 두지 못해도 이번 검토에는 고른 값을 쓴다
    }
  };

  // 창이 열릴 때 저장된 검토들을 한 번 읽는다.
  // 개발 모드는 effect를 두 번 실행한다(StrictMode). 그때 저장소를 두 번 읽지 않도록 읽었다는 표시를 ref에 둔다.
  useEffect(() => {
    if (readRef.current) return;
    readRef.current = true;
    readChatReviewsAction(dataset, scope).then(
      (result) => {
        if (result.ok) {
          reviewsRef.current = result.reviews;
          setReviews(result.reviews);
        } else setProblem(result.message);
        setPhase('ready');
      },
      () => {
        setProblem(LOGIN_LOST);
        setPhase('ready');
      }
    );
  }, [dataset, scope]);

  // 창이 사라지면 받던 검토를 끊는다 (서버도 모델을 멈춘다).
  useEffect(() => () => abortRef.current?.abort(), []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      // 삭제를 묻는 중이면 Esc는 그 물음만 거둔다
      if (confirming) setConfirming(false);
      else if (!running) onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [running, confirming, onClose]);

  // 고른 탭이 탭 줄 밖으로 밀려나 있으면 보이는 자리로 옮긴다 (탭이 많거나 화면이 좁아 옆으로 미는 경우)
  useEffect(() => {
    if (shownId != null) document.getElementById(tabDomId(shownId))?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [shownId, running]);

  /**
   * 받은 검토를 목록 맨 앞에 넣는다. 저장된 검토가 CHAT_REVIEW_KEEP개를 넘으면 서버가 가장 오래된 것을 지우므로
   * 여기서도 뺀다. 빠진 검토들을 돌려준다.
   */
  const addReview = (next: ShownReview): ShownReview[] => {
    const all = [next, ...reviewsRef.current];
    const dropped = next.unsaved ? [] : all.filter((item) => !item.unsaved).slice(CHAT_REVIEW_KEEP);
    putReviews(all.filter((item) => !dropped.includes(item)));
    return dropped;
  };

  const start = async () => {
    const controller = new AbortController();
    abortRef.current = controller;
    /** 시작하기 전에 보던 탭. 검토가 남지 않고 끝나면(멈춤, 실패) 여기로 돌아간다 */
    const before = shownId;
    /** 받은 검토의 탭. 남은 검토가 있으면 그 id */
    let added: string | null = null;
    setPhase('running');
    setSelectedId(LIVE_TAB);
    setPanelTurn((turn) => turn + 1);
    setConfirming(false);
    setLive('');
    setLiveRecords([]);
    setProblem(null);
    setNote(null);

    let received = '';
    /** 스트림의 머리에서 읽은 질문들. 머리가 다 오기 전에는 null */
    let headRecords: ChatReviewRecord[] | null = null;
    try {
      const response = await fetch(CHAT_REVIEW_PATH, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dataset,
          scope,
          model: choice.model,
          reasoningEffort: choice.effort,
        } satisfies ChatReviewRequest),
        signal: controller.signal,
      });
      if (!response.ok || !response.body) {
        const body = (await response.json().catch(() => null)) as { message?: unknown } | null;
        setProblem(
          typeof body?.message === 'string'
            ? body.message
            : response.status === 401 || response.status === 404
              ? LOGIN_LOST
              : `검토를 시작하지 못했습니다 (HTTP ${response.status}).`
        );
        return;
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        received += decoder.decode(value, { stream: true });
        // 스트림은 머리, 글, 결과의 순서다. 머리가 다 와야(첫 구분 글자) 글이 시작된다.
        const parts = received.split(CHAT_REVIEW_TRAILER_MARK);
        if (parts.length >= 2) {
          if (headRecords == null) {
            headRecords = parseHeadRecords(parts[0]);
            setLiveRecords(headRecords);
          }
          setLive(parts[1]);
        }
      }
      received += decoder.decode();

      const [, text = '', rawTrailer] = received.split(CHAT_REVIEW_TRAILER_MARK);
      const trailer = parseTrailer(rawTrailer);
      if (!trailer) {
        // 결과가 오지 않았다: 서버가 저장하기 전에 멈췄거나 연결이 끊겼다.
        if (text.trim() === '') {
          setProblem('검토가 도중에 끊겼습니다. 받은 글이 없습니다. 잠시 뒤에 다시 시도하세요.');
        } else {
          const at = Date.now();
          // 저장소에 없는 검토라 이 창에서만 쓰는 이름을 붙인다 ("-"로 시작해 저장된 검토의 id와 겹치지 않는다)
          added = `-local-${at.toString(36)}`;
          addReview({
            id: added,
            at,
            model: choice.model,
            reasoningEffort: choice.effort,
            conversations: 0,
            questions,
            end: 'interrupted',
            records: headRecords ?? [],
            judged: chatReviewJudgedOf(scope, questions),
            text,
            unsaved: true,
          });
          setProblem('검토가 도중에 끊겨 저장되지 않았습니다. 아래는 받은 데까지입니다. 필요하면 복사해 두세요.');
        }
        return;
      }
      if (text.trim() === '') {
        setProblem(EMPTY_NOTICE[trailer.end]);
        return;
      }
      const { saved, ...info } = trailer;
      // 저장하지 못한 검토는 저장소에 없으므로, 이 창에서만 쓰는 이름을 붙인다
      added = saved ? info.id : `-local-${info.id}`;
      const dropped = addReview({ ...info, id: added, text, unsaved: !saved });
      if (!saved) setNote('검토를 저장하지 못했습니다. 이 창을 닫으면 사라지니 필요하면 복사해 두세요.');
      else if (dropped.length > 0) {
        setNote(
          `검토는 범위마다 ${CHAT_REVIEW_KEEP}개까지 둡니다. 가장 오래된 검토(${dropped.map((item) => formatTabMoment(item.at)).join(', ')})를 지웠습니다.`
        );
      }
    } catch {
      if (controller.signal.aborted) {
        setNote(
          reviewsRef.current.length > 0
            ? '검토를 멈췄습니다. 멈춘 검토는 저장되지 않았고, 아래는 앞서 저장된 검토입니다.'
            : '검토를 멈췄습니다. 멈춘 검토는 저장되지 않았습니다.'
        );
      } else {
        setProblem('연결이 끊겼습니다. 잠시 뒤에 다시 시도하세요.');
      }
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      // 받는 동안 다른 탭을 보고 있었으면 그대로 둔다. "검토하는 중" 탭을 보고 있었으면 받은 검토로, 남은 것이 없으면 전에 보던 탭으로 간다.
      const next = added ?? before;
      setSelectedId((current) => (current === LIVE_TAB ? next : current));
      // 남은 검토가 없으면 전에 보던 검토가 다시 나온다. 위쪽의 알림이 보이게 맨 위로 올린다.
      if (added == null) setPanelTurn((turn) => turn + 1);
      setLive('');
      setLiveRecords([]);
      setPhase('ready');
    }
  };

  const stop = () => abortRef.current?.abort();

  /** 보고 있는 검토를 지운다. 저장되지 않은 검토는 이 창의 목록에서만 뺀다 */
  const remove = async () => {
    if (!review) return;
    const target = review;
    const drop = () => {
      const list = reviewsRef.current;
      const index = list.findIndex((item) => item.id === target.id);
      const next = list.filter((item) => item.id !== target.id);
      putReviews(next);
      // 지운 자리로 올라온 검토(하나 더 오래된 것), 없으면 그 앞의 것을 보여 준다
      setSelectedId((next[index] ?? next[index - 1])?.id ?? null);
      setPanelTurn((turn) => turn + 1);
      setConfirming(false);
    };

    setProblem(null);
    setNote(null);
    if (target.unsaved) {
      drop();
      return;
    }
    setDeleting(true);
    try {
      const result = await deleteChatReviewAction(dataset, scope, target.id);
      if (result.ok) drop();
      else setProblem(result.message);
    } catch {
      setProblem(LOGIN_LOST);
    } finally {
      setDeleting(false);
    }
  };

  /** 탭 줄에서 화살표, Home, End로 탭을 옮긴다 */
  const onTabKeyDown = (event: ReactKeyboardEvent) => {
    const index = shownId == null ? -1 : tabIds.indexOf(shownId);
    const next =
      event.key === 'ArrowRight'
        ? tabIds[index + 1]
        : event.key === 'ArrowLeft'
          ? tabIds[index - 1]
          : event.key === 'Home'
            ? tabIds[0]
            : event.key === 'End'
              ? tabIds[tabIds.length - 1]
              : undefined;
    if (next == null || next === shownId) return;
    event.preventDefault();
    select(next);
    // 고른 탭만 Tab 키로 닿으므로(tabIndex), 초점도 함께 옮긴다
    window.requestAnimationFrame(() => document.getElementById(tabDomId(next))?.focus());
  };

  const changed = review != null && !review.unsaved && review.questions !== questions;
  const showTabs = tabIds.length >= 2;

  /** 전체 검토는 여러 날의 기록이라, 질문한 시각에 날짜를 붙인다 */
  const dated = scope.type === 'all';
  const liveView = useMemo(
    (): ReviewView => ({ records: toRecordMap(liveRecords), fill: 'none', total: 0, dated }),
    [liveRecords, dated]
  );
  /**
   * 보고 있는 검토를 그리는 방법. 판정 표에 모든 질문을 그리는 것은, 모델에게 모든 질문을 적게 했고(대화 하나의 검토)
   * 그 질문이 모두 함께 저장되어 있을 때다.
   */
  const reviewView = useMemo((): ReviewView | null => {
    if (!review) return null;
    const fill: VerdictFill =
      review.end !== 'complete'
        ? 'none'
        : review.judged === 'every' && review.questions > 0 && review.records.length === review.questions
          ? 'every'
          : 'rest';
    return { records: toRecordMap(review.records), fill, total: review.questions, dated };
  }, [review, dated]);

  return (
    <div
      className="fixed inset-0 z-modal flex items-center justify-center bg-black/50 px-4 py-6"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !running) onClose();
      }}
    >
      {/* 본문 글자: 15px, 좁은 화면(md 미만)에서는 14px. 관리자 화면의 날짜 표, 질문·답변과 같다. 크기를 정하는 기준은 `ChatLogAdmin.tsx`의 LIST_TEXT 설명에 있다 */}
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="flex max-h-full w-full max-w-3xl flex-col rounded-xl bg-white text-[14px] md:text-[15px] shadow-xl"
      >
        <div className="border-b border-gray-200 px-5 pb-3 pt-5">
          <h2 className="text-[17px] font-medium md:text-[19px]">{title}</h2>

          {/*
            검토가 둘 이상일 때의 탭. 새것이 왼쪽이고, 자리가 모자라면 옆으로 민다 (-mx-5 px-5: 창의 양 끝까지 밀린다).
            py-1: 고른 탭의 바깥 테두리(ring)가 잘리지 않게 한다.
          */}
          {showTabs && (
            <div
              role="tablist"
              aria-label="검토 목록"
              className="-mx-5 mt-2 flex gap-1.5 overflow-x-auto px-5 py-1"
              onKeyDown={onTabKeyDown}
            >
              {tabIds.map((id) => {
                const item = reviews.find((entry) => entry.id === id);
                const on = id === shownId;
                const cut = item != null && item.end !== 'complete';
                return (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    id={tabDomId(id)}
                    aria-selected={on}
                    aria-controls={PANEL_ID}
                    tabIndex={on ? 0 : -1}
                    title={
                      item
                        ? [
                            `${formatMoment(item.at)} 검토`,
                            modelLabel(item.model, item.reasoningEffort),
                            cut && '글이 끝까지 오지 못함',
                            item.unsaved && '저장되지 않음 (창을 닫으면 사라집니다)',
                          ]
                            .filter(Boolean)
                            .join(' · ')
                        : `지금 받고 있는 검토 · ${modelLabel(choice.model, choice.effort)}`
                    }
                    onClick={() => select(id)}
                    className={`shrink-0 rounded-md border px-2.5 py-1 text-left leading-tight transition-colors ${on ? TAB_ON : TAB_OFF} ${
                      item?.unsaved ? 'border-dashed' : ''
                    }`}
                  >
                    {/* 첫 줄: 검토한 시각. 둘째 줄: 모델 (추론 강도) */}
                    <span className="block whitespace-nowrap text-[13px] font-medium tabular-nums md:text-[14px]">
                      {item ? formatTabMoment(item.at) : '검토하는 중'}
                      {cut && <span className="ml-1.5 text-[12px] font-normal text-amber-700 md:text-[13px]">끊김</span>}
                    </span>
                    <span className={`block max-w-[11rem] truncate text-[12px] md:text-[13px] ${on ? '' : 'text-gray-500'}`}>
                      {item ? tabModelLabel(item.model, item.reasoningEffort) || '\u00a0' : tabModelLabel(choice.model, choice.effort)}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {/*
            왼쪽에 설명, 오른쪽에 "검토 삭제". 좁은 화면에서는 설명이 버튼 옆에서 줄을 바꾼다 (버튼이 한 줄을 따로 차지하지 않는다).
            basis-[12rem]: 설명에 그만큼의 폭도 남지 않으면(삭제를 묻는 글이 길다) 오른쪽 것이 아랫줄로 내려간다.
          */}
          <div className={`flex flex-wrap items-start justify-between gap-x-3 gap-y-1 ${showTabs ? 'mt-2' : 'mt-1'}`}>
            {/* 무엇을 보고 있는지: 받는 중, 또는 언제 어느 모델로 검토한 것인지 */}
            <p className="min-w-0 flex-1 basis-[12rem] text-[13px] md:text-[14px] text-gray-500" aria-live="polite">
              {showingLive ? (
                `검토하는 중입니다 · ${modelLabel(choice.model, choice.effort)}`
              ) : phase === 'loading' ? (
                '저장된 검토를 읽는 중입니다…'
              ) : review ? (
                [
                  `${formatMoment(review.at)} 검토`,
                  modelLabel(review.model, review.reasoningEffort),
                  review.conversations > 0 && `대화 ${formatCount(review.conversations)}개`,
                  `질문 ${formatCount(review.questions)}건`,
                  review.unsaved && '저장되지 않음',
                ]
                  .filter(Boolean)
                  .join(' · ')
              ) : (
                '아직 검토한 적이 없습니다.'
              )}
            </p>
            {/* 보고 있는 검토 지우기. 검토하는 동안에는 숨긴다. 되돌릴 수 없으므로 그 자리에서 한 번 더 묻는다 */}
            {review &&
              phase === 'ready' &&
              (confirming ? (
                <span className="ml-auto flex items-center gap-1.5 text-[13px] md:text-[14px] text-gray-700">
                  이 검토를 지울까요?
                  <button type="button" className={BUTTON_SMALL_DANGER} disabled={deleting} onClick={remove}>
                    {deleting ? '지우는 중…' : '지우기'}
                  </button>
                  <button type="button" className={BUTTON_SMALL_PLAIN} disabled={deleting} onClick={() => setConfirming(false)}>
                    취소
                  </button>
                </span>
              ) : (
                <button type="button" className={`${BUTTON_SMALL_DANGER} ml-auto`} onClick={() => setConfirming(true)}>
                  검토 삭제
                </button>
              ))}
          </div>
        </div>

        {/*
          글이 늘어나도 화면을 따라 내리지 않는다. 위에서부터 읽는 글이고, 읽는 속도보다 빨리 온다.
          key: 탭을 바꾸면 이 칸을 새로 그려 맨 위부터 보이게 한다 (앞의 검토를 읽던 자리가 남지 않는다).
        */}
        <div
          key={panelTurn}
          id={PANEL_ID}
          role={showTabs ? 'tabpanel' : undefined}
          aria-labelledby={showTabs && shownId != null ? tabDomId(shownId) : undefined}
          className="min-h-0 flex-1 overflow-y-auto px-5 py-4 leading-relaxed"
        >
          {problem && <p className="mb-3 rounded-md bg-red-50 px-3 py-2 text-red-700">{problem}</p>}
          {note && <p className="mb-3 rounded-md bg-gray-100 px-3 py-2 text-gray-700">{note}</p>}

          {showingLive ? (
            live ? (
              <>
                <ReviewText text={live} view={liveView} />
                <p className="mt-2 text-[13px] md:text-[14px] text-gray-500">쓰는 중…</p>
              </>
            ) : (
              <p className="text-gray-500">모델이 대화를 읽고 있습니다. 글이 나오기 시작하면 여기에 보입니다…</p>
            )
          ) : review ? (
            <>
              {review.end !== 'complete' && (
                <p className="mb-3 rounded-md bg-amber-50 px-3 py-2 text-amber-900">{CUT_NOTICE[review.end]}</p>
              )}
              {changed && (
                <p className="mb-3 rounded-md bg-gray-100 px-3 py-2 text-gray-700">
                  검토한 뒤에 기록이 바뀌었습니다 (그때 질문 {formatCount(review.questions)}건, 지금 {formatCount(questions)}건).
                  다시 검토하면 지금 기록으로 새 검토를 씁니다.
                </p>
              )}
              {reviewView && <ReviewText text={review.text} view={reviewView} />}
            </>
          ) : phase === 'ready' ? (
            option ? (
              <>
                <p>
                  {label}의 질문 <strong>{formatCount(questions)}건</strong>과 지금의 챗봇 지시문을 아래에서 고른 모델에 보내,
                  챗봇이 이 연구실에 맞게 더 잘 답하려면 chat.yaml에 무엇을 넣으면 좋을지 받아 봅니다.
                </p>
                <ul className="mt-2 list-disc space-y-1 pl-5 text-gray-700">
                  <li>
                    고칠 것: 항목마다 꼬리표가 붙습니다. [규칙]은 새로운 사실 없이 넣을 수 있는 것이고, 붙여 넣을 문장과 넣을 곳(끝에 추가인지, 어느 규칙과 교체인지)이 옵니다.
                    [답변필요]는 연구실만 아는 사실이 필요한 것이고, 골라서 그대로 붙여 넣을 답의 후보가 두 개까지 옵니다.
                    [자료연결]은 사이트의 다른 자료를 챗봇에 이어 주면 되는 것입니다.
                  </li>
                  <li>
                    질문별 판정:{' '}
                    {chatReviewJudgedOf(scope, questions) === 'every'
                      ? '질문마다 판정(좋음, 아쉬움, 틀림)과, 그 질문을 고치는 항목의 번호가 표로 옵니다.'
                      : '잘 답하지 못한 질문(아쉬움, 틀림)과, 그 질문을 고치는 항목의 번호가 표로 옵니다. 나머지 질문은 좋음으로 묶어 보여 줍니다.'}{' '}
                    모델은 질문을 번호로만 적고, 질문과 챗봇의 답은 이 창이 기록에서 채워 보여 줍니다.
                  </li>
                  <li>
                    판정의 기준: 틀린 말은 없지만 방문자에게 모자랐거나 걸리는 데가 있던 답이 아쉬움이고, 사실을 틀리게 전했거나
                    지어낸 답이 틀림입니다. 망설여지는 답은 아쉬움으로 옵니다 (직접 한 번 더 보시라는 뜻입니다).
                  </li>
                </ul>
              </>
            ) : (
              <p className="text-gray-600">OPENAI_API_KEY가 없어 검토할 수 없습니다.</p>
            )
          ) : null}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-gray-200 px-5 py-3">
          {/* 검토에 쓸 모델과 추론 강도. 저장된 검토를 보고 있을 때도 고칠 수 있다 ("다시 검토"에 쓰인다) */}
          {option && (
            // 좁은 화면에서도 한 줄에 둔다: 자리가 모자라면 모델 상자가 줄어든다 (이름 끝이 잘려 보인다).
            <div className="flex min-w-0 max-w-full items-center gap-x-3 whitespace-nowrap text-[14px] md:text-[15px] text-gray-700">
              <label className="flex min-w-0 items-center gap-1.5">
                모델
                <select
                  className={SELECT}
                  value={choice.model}
                  disabled={phase !== 'ready'}
                  onChange={(event) => choose(findChoice(models, event.target.value, choice.effort) ?? choice)}
                >
                  {models.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.id}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex shrink-0 items-center gap-1.5">
                추론
                {/* 추론 강도의 값은 빈 문자열일 수 없어서, 빈 값을 "보내지 않음"(null)으로 쓴다 */}
                <select
                  className={SELECT}
                  value={choice.effort ?? ''}
                  disabled={phase !== 'ready'}
                  onChange={(event) => choose({ model: choice.model, effort: event.target.value || null })}
                >
                  {option.efforts.map((effort) => (
                    <option key={effort ?? ''} value={effort ?? ''}>
                      {effort ?? '보내지 않음'}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}
          <div className="ml-auto flex items-center gap-2">
            {/* key: 탭을 바꾸면 "복사됨" 같은 앞 탭의 결과 표시가 남지 않게 한다 */}
            {review && reviewView && (
              <CopyButton key={review.id} text={expandReviewText(review.text, reviewView)} label="전체 복사" className={BUTTON_PLAIN} />
            )}
            {running ? (
              <button type="button" className={BUTTON_PLAIN} onClick={stop}>
                중지
              </button>
            ) : (
              <button
                type="button"
                className={BUTTON_PRIMARY}
                disabled={phase === 'loading' || !option || deleting}
                title={
                  savedCount >= CHAT_REVIEW_KEEP
                    ? `검토는 범위마다 ${CHAT_REVIEW_KEEP}개까지 둡니다. 새로 검토하면 가장 오래된 검토가 지워집니다.`
                    : undefined
                }
                onClick={start}
              >
                {reviews.length > 0 ? '다시 검토' : '검토 시작'}
              </button>
            )}
            <button type="button" className={BUTTON_PLAIN} disabled={running} onClick={onClose}>
              닫기
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
