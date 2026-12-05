'use server';

import { refresh } from 'next/cache';
import { headers } from 'next/headers';

import { isAdminAuthorization } from '@/lib/adminAuth';
import { deleteAllChatLogs, deleteChatLogDay, deleteChatLogEntries, readAllChatLogs } from '@/lib/chatAdmin';
import {
  DELETE_ALL_CONFIRM_TEXT,
  DELETE_ENTRIES_MAX,
  isChatDataset,
  isChatReviewId,
  isChatReviewScope,
  isLogDay,
  isLogEntryId,
  type ChatAdminResult,
  type ChatDataset,
  type ChatExportResult,
  type ChatReviewReadResult,
  type ChatReviewScope,
} from '@/lib/chatAdminShared';
import { buildChatExport, exportNotice } from '@/lib/chatExport';
import { deleteChatReview, readChatReviews } from '@/lib/chatReview';
import { matchesConfirmText } from '@/lib/viewAdminShared';

/**
 * 관리자 챗봇 화면(/admin/chatbot)의 기록 삭제와 내보내기, 저장해 둔 검토 읽기와 삭제.
 * (검토를 새로 시작하는 일은 여기가 아니라 `review/route.ts`에 있다. 글이 나오는 대로 화면에 보내야 해서다.)
 *
 * 서버 액션은 화면을 거치지 않고 요청만 보내도 실행되므로, 액션마다 다음을 직접 확인한다.
 *   - 권한: 요청에 관리자 아이디·비밀번호가 실려 있는지 (없으면 예외를 던져 크게 실패시킨다)
 *   - 입력값: 데이터 종류, 날짜와 기록 id의 형식, 확인 문구 (브라우저에서 확인했더라도 서버에서 다시 본다)
 * 모든 액션의 첫 인자 dataset은 화면에서 고른 데이터(운영 또는 개발용)다. 그쪽 기록만 지워지고, 그쪽 기록만 내보낸다.
 * 기록 삭제가 성공하면 refresh()로 이 화면을 다시 그려, 같은 응답에 지운 뒤의 목록이 실려 오게 한다.
 * 내보내기와 검토 읽기는 읽기만 하므로 화면을 다시 그리지 않는다. 검토 삭제도 다시 그리지 않는다:
 * 검토는 화면이 아니라 검토 창이 따로 읽어 보여 주는 것이라, 창이 자기 목록에서 빼면 된다.
 */

async function assertAdmin(): Promise<void> {
  const requestHeaders = await headers();
  if (!isAdminAuthorization(requestHeaders.get('authorization'))) {
    throw new Error('Unauthorized');
  }
}

const INVALID_DATASET = { ok: false, message: '잘못된 데이터 종류입니다.' } as const;
const INVALID_REQUEST: ChatAdminResult = { ok: false, message: '잘못된 요청입니다.' };
const CONFIRM_MISMATCH: ChatAdminResult = { ok: false, message: '확인 문구가 일치하지 않습니다.' };

function finish(result: ChatAdminResult): ChatAdminResult {
  if (result.ok) refresh();
  return result;
}

/** 한 날짜의 기록 가운데 고른 것들을 지운다 (기록 한 건, 또는 대화 하나에 속한 기록들) */
export async function deleteChatLogEntriesAction(
  dataset: ChatDataset,
  day: string,
  ids: string[]
): Promise<ChatAdminResult> {
  await assertAdmin();
  if (!isChatDataset(dataset)) return INVALID_DATASET;
  if (!isLogDay(day)) return INVALID_REQUEST;
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > DELETE_ENTRIES_MAX || !ids.every(isLogEntryId)) {
    return INVALID_REQUEST;
  }
  return finish(await deleteChatLogEntries(dataset, day, ids));
}

/** typed: 확인 창에 입력한 문구. 지우려는 날짜("2026-11-30")여야 한다 */
export async function deleteChatLogDayAction(dataset: ChatDataset, day: string, typed: string): Promise<ChatAdminResult> {
  await assertAdmin();
  if (!isChatDataset(dataset)) return INVALID_DATASET;
  if (!isLogDay(day) || typeof typed !== 'string') return INVALID_REQUEST;
  if (!matchesConfirmText(typed, [day])) return CONFIRM_MISMATCH;
  return finish(await deleteChatLogDay(dataset, day));
}

/** typed: 확인 창에 입력한 문구. DELETE_ALL_CONFIRM_TEXT여야 한다 */
export async function deleteAllChatLogsAction(dataset: ChatDataset, typed: string): Promise<ChatAdminResult> {
  await assertAdmin();
  if (!isChatDataset(dataset)) return INVALID_DATASET;
  if (typeof typed !== 'string' || !matchesConfirmText(typed, [DELETE_ALL_CONFIRM_TEXT])) return CONFIRM_MISMATCH;
  return finish(await deleteAllChatLogs(dataset));
}

/**
 * 남아 있는 기록 전부를 글 한 편(Markdown)으로 만들어 돌려준다. 화면이 그것을 파일로 내려받는다.
 * 돌려주는 것은 다 만든 글과 파일 이름뿐이다 (기록 id, 방문자 해시, 위치는 글에 들어가지 않는다: `src/lib/chatExport.ts`).
 */
export async function exportChatLogsAction(dataset: ChatDataset): Promise<ChatExportResult> {
  await assertAdmin();
  if (!isChatDataset(dataset)) return INVALID_DATASET;

  const logs = await readAllChatLogs(dataset);
  if (!logs.ok) return logs;
  if (logs.entries.length === 0) return { ok: false, message: '내보낼 기록이 없습니다.' };

  const file = buildChatExport(dataset, logs.entries, logs.ratings, Date.now());
  return {
    ok: true,
    message: exportNotice(file),
    filename: file.filename,
    text: file.text,
  };
}

/**
 * 한 범위에 저장해 둔 검토들을 읽는다 (`src/lib/chatReview.ts`). "검토" 창을 열 때 부른다. 아직 검토한 적이 없으면 빈 배열이다.
 * 화면을 그릴 때 함께 읽지 않고 창을 열 때 읽는다: 검토를 보지 않는 날에는 Redis 명령이 들지 않는다.
 */
export async function readChatReviewsAction(dataset: ChatDataset, scope: ChatReviewScope): Promise<ChatReviewReadResult> {
  await assertAdmin();
  if (!isChatDataset(dataset)) return INVALID_DATASET;
  if (!isChatReviewScope(scope)) return { ok: false, message: '잘못된 요청입니다.' };
  return readChatReviews(dataset, scope);
}

/** 저장해 둔 검토 하나를 지운다. 검토 창의 "검토 삭제"가 부른다. id는 그 검토의 ChatReview.id */
export async function deleteChatReviewAction(dataset: ChatDataset, scope: ChatReviewScope, id: string): Promise<ChatAdminResult> {
  await assertAdmin();
  if (!isChatDataset(dataset)) return INVALID_DATASET;
  if (!isChatReviewScope(scope) || !isChatReviewId(id)) return INVALID_REQUEST;
  return deleteChatReview(dataset, scope, id);
}
