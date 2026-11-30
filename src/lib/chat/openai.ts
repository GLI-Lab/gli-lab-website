import { buildSystemPrompt, MAX_OUTPUT_TOKENS, type ChatServerConfig } from './config';
import type { ChatMessage } from './contract';

/**
 * 모델 API 호출. OpenAI의 Chat Completions 형식(`POST <baseUrl>/chat/completions`, stream: true)을 쓴다.
 * SDK 없이 fetch로 부른다. 이 형식은 vLLM·Ollama 같은 다른 서버도 따르므로, 주소만 바꿔 갈아 끼울 수 있다.
 *
 * 다른 모델 회사로 바꾸려면 이 파일만 바꾸면 된다. 지켜야 할 것은 streamChatCompletion의 모양 하나다:
 * 메시지를 받아 "답변 글자(UTF-8)가 순서대로 나오는 스트림"을 돌려주고, 시작하지 못하면 UpstreamError를 던진다.
 */

/** 모델 API가 답변을 시작하지 못했다 (키가 틀림, 모델 이름이 틀림, 요금 한도 초과 등). */
export class UpstreamError extends Error {
  /** 모델 API가 돌려준 HTTP 상태. 연결 자체가 안 됐으면 0. */
  status: number;

  constructor(status: number, detail: string) {
    super(`chat upstream failed (${status}): ${detail}`);
    this.name = 'UpstreamError';
    this.status = status;
  }
}

/**
 * 답변을 스트림으로 받는다. 응답의 첫머리(HTTP 상태)를 확인한 뒤에 돌려주므로,
 * 키나 모델 이름이 틀린 경우는 스트림이 아니라 UpstreamError로 드러난다.
 *
 * @param signal 방문자가 창을 닫거나 시간이 넘으면 끊는다. 끊으면 모델 쪽 생성도 멈춰 요금이 더 나가지 않는다.
 * @param labInformation 지시문에 붙일 확인된 연구실 정보. 없으면 null (config.ts의 buildSystemPrompt)
 */
export async function streamChatCompletion(
  config: ChatServerConfig,
  messages: ChatMessage[],
  signal: AbortSignal,
  labInformation: string | null
): Promise<ReadableStream<Uint8Array>> {
  const body: Record<string, unknown> = {
    model: config.model,
    messages: [{ role: 'system', content: buildSystemPrompt(labInformation) }, ...messages],
    stream: true,
    max_completion_tokens: MAX_OUTPUT_TOKENS,
  };
  if (config.reasoningEffort) body.reasoning_effort = config.reasoningEffort;

  let response: Response;
  try {
    response = await fetch(`${config.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.apiKey}`,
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

  return extractText(response.body);
}

/**
 * Chat Completions의 스트림(SSE)에서 답변 글자만 뽑아 낸다.
 *
 * 받는 형식: 한 줄에 하나씩 `data: {"choices":[{"delta":{"content":"안녕"}}]}`, 마지막 줄은 `data: [DONE]`.
 * 네트워크 조각이 줄 중간에서 끊겨 올 수 있으므로, 줄바꿈이 올 때까지 남은 부분을 buffer에 모아 둔다.
 */
function extractText(source: ReadableStream<Uint8Array>): ReadableStream<Uint8Array> {
  const reader = source.getReader();
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  let buffer = '';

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
              break;
            }
            text += readDelta(data);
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

/** 조각 하나에서 답변 글자를 꺼낸다. 글자가 없는 조각(역할 표시, 사용량 등)이면 빈 문자열. */
function readDelta(data: string): string {
  try {
    const content = JSON.parse(data)?.choices?.[0]?.delta?.content;
    return typeof content === 'string' ? content : '';
  } catch {
    return '';
  }
}

function isAbort(error: unknown): boolean {
  return error instanceof Error && (error.name === 'AbortError' || error.name === 'TimeoutError');
}
