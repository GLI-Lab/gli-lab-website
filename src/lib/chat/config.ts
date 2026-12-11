import { CHAT_FOLLOW_UPS } from './contract';
import { FOLLOW_UP_INSTRUCTIONS, FOLLOW_UP_REMINDER } from './followUps';
import { givenLinksInstructions } from './givenLinks';

/**
 * 챗봇 API의 설정. 서버 전용.
 *
 * 환경변수
 *   OPENAI_API_KEY           필수. 없으면 API가 503(not_configured)으로 답한다.
 *   OPENAI_MODEL             선택. 기본값은 아래 DEFAULT_MODEL.
 *   OPENAI_BASE_URL          선택. 기본값은 OpenAI. Chat Completions 형식을 따르는 다른 서버
 *                            (예: 연구실 서버의 vLLM)로 바꿀 때 쓴다. 끝에 `/v1`까지 적는다.
 *   OPENAI_REASONING_EFFORT  선택. 적으면 요청에 reasoning_effort로 넣는다 (none, low, medium …).
 *                            적지 않으면 보내지 않아 모델 기본값을 따른다. 이 값을 받지 않는 서버도 있어서다.
 *
 * 이름에 NEXT_PUBLIC_을 붙이면 브라우저로 내려가므로 절대 붙이지 않는다.
 */

/** OpenAI에서 가장 싼 범용 모델 (2026년 11월 기준, 100만 토큰당 입력 $0.1 / 출력 $0.5). */
const DEFAULT_MODEL = 'gpt-6-luna';
const DEFAULT_BASE_URL = 'https://api.openai.com/v1';

export interface ChatServerConfig {
  apiKey: string;
  baseUrl: string;
  model: string;
  reasoningEffort: string | null;
}

/** 환경변수를 읽는다. API 키가 없으면 null. 요청마다 읽으므로 값이 바뀌면 다음 요청부터 반영된다. */
export function readChatServerConfig(): ChatServerConfig | null {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) return null;

  return {
    apiKey,
    baseUrl: (process.env.OPENAI_BASE_URL?.trim() || DEFAULT_BASE_URL).replace(/\/+$/, ''),
    model: process.env.OPENAI_MODEL?.trim() || DEFAULT_MODEL,
    reasoningEffort: process.env.OPENAI_REASONING_EFFORT?.trim() || null,
  };
}

/**
 * 지시문의 재료. 이 API를 부르는 쪽이 만들어 넘긴다 (사이트에서는 `src/data/chat.yaml`과 프로필 자료로 만든다:
 * `src/data/loaders/chatContextLoader.ts`). 이 폴더는 사이트의 자료를 직접 읽지 않는다.
 */
export interface ChatPromptParts {
  /** 챗봇이 따르는 규칙 (글) */
  instructions?: string | null;
  /** 확인된 연구실 정보 (글). 규칙 뒤에 "# Lab information"으로 붙는다 */
  labInformation?: string | null;
}

/**
 * 규칙이나 연구실 정보 중 하나라도 받지 못했을 때 쓰는 대비용 지시문. 받은 쪽이 있어도 쓰지 않고 이것만으로 답한다.
 *   - 연구실 정보가 없으면: 넘겨받은 규칙은 "Lab information에 적힌 것을 사실로 쓰라"고 하는데, 그 정보가 없으니 맞지 않는다.
 *   - 규칙이 없으면: 연구실 정보만 주면 챗봇이 규칙 없이 답하게 된다 (Markdown을 쓰거나 모르는 것을 지어낼 수 있다).
 * 자료를 읽지 못한 경우의 대비책이라 자료 파일에 두지 않고 여기에 둔다. 평소의 규칙은 여기에 사본을 두지 않는다:
 * 두 벌이 있으면 한쪽만 고쳐져서 어긋난다.
 */
const NO_INFORMATION_INSTRUCTIONS = [
  'You are the chat assistant on the website of GLI Lab (Graph & Language Intelligence Lab, Konkuk University).',
  "The lab's own materials (its members, publications, projects, schedule, contact details) are not connected to you yet.",
  'You may still answer questions about the lab, its people, or its research from what you already know.',
  "When you do, say briefly that the lab's materials are not connected yet, so the answer may be inaccurate or out of date, and suggest checking the pages of this website.",
  'If you do not actually know something, say so. Do not make up names, numbers, dates, or other specifics.',
  'For everything else, be a helpful general assistant.',
  'Reply in the language the user writes in. Keep answers concise.',
  'Write plain text only. Do not use Markdown, because the chat window shows your text as-is.',
].join('\n');

/**
 * 모델에 항상 먼저 주는 지시문을 만든다. 순서는 규칙, 연구실 정보, 후속 질문 규칙, 오늘 날짜, 이미 준 링크다.
 *
 *   1. 규칙: 넘겨받은 instructions.
 *   2. "# Lab information" 아래에 넘겨받은 연구실 정보.
 *      둘 중 하나라도 없으면 1·2·3 대신 NO_INFORMATION_INSTRUCTIONS 하나만 쓴다.
 *   3. 후속 질문 규칙 (followUps.ts의 FOLLOW_UP_INSTRUCTIONS): 답변 끝에 이어서 물을 만한 질문을 정해진 형식으로 적게 한다.
 *      서버가 그 부분을 떼어 위젯에 따로 보낸다. 넘겨받는 규칙이 아니라 코드에 있다 (형식을 코드가 읽기 때문이다).
 *      연구실 정보로 답할 수 있는 질문만 제안하게 하므로, 연구실 정보가 없을 때(대비용 지시문)는 붙이지 않는다.
 *   4. 오늘 날짜 한 줄 (한국 시간, todayLine). 붙이지 않으면 모델은 오늘이 며칠인지 모르거나,
 *      모델 API가 알려 주는 UTC 날짜를 써서 한국의 자정부터 오전 9시까지 하루 전 날짜를 말한다.
 *   5. 이미 준 링크 (givenLinks.ts의 givenLinksInstructions): 이 대화의 지난 답변에 나온 페이지 주소의 목록과, 그것을 다시 적지 말라는 글.
 *      같은 주제로 이어 물을 때 답변마다 같은 페이지 링크가 붙지 않게 한다. 지난 답변에 링크가 없었으면 (대화의 첫 질문 포함) 붙이지 않는다.
 *      링크는 연구실 정보에 적힌 주소라서, 대비용 지시문에도 붙지 않는다.
 *      후속 질문을 쓰는 동안에는 그 끝에 한 줄을 더 붙인다 (followUps.ts의 FOLLOW_UP_REMINDER): 질문 묶음을 빼먹지 않게 한다.
 *
 * 1~3은 요청마다 같은 글이라 모델 API의 프롬프트 캐시가 그대로 적용된다.
 * 하루에 한 번 바뀌는 날짜와 대화마다 다른 링크 목록은 맨 뒤에 두어 그 앞부분의 캐시를 깨지 않는다.
 *
 * @param now 지금 시각 (ms). 날짜를 정하는 데 쓴다. 넘기지 않으면 부르는 순간의 시각
 * @param givenLinks 이 대화의 지난 답변에서 이미 준 페이지 주소 (givenLinks.ts의 givenLinks). 넘기지 않으면 없는 것으로 본다
 */
export function buildSystemPrompt(parts: ChatPromptParts = {}, now: number = Date.now(), givenLinks: readonly string[] = []): string {
  const instructions = parts.instructions?.trim();
  const labInformation = parts.labInformation?.trim();
  if (!instructions || !labInformation) {
    return [NO_INFORMATION_INSTRUCTIONS, '', todayLine(now)].join('\n');
  }
  const followUps = CHAT_FOLLOW_UPS.count > 0 ? [FOLLOW_UP_INSTRUCTIONS, ''] : [];
  // 링크 목록 뒤에는 후속 질문 묶음을 잊지 말라는 한 줄을 덧붙인다 (후속 질문을 쓰는 동안에만).
  const reminder = followUps.length > 0 ? [FOLLOW_UP_REMINDER] : [];
  const given = givenLinks.length > 0 ? ['', givenLinksInstructions(givenLinks), ...reminder] : [];
  return [instructions, '', '# Lab information', labInformation, '', ...followUps, todayLine(now), ...given].join('\n');
}

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/**
 * 오늘 날짜를 알려 주는 한 줄. 한국 시간 기준이다 (한국은 서머타임이 없어 UTC+9로 고정).
 * 예: "Today is 2026-12-02 (Wednesday) in Korea (KST, UTC+9). Use this as the current date."
 * 시각은 넣지 않는다. 분마다 달라지는 글이 들어가면 요청마다 지시문이 달라진다.
 */
function todayLine(now: number): string {
  const korea = new Date(now + KST_OFFSET_MS);
  const date = korea.toISOString().slice(0, 10);
  return `Today is ${date} (${WEEKDAYS[korea.getUTCDay()]}) in Korea (KST, UTC+9). Use this as the current date.`;
}

/** 답변 하나의 최대 길이(토큰). 추론 토큰도 여기에 포함되므로 너무 낮추면 답이 비어서 올 수 있다. */
export const MAX_OUTPUT_TOKENS = 2048;

/** 모델 API를 이 시간 넘게 기다리지 않는다. src/app/api/chat/route.ts의 maxDuration보다 짧아야 한다. */
export const UPSTREAM_TIMEOUT_MS = 50_000;

/**
 * 사용 한도. 공개된 주소라 누구나 부를 수 있으므로, 요금이 새지 않게 건수를 막는다.
 * Upstash Redis(UPSTASH_REDIS_REST_URL, UPSTASH_REDIS_REST_TOKEN)에 세며, 이 환경변수가 없으면 한도 없이 동작한다.
 * 대화 기록도 같은 Redis에 남는다 (log.ts). 보관 기간은 contract.ts의 CHAT_LOG_RETENTION_DAYS.
 */
export const RATE_LIMITS = {
  /** 방문자 한 명(IP)이 1분에 보낼 수 있는 질문 수 */
  perVisitorPerMinute: 6,
  /** 방문자 한 명(IP)이 하루에 보낼 수 있는 질문 수 */
  perVisitorPerDay: 50,
  /** 사이트 전체가 하루에 받는 질문 수 */
  totalPerDay: 500,
} as const;
