import { after } from 'next/server';

import { getChatContext } from '@/data/loaders';
import { isAdminAuthorization, isAdminConfigured } from '@/lib/adminAuth';
import { readAllChatLogs, readChatLogConversation, readChatLogDay } from '@/lib/chatAdmin';
import { isChatDataset, isChatReviewScope } from '@/lib/chatAdminShared';
import { resolveChatReviewTarget, startChatReview } from '@/lib/chatReview';

/**
 * 대화 검토를 시작하는 주소: POST /admin/chatbot/review/
 * 관리자 챗봇 화면의 "검토" 창이 부른다. 하는 일은 `src/lib/chatReview.ts`에 있다.
 *
 * 받는 것 (JSON, `src/lib/chatAdminShared.ts`의 ChatReviewRequest):
 *   { dataset: 'production' | 'development', scope: …, model?: 'gpt-6.2-sol', reasoningEffort?: 'low' | null }
 *   scope는 검토할 범위다 (ChatReviewScope). 셋 가운데 하나:
 *     { type: 'conversation', day: '2026-12-05', entry: '<그 대화에 속한 질문의 기록 id>' }   대화 하나
 *     { type: 'day', day: '2026-12-05' }                                                     한 날짜의 대화
 *     { type: 'all' }                                                                        남아 있는 대화 전부
 *   model과 reasoningEffort는 검토 창에서 고른 값이고, 빼면 서버의 기본값을 쓴다.
 * 주는 것
 *   - 시작했으면 200과 글자 스트림 (text/plain). 맨 앞에 머리(검토하는 질문과 답의 목록)가 오고, 검토 글이 나오는 대로 온 뒤,
 *     맨 끝에 결과가 붙는다 (`src/lib/chatAdminShared.ts`의 CHAT_REVIEW_TRAILER_MARK, ChatReviewHead, ChatReviewTrailer).
 *   - 시작하지 못했으면 그에 맞는 상태와 JSON { message } (관리자에게 보일 말).
 *
 * 서버 액션이 아니라 주소로 만든 까닭: 검토는 1분 가까이 걸려서, 글이 나오는 대로 화면에 보여야 한다.
 * 서버 액션은 다 끝난 뒤에야 값을 돌려준다.
 *
 * 확인하는 것. 모델을 부르면 요금이 들기 때문에, 서버 액션이 프레임워크에서 받는 보호를 여기서 직접 한다.
 *   - 권한: `src/proxy.ts`가 /admin/ 아래를 모두 막지만, 여기서 한 번 더 확인한다. 통과하지 못하면 없는 주소처럼 404.
 *   - 같은 사이트에서 온 요청인지: 관리자 로그인(HTTP Basic)은 브라우저가 알아서 붙여 보내는 것이라, 다른 사이트의 페이지가
 *     관리자의 브라우저를 시켜 이 주소를 부르게 할 수 있다. 그래서 JSON 본문만 받고(다른 사이트는 이 형식으로 보낼 수 없다),
 *     Origin 헤더가 이 사이트인지도 본다.
 *   - 입력값: 데이터 종류와 범위의 형식. 검토할 기록은 받지 않고 서버가 저장소에서 직접 읽는다 (대화 하나도 기록 id만 받아
 *     그 대화의 기록을 서버가 찾는다).
 *     모델과 추론 강도는 서버가 정한 목록에 있는 값만 받는다 (아무 모델이나 부르게 할 수 없다). 기록을 읽기 전에 확인한다.
 */

/**
 * 검토 스트림이 열려 있을 수 있는 최대 시간(초). `src/lib/chatReview.ts`의 REVIEW_TIMEOUT_MS보다 길어야 한다.
 * 검토가 시간 제한에 자주 끊기면 이 값과 REVIEW_TIMEOUT_MS를 함께 올린다. 올릴 수 있는 한도는 호스팅의 요금제에 달려 있고,
 * 한도를 넘는 값을 적으면 배포가 실패한다 (챗봇 API 주소도 60이다).
 */
export const maxDuration = 60;

const fail = (status: number, message: string) =>
  Response.json({ message }, { status, headers: { 'Cache-Control': 'no-store' } });

/** 이 사이트의 페이지가 보낸 요청인지. 브라우저는 POST 요청에 Origin을 붙인다. 없으면 브라우저가 아닌 요청이다 */
function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get('origin');
  if (!origin) return true;
  const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host');
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export async function POST(request: Request) {
  if (!isAdminConfigured() || !isAdminAuthorization(request.headers.get('authorization'))) {
    return new Response('Not found', { status: 404 });
  }
  if (!isSameOrigin(request)) return fail(403, '이 사이트에서 보낸 요청이 아닙니다.');
  if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) {
    return fail(415, '잘못된 요청입니다.');
  }

  const body = (await request.json().catch(() => null)) as {
    dataset?: unknown;
    scope?: unknown;
    model?: unknown;
    reasoningEffort?: unknown;
  } | null;
  const dataset = body?.dataset;
  const scope = body?.scope;
  if (!isChatDataset(dataset) || !isChatReviewScope(scope)) return fail(400, '잘못된 요청입니다.');

  const resolved = resolveChatReviewTarget(body?.model, body?.reasoningEffort);
  if (!resolved.ok) return fail(resolved.status, resolved.message);

  const [logs, prompt] = await Promise.all([
    scope.type === 'conversation'
      ? readChatLogConversation(dataset, scope.day, scope.entry)
      : scope.type === 'day'
        ? readChatLogDay(dataset, scope.day)
        : readAllChatLogs(dataset),
    // 챗봇이 받는 것과 같은 지시문의 재료 (규칙과 연구실 정보)
    getChatContext(),
  ]);
  if (!logs.ok) return fail(503, logs.message);

  const review = await startChatReview({
    dataset,
    scope,
    target: resolved.target,
    entries: logs.entries,
    ratings: logs.ratings,
    prompt,
    signal: request.signal,
  });
  if (!review.ok) return fail(review.status, review.message);

  // 검토는 스트림이 끝날 때 저장한다. 그때까지 함수가 멈추지 않게 붙잡아 둔다.
  after(() => review.done);

  return new Response(review.stream, {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'no-store',
      // 중간의 프록시가 응답을 모았다가 한꺼번에 보내지 않게 한다
      'X-Accel-Buffering': 'no',
    },
  });
}
