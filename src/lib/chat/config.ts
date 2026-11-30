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

const ROLE = 'You are the chat assistant on the website of GLI Lab (Graph & Language Intelligence Lab, Konkuk University).';
const HONESTY = 'If you do not actually know something, say so. Do not make up names, numbers, dates, or other specifics.';
const STYLE = [
  'For everything else, be a helpful general assistant.',
  'Reply in the language the user writes in. Keep answers concise.',
  'Write plain text only. Do not use Markdown, because the chat window shows your text as-is.',
];

/**
 * 모델에 항상 먼저 주는 지시문을 만든다.
 *
 * @param labInformation 확인된 연구실 정보 (글). 이 API를 부르는 쪽이 만들어 넘긴다
 *   (사이트에서는 `src/lib/chatContext.ts`가 프로필 자료로 만든다). 없으면 null.
 *
 * 연구실 정보가 있으면: 그 내용을 사실로 쓰게 하고, 거기 없는 연구실 이야기는 모델이 원래 아는 범위에서 답하되
 *   "이 부분은 아직 연결되지 않아 틀리거나 오래됐을 수 있다"고 밝히고 사이트의 페이지로 안내하게 한다.
 * 없으면: 연구실에 대한 모든 답에 그 말을 붙이게 한다.
 * 어느 쪽이든 실제로 모르는 것은 모른다고 하게 한다 (이름·숫자·날짜를 지어내지 않게).
 *
 * 규칙을 앞에, 연구실 정보를 뒤에 둔다. 둘 다 요청마다 같은 글이라 모델 API의 프롬프트 캐시가 그대로 적용된다.
 */
export function buildSystemPrompt(labInformation: string | null): string {
  if (!labInformation) {
    return [
      ROLE,
      "The lab's own materials (its members, publications, projects, schedule, contact details) are not connected to you yet.",
      // 'You have not been given any information about the lab: its members, publications, projects, schedule, or contact details.',
      // 'If asked about those, say you do not have that information yet and suggest looking at the pages of this website. Never guess or invent such facts.',
      'You may still answer questions about the lab, its people, or its research from what you already know.',
      "When you do, say briefly that the lab's materials are not connected yet, so the answer may be inaccurate or out of date, and suggest checking the pages of this website.",
      HONESTY,
      ...STYLE,
    ].join('\n');
  }

  return [
    ROLE,
    'Facts about the lab that you can rely on are listed under "Lab information" at the end of this message. When they answer the question, use them, and prefer them over anything else you know.',
    'When a fact comes with a page path (for example /people/members/), you may give that path so the visitor can read more on this website.',
    'Anything about the lab that is not listed there is not connected to you yet. You may answer such questions from what you already know, but say briefly that this part is not connected yet, so it may be inaccurate or out of date, and suggest checking the pages of this website.',
    HONESTY,
    ...STYLE,
    '',
    '# Lab information',
    labInformation,
  ].join('\n');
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
