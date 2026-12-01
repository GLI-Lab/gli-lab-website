import { after } from 'next/server';

import { getChatContext } from '@/data/loaders';
import { handleChatRequest } from '@/lib/chat/handler';

/**
 * 챗봇 API 주소: POST /api/chat/
 * 하는 일은 모두 `src/lib/chat`에 있고, 여기는 그 함수를 이 주소에 연결한다 (형식은 `src/lib/chat/contract.ts`).
 * 사이트에만 있는 두 가지를 여기서 넘긴다: 응답 뒤에도 서버를 살려 두는 방법(after)과, 지시문의 재료(규칙과 연구실 정보).
 */

/** 답변 스트림이 열려 있을 수 있는 최대 시간(초). `src/lib/chat/config.ts`의 UPSTREAM_TIMEOUT_MS보다 길어야 한다. */
export const maxDuration = 60;

export async function POST(request: Request) {
  return handleChatRequest(request, {
    // 대화 기록은 답변을 다 보낸 뒤에 쓴다. 그때까지 함수가 멈추지 않게 붙잡아 둔다.
    waitUntil: (work) => after(() => work),
    // 지시문의 재료: 규칙과 연구실 정보 (src/data의 chat.yaml과 최신 프로필 yaml에서 만든다).
    // 읽지 못한 것은 null로 오고, 하나라도 null이면 챗봇 API는 대비용 지시문으로 답한다.
    prompt: await getChatContext(),
  });
}
