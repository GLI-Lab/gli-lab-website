import { readChatServerConfig, UPSTREAM_TIMEOUT_MS } from './config';
import { CHAT_LIMITS, type ChatErrorBody, type ChatErrorCode, type ChatMessage } from './contract';
import { streamChatCompletion, UpstreamError } from './openai';
import { checkRateLimit } from './rateLimit';

/**
 * 챗봇 API의 입구. 웹 표준 Request를 받아 Response를 돌려준다 (형식은 ./contract.ts).
 * Next.js에 묶인 코드가 없어서, Request → Response 함수를 받는 서버라면 어디에든 그대로 연결할 수 있다.
 *
 * 순서: 설정 확인 → 요청 형식 검사 → 사용 한도 → 모델 호출.
 * 형식이 틀린 요청은 한도를 세기 전에 돌려보낸다. 대화는 서버에 저장하지 않는다.
 */
export async function handleChatRequest(request: Request): Promise<Response> {
  const config = readChatServerConfig();
  if (!config) {
    return errorResponse(503, 'not_configured', 'OPENAI_API_KEY is not set on the server.');
  }

  const messages = await readMessages(request);
  if (typeof messages === 'string') {
    return errorResponse(400, 'invalid_request', messages);
  }

  const limit = await checkRateLimit(request);
  if (!limit.allowed) {
    return errorResponse(429, 'rate_limited', 'Too many requests.', {
      'Retry-After': String(limit.retryAfterSeconds),
    });
  }

  try {
    // 방문자가 창을 닫으면(request.signal) 모델 호출도 끊는다.
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(UPSTREAM_TIMEOUT_MS)]);
    const stream = await streamChatCompletion(config, messages, signal);

    return new Response(stream, {
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'no-store',
        // 중간 프록시(nginx)가 답변을 모았다가 한꺼번에 보내지 않게 한다.
        'X-Accel-Buffering': 'no',
      },
    });
  } catch (error) {
    console.error('[chatbot]', error);
    const status = error instanceof UpstreamError ? error.status : 0;
    return errorResponse(502, 'upstream_error', `The model API call failed (status ${status}).`);
  }
}

/** 요청 본문을 읽어 메시지 목록을 돌려준다. 형식이 틀리면 이유를 문자열로 돌려준다. */
async function readMessages(request: Request): Promise<ChatMessage[] | string> {
  let body: unknown;
  try {
    const raw = await request.text();
    // 글자 수 제한의 몇 배를 넘는 본문은 JSON으로 풀어 보지도 않는다.
    if (raw.length > CHAT_LIMITS.maxTotalChars * 4) return 'Request body is too large.';
    body = JSON.parse(raw);
  } catch {
    return 'Request body must be JSON.';
  }

  const list = (body as { messages?: unknown } | null)?.messages;
  if (!Array.isArray(list) || list.length === 0) return '`messages` must be a non-empty array.';
  if (list.length > CHAT_LIMITS.maxMessages) return `At most ${CHAT_LIMITS.maxMessages} messages are allowed.`;

  const messages: ChatMessage[] = [];
  let total = 0;
  for (const item of list) {
    const { role, content } = (item ?? {}) as { role?: unknown; content?: unknown };
    // 'system'은 받지 않는다. 지시문은 서버(config.ts)에서만 정한다.
    if (role !== 'user' && role !== 'assistant') return 'Each message needs role "user" or "assistant".';
    if (typeof content !== 'string' || !content.trim()) return 'Each message needs non-empty text content.';

    const limit = role === 'user' ? CHAT_LIMITS.maxUserChars : CHAT_LIMITS.maxMessageChars;
    if (content.length > limit) return `A ${role} message can be at most ${limit} characters.`;

    total += content.length;
    messages.push({ role, content });
  }

  if (total > CHAT_LIMITS.maxTotalChars) return `Messages can total at most ${CHAT_LIMITS.maxTotalChars} characters.`;
  if (messages[messages.length - 1].role !== 'user') return 'The last message must be from the user.';

  return messages;
}

function errorResponse(
  status: number,
  code: ChatErrorCode,
  message: string,
  headers: Record<string, string> = {}
): Response {
  const body: ChatErrorBody = { error: { code, message } };
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store', ...headers } });
}
