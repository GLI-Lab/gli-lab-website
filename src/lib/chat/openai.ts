import { buildSystemPrompt, MAX_OUTPUT_TOKENS, type ChatPromptParts, type ChatServerConfig } from './config';
import type { ChatMessage } from './contract';

/**
 * 모델 API 호출. OpenAI의 Chat Completions 형식(`POST <baseUrl>/chat/completions`, stream: true)을 쓴다.
 * SDK 없이 fetch로 부른다. 이 형식은 vLLM·Ollama 같은 다른 서버도 따르므로, 주소만 바꿔 갈아 끼울 수 있다.
 *
 * 다른 모델 회사로 바꾸려면 이 파일만 바꾸면 된다. 지켜야 할 것은 streamCompletion의 모양 하나다:
 * 메시지를 받아 "답변 글자(UTF-8)가 순서대로 나오는 스트림"을 돌려주고, 시작하지 못하면 UpstreamError를 던진다.
 *
 * 부르는 곳은 둘이다.
 *   - 챗봇의 답변: streamChatCompletion (지시문을 만들어 붙이고 streamCompletion을 부른다)
 *   - 관리자 화면의 대화 검토: streamCompletion을 직접 부른다 (`src/lib/chatReview.ts`). 지시문과 모델이 챗봇과 다르다.
 */

/** 모델 API가 답변을 시작하지 못했다 (키가 틀림, 모델 이름이 틀림, 요금 한도 초과 등). */
export class UpstreamError extends Error {
  /** 모델 API가 돌려준 HTTP 상태. 연결 자체가 안 됐으면 0. */
  status: number;
  /** 모델 API가 돌려준 본문의 앞부분 (실패 이유가 적혀 있다). 방문자에게는 보내지 않는다 */
  detail: string;

  constructor(status: number, detail: string) {
    super(`chat upstream failed (${status}): ${detail}`);
    this.name = 'UpstreamError';
    this.status = status;
    this.detail = detail;
  }
}

/** 모델에 보내는 메시지 하나. 지시문(system)도 메시지다 */
export interface CompletionMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface CompletionRequest {
  model: string;
  /** 지시문까지 넣은 메시지 전부 */
  messages: CompletionMessage[];
  /** 답변의 최대 길이(토큰). 추론 토큰도 여기에 포함된다 */
  maxOutputTokens: number;
  /** 적으면 요청에 reasoning_effort로 넣는다. 없으면 보내지 않아 모델 기본값을 따른다 */
  reasoningEffort?: string | null;
  /**
   * 모델이 답변을 끝냈다고 알려 오면 그 이유와 함께 한 번 부른다: "stop"(다 씀), "length"(최대 길이에 닿아 잘림) 등.
   * 이유 없이 끝 표시([DONE])만 보내는 서버면 "stop"으로 부른다.
   * 도중에 끊긴 경우(signal, 연결 끊김)에는 부르지 않는다. 그래서 불리지 않고 스트림이 끝났으면 끊긴 것이다.
   */
  onFinish?: (reason: string) => void;
}

/**
 * 챗봇의 답변을 스트림으로 받는다. 지시문(config.ts의 buildSystemPrompt)을 맨 앞에 붙여 streamCompletion을 부른다.
 *
 * @param signal 방문자가 창을 닫거나 시간이 넘으면 끊는다. 끊으면 모델 쪽 생성도 멈춰 요금이 더 나가지 않는다.
 * @param prompt 지시문의 재료: 규칙과 확인된 연구실 정보
 * @param givenLinks 이 대화의 지난 답변에서 이미 준 페이지 주소. 지시문 끝에 적어, 같은 링크를 다시 적지 않게 한다 (givenLinks.ts)
 */
export function streamChatCompletion(
  config: ChatServerConfig,
  messages: ChatMessage[],
  signal: AbortSignal,
  prompt: ChatPromptParts,
  givenLinks: readonly string[] = []
): Promise<ReadableStream<Uint8Array>> {
  return streamCompletion(
    config,
    {
      model: config.model,
      messages: [{ role: 'system', content: buildSystemPrompt(prompt, Date.now(), givenLinks) }, ...messages],
      maxOutputTokens: MAX_OUTPUT_TOKENS,
      reasoningEffort: config.reasoningEffort,
    },
    signal
  );
}

/**
 * 모델을 불러 답변을 스트림으로 받는다. 응답의 첫머리(HTTP 상태)를 확인한 뒤에 돌려주므로,
 * 키나 모델 이름이 틀린 경우는 스트림이 아니라 UpstreamError로 드러난다.
 *
 * @param server 모델 API의 주소와 키
 * @param signal 끊으면 모델 쪽 생성도 멈춘다
 */
export async function streamCompletion(
  server: Pick<ChatServerConfig, 'apiKey' | 'baseUrl'>,
  request: CompletionRequest,
  signal: AbortSignal
): Promise<ReadableStream<Uint8Array>> {
  const body: Record<string, unknown> = {
    model: request.model,
    messages: request.messages,
    stream: true,
    max_completion_tokens: request.maxOutputTokens,
  };
  if (request.reasoningEffort) body.reasoning_effort = request.reasoningEffort;

  let response: Response;
  try {
    response = await fetch(`${server.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${server.apiKey}`,
      },
      body: JSON.stringify(body),
      signal,
    });
  } catch (error) {
    throw new UpstreamError(0, error instanceof Error ? error.message : String(error));
  }

  if (!response.ok || !response.body) {
    // 본문에는 실패 이유가 있다 (예: 모델 이름이 틀림). 서버 로그에만 남기고 방문자에게는 보내지 않는다.
    const detail = await response.text().catch(() => '');
    throw new UpstreamError(response.status, detail.slice(0, 500));
  }

  return extractText(response.body, request.onFinish);
}

/**
 * Chat Completions의 스트림(SSE)에서 답변 글자만 뽑아 낸다.
 *
 * 받는 형식: 한 줄에 하나씩 `data: {"choices":[{"delta":{"content":"안녕"}}]}`, 마지막 줄은 `data: [DONE]`.
 * 답변의 마지막 조각에는 끝낸 이유가 온다 (`"finish_reason":"stop"`). 그것은 onFinish로 알린다 (CompletionRequest의 설명 참고).
 * 네트워크 조각이 줄 중간에서 끊겨 올 수 있으므로, 줄바꿈이 올 때까지 남은 부분을 buffer에 모아 둔다.
 */
function extractText(source: ReadableStream<Uint8Array>, onFinish?: (reason: string) => void): ReadableStream<Uint8Array> {
  const reader = source.getReader();
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  let buffer = '';
  let finishReported = false;
  const reportFinish = (reason: string) => {
    if (finishReported) return;
    finishReported = true;
    onFinish?.(reason);
  };

  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        // 내보낼 글자가 생기거나 스트림이 끝날 때까지 읽는다.
        for (;;) {
          const { value, done } = await reader.read();
          if (done) {
            controller.close();
            return;
          }

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() ?? '';

          let text = '';
          let finished = false;
          for (const line of lines) {
            const data = readDataLine(line);
            if (data === null) continue;
            if (data === '[DONE]') {
              finished = true;
              reportFinish('stop');
              break;
            }
            const chunk = readChunk(data);
            text += chunk.text;
            if (chunk.finish) reportFinish(chunk.finish);
          }

          if (text) controller.enqueue(encoder.encode(text));
          if (finished) {
            controller.close();
            await reader.cancel().catch(() => {});
            return;
          }
          if (text) return;
        }
      } catch (error) {
        // 도중에 끊긴 경우 (방문자가 나감, 시간 초과, 모델 쪽 연결 끊김). 여기까지 보낸 답변으로 끝낸다.
        if (!isAbort(error)) console.error('[chatbot] stream interrupted:', error);
        try {
          controller.close();
        } catch {
          // 이미 닫힌 스트림
        }
      }
    },
    cancel(reason) {
      return reader.cancel(reason).catch(() => {});
    },
  });
}

/** `data: …` 줄이면 뒤의 내용을, 아니면 null을 돌려준다 (빈 줄, `event:` 줄, 주석 줄은 건너뛴다). */
function readDataLine(line: string): string | null {
  const trimmed = line.trim();
  if (!trimmed.startsWith('data:')) return null;
  return trimmed.slice('data:'.length).trim();
}

/**
 * 조각 하나에서 답변 글자와, (있으면) 답변을 끝낸 이유를 꺼낸다.
 * 글자가 없는 조각(역할 표시, 사용량 등)이면 text는 빈 문자열이다.
 */
function readChunk(data: string): { text: string; finish: string | null } {
  try {
    const choice = JSON.parse(data)?.choices?.[0];
    const content = choice?.delta?.content;
    const finish = choice?.finish_reason;
    return { text: typeof content === 'string' ? content : '', finish: typeof finish === 'string' ? finish : null };
  } catch {
    return { text: '', finish: null };
  }
}

function isAbort(error: unknown): boolean {
  return error instanceof Error && (error.name === 'AbortError' || error.name === 'TimeoutError');
}
