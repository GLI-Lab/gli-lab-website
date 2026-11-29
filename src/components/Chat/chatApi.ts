import { CHAT_LIMITS, type ChatErrorBody, type ChatErrorCode, type ChatMessage } from '@/lib/chat/contract';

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
 */
export function buildRequestMessages(history: ChatMessage[]): ChatMessage[] {
  const picked: ChatMessage[] = [];
  let total = 0;

  for (let i = history.length - 1; i >= 0 && picked.length < CHAT_LIMITS.maxMessages; i--) {
    const { role, content } = history[i];
    const limit = role === 'user' ? CHAT_LIMITS.maxUserChars : CHAT_LIMITS.maxMessageChars;
    const clipped = content.slice(0, limit);

    if (picked.length > 0 && total + clipped.length > CHAT_LIMITS.maxTotalChars) break;
    total += clipped.length;
    picked.unshift({ role, content: clipped });
  }

  return picked;
}

/**
 * 질문을 보내고, 답변을 도착하는 조각 단위로 내놓는다.
 *
 *   for await (const piece of streamChat(endpoint, messages, signal)) { … }
 *
 * 실패하면 ChatApiError를 던진다. signal로 끊으면 fetch가 던지는 AbortError가 그대로 나온다.
 */
export async function* streamChat(
  endpoint: string,
  messages: ChatMessage[],
  signal: AbortSignal
): AsyncGenerator<string> {
  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages }),
      signal,
    });
  } catch (error) {
    if (signal.aborted) throw error;
    throw new ChatApiError('network');
  }

  if (!response.ok || !response.body) {
    throw new ChatApiError(await readFailure(response));
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      // stream: true — 한글 한 글자(3바이트)가 조각 경계에서 잘려 와도 다음 조각과 이어 붙여 해석한다.
      const piece = decoder.decode(value, { stream: true });
      if (piece) yield piece;
    }
  } catch (error) {
    if (signal.aborted) throw error;
    throw new ChatApiError('network');
  } finally {
    reader.releaseLock();
  }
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
