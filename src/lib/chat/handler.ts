import { readChatServerConfig, UPSTREAM_TIMEOUT_MS, type ChatPromptParts } from './config';
import {
  CHAT_ANSWER_HEADER,
  CHAT_LIMITS,
  CHAT_QUESTION_SOURCES,
  CHAT_USAGE_HEADERS,
  type ChatErrorBody,
  type ChatErrorCode,
  type ChatMessage,
  type ChatQuestionSource,
} from './contract';
import { issueAnswerToken, saveFeedback } from './feedback';
import { answerOnly, readFollowUps, splitFollowUps, withFollowUps } from './followUps';
import { givenLinks } from './givenLinks';
import { newLogId, readPlace, recordAnswer, writeChatLog, type ChatLogEntry } from './log';
import { streamChatCompletion, UpstreamError } from './openai';
import { checkRateLimit } from './rateLimit';
import { visitorId } from './store';

export interface ChatHandlerOptions {
  /**
   * 응답을 보낸 뒤에 끝나는 일(대화 기록 쓰기)을 넘겨받아, 그 일이 끝날 때까지 서버가 살아 있게 한다.
   * 서버리스(Vercel 등)에서는 응답이 끝나면 함수가 멈출 수 있어서 필요하다. Next.js에서는 `after`를 연결한다
   * (`src/app/api/chat/route.ts`). 계속 떠 있는 서버라면 넘기지 않아도 기록이 남는다.
   */
  waitUntil?: (work: Promise<unknown>) => void;
  /**
   * 지시문의 재료: 챗봇이 따르는 규칙(instructions)과 "확인된 사실"로 알려 줄 연구실 정보(labInformation).
   * 이 폴더는 사이트의 자료를 직접 읽지 않으므로, 부르는 쪽이 만들어 넘긴다 (config.ts의 buildSystemPrompt).
   * 둘 중 하나라도 넘기지 않으면 대비용 지시문으로 답한다 (연구실 자료가 연결되지 않은 것으로 답한다).
   */
  prompt?: ChatPromptParts;
}

/**
 * 챗봇 API의 입구. 웹 표준 Request를 받아 Response를 돌려준다 (형식은 ./contract.ts).
 * Next.js에 묶인 코드가 없어서, Request → Response 함수를 받는 서버라면 어디에든 그대로 연결할 수 있다.
 *
 * 요청은 두 가지다 (본문의 모양으로 구분한다): 질문, 그리고 받은 답변에 대한 평가.
 *
 * 질문의 순서: 설정 확인 → 요청 형식 검사 → 사용 한도 → 모델 호출 → 기록.
 * 형식이 틀린 요청은 한도를 세기 전에 돌려보낸다.
 * 한도를 통과한 질문은 답변과 함께 기록으로 남긴다 (./log.ts). 기록은 답변을 다 보낸 뒤에 쓰므로 응답을 늦추지 않는다.
 * 답변 응답에는 그 답변을 가리키는 표를 실어 보낸다. 방문자가 평가를 누르면 위젯이 그 표를 돌려준다 (./feedback.ts).
 * 모델은 답변 끝에 이어서 물을 만한 질문도 적는다. 그 부분은 방문자에게 가기 전에 떼어 내고, 요청이 청했으면 답변 뒤에
 * 정해진 형식으로 덧붙인다 (./followUps.ts). 앞에서 나눈 대화와 겹치는 제안은 버린다.
 * 지난 답변에서 이미 준 페이지 링크는 지시문에 적어, 모델이 같은 링크를 답변마다 되풀이하지 않게 한다 (./givenLinks.ts).
 *
 * 평가는 모델을 부르지 않는다. 그래서 API 키가 없어도 받고, 사용 한도에도 넣지 않는다.
 */
export async function handleChatRequest(request: Request, options: ChatHandlerOptions = {}): Promise<Response> {
  const at = Date.now();
  const keepAlive = (work: Promise<unknown>) => {
    try {
      options.waitUntil?.(work);
    } catch (error) {
      console.warn('[chatbot] waitUntil failed; the chat log may be lost:', error);
    }
  };

  const json = await readJson(request);
  const feedbackRequest = readFeedback(json);
  if (feedbackRequest) return feedbackResponse(feedbackRequest.feedback, at);

  const config = readChatServerConfig();
  if (!config) {
    return errorResponse(503, 'not_configured', 'OPENAI_API_KEY is not set on the server.');
  }

  const body = 'problem' in json ? json.problem : readQuestion(json.value);
  if (typeof body === 'string') {
    return errorResponse(400, 'invalid_request', body);
  }
  const { messages, conversation, followUps, source } = body;

  const visitor = await visitorId(request);
  const limit = await checkRateLimit(visitor, at);
  // 한도를 센 뒤의 응답에는 모두 방문자의 오늘 사용량을 싣는다. 위젯이 대화창에 보여 준다.
  const usageHeaders: Record<string, string> = limit.usage
    ? {
        [CHAT_USAGE_HEADERS.limit]: String(limit.usage.limit),
        [CHAT_USAGE_HEADERS.remaining]: String(limit.usage.remaining),
      }
    : {};
  if (!limit.allowed) {
    // 거절한 요청은 기록에 남기지 않는다 (log.ts의 "무엇을 남기나").
    return errorResponse(429, 'rate_limited', 'Too many requests.', {
      'Retry-After': String(limit.retryAfterSeconds),
      ...usageHeaders,
    });
  }

  /** 모델에 보낼 메시지. 지난 답변에는 그때 제안했던 후속 질문이 모델이 쓴 모양대로 다시 붙는다. */
  const modelMessages = messages.map(withFollowUps);
  /** 이번 제안에서 뺄 글: 방문자가 이미 보낸 질문(이번 질문 포함)과 이미 제안했던 질문 */
  const alreadyRaised = messages.flatMap((message) => (message.role === 'user' ? [message.content] : message.followUps ?? []));
  /** 지난 답변에서 이미 준 페이지 주소. 지시문 끝에 적어 준다. 주소로 치는 것은 지시문의 재료에 적힌 경로뿐이다 */
  const alreadyLinked = givenLinks(messages, [options.prompt?.instructions, options.prompt?.labInformation]);

  /** 이 질문의 기록 id. 답변 응답에 실어 보내는 표(평가용)도 이 값으로 만든다. */
  const id = newLogId(at, visitor, conversation);

  /** 이 질문의 기록을 남긴다. 어떻게 끝났는지에 따라 달라지는 부분만 받는다. */
  const log = (result: Pick<ChatLogEntry, 'status' | 'answer' | 'firstMs' | 'upstream'>) =>
    writeChatLog({
      id,
      at,
      visitor,
      conversation,
      page: refererPath(request),
      place: readPlace(request),
      ...(source ? { source } : {}),
      model: config.model,
      question: messages[messages.length - 1].content,
      inputChars: modelMessages.reduce((sum, message) => sum + message.content.length, 0),
      ms: Date.now() - at,
      ...result,
    });

  const timeout = AbortSignal.timeout(UPSTREAM_TIMEOUT_MS);
  /** 답변이 끝까지 가지 못했다면 그 이유. 방문자가 끊은 것을 먼저 본다. */
  const interruption = () => (request.signal.aborted ? 'stopped' : timeout.aborted ? 'timeout' : null);

  try {
    // 방문자가 창을 닫으면(request.signal) 모델 호출도 끊는다.
    const signal = AbortSignal.any([request.signal, timeout]);
    const upstream = await streamChatCompletion(config, modelMessages, signal, options.prompt ?? {}, alreadyLinked);
    // 모델이 답변 끝에 적은 후속 질문 묶음을 떼어 낸다. 청한 요청에는 답변 뒤에 질문 목록이 덧붙는다.
    const visible = splitFollowUps(upstream, { send: followUps, avoid: alreadyRaised });
    const answer = recordAnswer(visible, signal, ({ text, firstAt }) => {
      // 기록에는 답변만 남긴다. 덧붙인 질문 목록은 뺀다.
      const answerText = answerOnly(text);
      return log({
        status: interruption() ?? (answerText.trim() ? 'ok' : 'empty'),
        answer: answerText,
        firstMs: firstAt == null ? null : firstAt - at,
      });
    });
    keepAlive(answer.done);

    // 기록을 남길 수 없는 서버에서는 표가 없다 (null). 그때는 위젯에 평가 버튼이 뜨지 않는다.
    const answerToken = await issueAnswerToken(id);
    return new Response(answer.stream, {
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'no-store',
        // 중간 프록시(nginx)가 답변을 모았다가 한꺼번에 보내지 않게 한다.
        'X-Accel-Buffering': 'no',
        ...usageHeaders,
        ...(answerToken ? { [CHAT_ANSWER_HEADER]: answerToken } : {}),
      },
    });
  } catch (error) {
    console.error('[chatbot]', error);
    const status = error instanceof UpstreamError ? error.status : 0;
    const interrupted = interruption();
    keepAlive(
      log(
        interrupted
          ? { status: interrupted, answer: '', firstMs: null }
          : { status: 'upstream_error', upstream: status, answer: '', firstMs: null }
      )
    );
    return errorResponse(502, 'upstream_error', `The model API call failed (status ${status}).`, usageHeaders);
  }
}

/** 기록에서 대화를 묶는 값의 형식. 위젯이 만든 값만 통과한다. */
const CONVERSATION_ID = /^[a-z0-9]{8,32}$/i;

/** 요청 본문을 JSON으로 읽는다. 읽지 못하면 이유(problem)를 돌려준다. */
async function readJson(request: Request): Promise<{ value: unknown } | { problem: string }> {
  try {
    const raw = await request.text();
    // 글자 수 제한의 몇 배를 넘는 본문은 JSON으로 풀어 보지도 않는다.
    if (raw.length > CHAT_LIMITS.maxTotalChars * 4) return { problem: 'Request body is too large.' };
    return { value: JSON.parse(raw) };
  } catch {
    return { problem: 'Request body must be JSON.' };
  }
}

/**
 * 평가 요청이면 본문의 `feedback` 칸을 꺼낸다 (contract.ts의 ChatFeedbackBody). 질문 요청이면 undefined.
 * 칸이 있기만 하면 평가로 본다. 칸 안의 형식은 saveFeedback이 확인한다.
 */
function readFeedback(json: { value: unknown } | { problem: string }): { feedback: unknown } | undefined {
  if (!('value' in json)) return undefined;
  const body = json.value;
  if (!body || typeof body !== 'object' || !('feedback' in body)) return undefined;
  return { feedback: body.feedback };
}

/** 평가 요청에 답한다. 남겼으면(또는 지웠으면) 204. */
async function feedbackResponse(feedback: unknown, at: number): Promise<Response> {
  const result = await saveFeedback(feedback, at);
  if (result === 'invalid') return errorResponse(400, 'invalid_request', 'The feedback is malformed or no longer accepted.');
  if (result === 'unavailable') return errorResponse(503, 'not_configured', 'The feedback could not be stored.');
  return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
}

/** 질문 요청의 본문(contract.ts의 ChatRequestBody)을 읽는다. 형식이 틀리면 이유를 문자열로 돌려준다. */
function readQuestion(
  body: unknown
): { messages: ChatMessage[]; conversation: string; followUps: boolean; source: ChatQuestionSource | undefined } | string {
  const { messages: list, conversation: given, followUps: wanted, source: sent } = (body ?? {}) as Record<string, unknown>;
  if (!Array.isArray(list) || list.length === 0) return '`messages` must be a non-empty array.';
  if (list.length > CHAT_LIMITS.maxMessages) return `At most ${CHAT_LIMITS.maxMessages} messages are allowed.`;

  const messages: ChatMessage[] = [];
  let total = 0;
  for (const item of list) {
    const { role, content, followUps: suggested } = (item ?? {}) as Record<string, unknown>;
    // 'system'은 받지 않는다. 지시문은 서버(config.ts)에서만 정한다.
    if (role !== 'user' && role !== 'assistant') return 'Each message needs role "user" or "assistant".';
    if (typeof content !== 'string' || !content.trim()) return 'Each message needs non-empty text content.';

    const limit = role === 'user' ? CHAT_LIMITS.maxUserChars : CHAT_LIMITS.maxMessageChars;
    if (content.length > limit) return `A ${role} message can be at most ${limit} characters.`;

    total += content.length;
    // 지난 답변에 붙어 왔던 제안. 형식이 틀렸다고 요청을 돌려보내지는 않는다 (맞는 것만 쓴다).
    const followUps = role === 'assistant' ? readFollowUps(suggested) : [];
    messages.push(followUps.length > 0 ? { role, content, followUps } : { role, content });
  }

  if (total > CHAT_LIMITS.maxTotalChars) return `Messages can total at most ${CHAT_LIMITS.maxTotalChars} characters.`;
  if (messages[messages.length - 1].role !== 'user') return 'The last message must be from the user.';

  // 대화 id는 기록을 묶는 데만 쓰므로, 형식이 틀렸다고 요청을 돌려보내지는 않는다.
  const conversation = typeof given === 'string' && CONVERSATION_ID.test(given) ? given : '';
  // 질문을 어떻게 보냈는지도 기록에만 쓴다. 아는 값이 아니면 없는 것으로 본다.
  const source = CHAT_QUESTION_SOURCES.find((known) => known === sent);
  return { messages, conversation, followUps: wanted === true, source };
}

/** 질문할 때 보고 있던 페이지의 경로. 브라우저가 보내는 Referer 헤더에서 경로만 꺼낸다 (?뒤는 버린다). */
function refererPath(request: Request): string {
  try {
    return new URL(request.headers.get('referer') ?? '').pathname.slice(0, 200);
  } catch {
    return '';
  }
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
