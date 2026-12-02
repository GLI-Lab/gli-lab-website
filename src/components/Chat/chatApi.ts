import {
  CHAT_ANSWER_HEADER,
  CHAT_EXTRAS_SEPARATOR,
  CHAT_FOLLOW_UPS,
  CHAT_LIMITS,
  CHAT_USAGE_HEADERS,
  type ChatAnswerExtras,
  type ChatErrorBody,
  type ChatErrorCode,
  type ChatFeedbackBody,
  type ChatMessage,
  type ChatRating,
  type ChatRequestBody,
  type ChatUsage,
} from '@/lib/chat/contract';

/**
 * 챗봇 API를 부르는 브라우저 쪽 코드 (형식은 `src/lib/chat/contract.ts`). 화면과 상태는 모른다.
 * API 폴더(`src/lib/chat`)에서는 contract.ts만 가져온다. 나머지는 서버 전용이다.
 */

/** 위젯이 구분해서 보여 주는 실패 종류. 서버가 알려 준 종류에 브라우저에서만 생기는 둘을 더한다. */
export type ChatFailure =
  | ChatErrorCode
  /** 서버에 닿지 못함 (오프라인, 서버 꺼짐) */
  | 'network'
  /** 응답은 왔지만 답변이 비어 있음 */
  | 'empty';

export class ChatApiError extends Error {
  failure: ChatFailure;

  constructor(failure: ChatFailure) {
    super(`chat request failed: ${failure}`);
    this.name = 'ChatApiError';
    this.failure = failure;
  }
}

/**
 * 대화 기록을 서버의 크기 제한(CHAT_LIMITS)에 맞춘다.
 * 최근 메시지부터 거꾸로 담다가 개수나 글자 수가 차면 멈춘다. 즉 오래된 대화부터 빠진다.
 * 제한보다 긴 답변은 앞부분만 보낸다. 마지막 메시지(이번 질문)는 항상 들어간다.
 * 답변에 붙어 왔던 후속 질문(followUps)은 그대로 실어 보낸다. 서버가 같은 질문을 다시 제안하지 않는 데 쓴다.
 */
export function buildRequestMessages(history: ChatMessage[]): ChatMessage[] {
  const picked: ChatMessage[] = [];
  let total = 0;

  for (let i = history.length - 1; i >= 0 && picked.length < CHAT_LIMITS.maxMessages; i--) {
    const { role, content, followUps } = history[i];
    const limit = role === 'user' ? CHAT_LIMITS.maxUserChars : CHAT_LIMITS.maxMessageChars;
    const clipped = content.slice(0, limit);

    if (picked.length > 0 && total + clipped.length > CHAT_LIMITS.maxTotalChars) break;
    total += clipped.length;
    picked.unshift(followUps?.length ? { role, content: clipped, followUps } : { role, content: clipped });
  }

  return picked;
}

/**
 * 대화 하나를 가리키는 임의의 값 (영문·숫자 16자). 서버의 기록에서 같은 대화의 질문들을 묶는 데만 쓴다.
 * 대화와 함께 탭의 저장소에 적어 두므로 (useChat의 "대화 보관") 새로고침해도 같은 값을 쓴다.
 * 대화를 지우거나 탭을 닫으면 다음 대화는 다른 값을 받는다.
 */
export function newConversationId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** 답변 글자와 따로 실려 온 값을 받는 함수들. 값이 있을 때만 한 번씩 부른다. */
export interface StreamChatListeners {
  /** 방문자의 오늘 사용량. 응답 헤더로 오므로 답변 글자보다 먼저 부른다. 한도에 걸려 실패한 응답에도 실려 온다 */
  usage?: (usage: ChatUsage) => void;
  /** 이 답변을 가리키는 표. 평가를 보낼 때(sendFeedback) 돌려준다. 응답 헤더로 오므로 답변 글자보다 먼저 부른다 */
  answer?: (token: string) => void;
  /** 이어서 물어볼 만한 질문. 답변 글자가 다 나온 뒤에 부른다. 요청에 followUps: true를 넣었을 때만 온다 */
  followUps?: (questions: string[]) => void;
}

/**
 * 질문을 보내고, 답변을 도착하는 조각 단위로 내놓는다.
 *
 *   for await (const piece of streamChat(endpoint, { messages, conversation }, signal)) { … }
 *
 * 답변 뒤에 붙어 오는 덧붙임(contract.ts의 ChatAnswerExtras)은 내놓지 않고 listeners로 넘긴다.
 * 실패하면 ChatApiError를 던진다. signal로 끊으면 fetch가 던지는 AbortError가 그대로 나온다.
 */
export async function* streamChat(
  endpoint: string,
  body: ChatRequestBody,
  signal: AbortSignal,
  listeners: StreamChatListeners = {}
): AsyncGenerator<string> {
  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal,
    });
  } catch (error) {
    if (signal.aborted) throw error;
    throw new ChatApiError('network');
  }

  const usage = readUsage(response);
  if (usage) listeners.usage?.(usage);

  if (!response.ok || !response.body) {
    throw new ChatApiError(await readFailure(response));
  }

  const answer = response.headers.get(CHAT_ANSWER_HEADER);
  if (answer) listeners.answer?.(answer);

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  /** 구분 글자 뒤에 온 글 (덧붙임의 JSON). 구분 글자가 아직 오지 않았으면 null */
  let extras: string | null = null;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      // stream: true — 한글 한 글자(3바이트)가 조각 경계에서 잘려 와도 다음 조각과 이어 붙여 해석한다.
      let piece = decoder.decode(value, { stream: true });
      if (extras !== null) {
        extras += piece;
        continue;
      }
      const separator = piece.indexOf(CHAT_EXTRAS_SEPARATOR);
      if (separator >= 0) {
        extras = piece.slice(separator + 1);
        piece = piece.slice(0, separator);
      }
      if (piece) yield piece;
    }
  } catch (error) {
    if (signal.aborted) throw error;
    throw new ChatApiError('network');
  } finally {
    reader.releaseLock();
  }

  const followUps = extras === null ? [] : readFollowUps(extras);
  if (followUps.length > 0) listeners.followUps?.(followUps);
}

/**
 * 답변 하나에 대한 평가를 보낸다. rating이 null이면 남겼던 평가를 지운다.
 * @param answer 그 답변을 받을 때 온 표 (StreamChatListeners의 answer)
 * @returns 서버가 받았는지. 받지 못한 이유는 구분하지 않는다 (화면은 누르기 전으로 되돌릴 뿐이다)
 */
export async function sendFeedback(endpoint: string, answer: string, rating: ChatRating | null): Promise<boolean> {
  const body: ChatFeedbackBody = { feedback: { answer, rating } };
  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    return response.ok;
  } catch {
    return false;
  }
}

/** 덧붙임에서 후속 질문을 읽는다. 형식이 틀리면 빈 목록 (답변은 이미 다 받았으므로 실패로 치지 않는다) */
function readFollowUps(raw: string): string[] {
  try {
    const list = (JSON.parse(raw) as ChatAnswerExtras | null)?.followUps;
    if (!Array.isArray(list)) return [];
    return list
      .filter((question): question is string => typeof question === 'string')
      .map((question) => question.trim())
      .filter((question) => question && question.length <= CHAT_FOLLOW_UPS.maxChars)
      .slice(0, CHAT_FOLLOW_UPS.count);
  } catch {
    return [];
  }
}

/** 응답 헤더에서 오늘 사용량을 읽는다. 헤더가 없거나(서버가 세지 못함) 숫자가 아니면 null */
function readUsage(response: Response): ChatUsage | null {
  const limit = response.headers.get(CHAT_USAGE_HEADERS.limit);
  const remaining = response.headers.get(CHAT_USAGE_HEADERS.remaining);
  if (limit == null || remaining == null) return null;

  const usage = { limit: Number(limit), remaining: Number(remaining) };
  const valid = Number.isInteger(usage.limit) && Number.isInteger(usage.remaining) && usage.limit > 0 && usage.remaining >= 0;
  return valid ? usage : null;
}

const KNOWN_CODES: readonly ChatErrorCode[] = ['invalid_request', 'rate_limited', 'not_configured', 'upstream_error'];

/** 실패 응답에서 종류를 읽는다. 우리 API의 형식이 아니면(프록시의 오류 페이지 등) HTTP 상태로 짐작한다. */
async function readFailure(response: Response): Promise<ChatFailure> {
  try {
    const code = ((await response.json()) as Partial<ChatErrorBody>)?.error?.code;
    if (code && KNOWN_CODES.includes(code)) return code;
  } catch {
    // JSON이 아님
  }
  return response.status === 429 ? 'rate_limited' : 'upstream_error';
}
