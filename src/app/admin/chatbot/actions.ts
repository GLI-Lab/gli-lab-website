'use server';

import { refresh } from 'next/cache';
import { headers } from 'next/headers';

import { isAdminAuthorization } from '@/lib/adminAuth';
import { deleteAllChatLogs, deleteChatLogDay, deleteChatLogEntries } from '@/lib/chatAdmin';
import {
  DELETE_ALL_CONFIRM_TEXT,
  DELETE_ENTRIES_MAX,
  isChatDataset,
  isLogDay,
  isLogEntryId,
  type ChatAdminResult,
  type ChatDataset,
} from '@/lib/chatAdminShared';
import { matchesConfirmText } from '@/lib/viewAdminShared';

/**
 * 관리자 챗봇 화면(/admin/chatbot)의 기록 삭제.
 *
 * 서버 액션은 화면을 거치지 않고 요청만 보내도 실행되므로, 액션마다 다음을 직접 확인한다.
 *   - 권한: 요청에 관리자 아이디·비밀번호가 실려 있는지 (없으면 예외를 던져 크게 실패시킨다)
 *   - 입력값: 데이터 종류, 날짜와 기록 id의 형식, 확인 문구 (브라우저에서 확인했더라도 서버에서 다시 본다)
 * 모든 액션의 첫 인자 dataset은 화면에서 고른 데이터(운영 또는 개발용)다. 그쪽 기록만 지워진다.
 * 성공하면 refresh()로 이 화면을 다시 그려, 같은 응답에 지운 뒤의 목록이 실려 오게 한다.
 */

async function assertAdmin(): Promise<void> {
  const requestHeaders = await headers();
  if (!isAdminAuthorization(requestHeaders.get('authorization'))) {
    throw new Error('Unauthorized');
  }
}

const INVALID_DATASET: ChatAdminResult = { ok: false, message: '잘못된 데이터 종류입니다.' };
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
