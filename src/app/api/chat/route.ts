import { handleChatRequest } from '@/lib/chat/handler';

/**
 * 챗봇 API 주소: POST /api/chat/
 * 하는 일은 모두 `src/lib/chat`에 있고, 여기는 그 함수를 이 주소에 연결하기만 한다 (형식은 `src/lib/chat/contract.ts`).
 */

/** 답변 스트림이 열려 있을 수 있는 최대 시간(초). `src/lib/chat/config.ts`의 UPSTREAM_TIMEOUT_MS보다 길어야 한다. */
export const maxDuration = 60;

export function POST(request: Request) {
  return handleChatRequest(request);
}
