import { FEEDBACK_WINDOW_HOURS, type ChatRating } from './contract';
import { logDay, RETENTION_SECONDS } from './log';
import { CURRENT_DATASET, getRedis, KEY_PREFIXES, setHashFieldWithExpiry, withTimeout, type ChatDataset } from './store';

/**
 * 답변 평가. 방문자가 답변에 남긴 "도움이 됐다 / 안 됐다"를 Upstash Redis에 남긴다. 서버 전용.
 * 읽고 지우는 일은 대화 기록과 함께 관리자 화면(`src/lib/chatAdmin.ts`)이 한다.
 *
 * 흐름
 *   1. 답변을 보낼 때 그 답변의 표를 만들어 응답 헤더에 싣는다 (issueAnswerToken). 표 = 기록 id + 서명.
 *   2. 방문자가 평가를 누르면 위젯이 그 표와 평가를 보낸다 (contract.ts의 ChatFeedbackBody).
 *   3. 서명이 맞는 표만 받아 평가를 남긴다 (saveFeedback).
 *
 * 서명을 두는 이유: 평가 요청은 누구나 보낼 수 있다. 서명이 없으면 있지도 않은 답변에 평가를 지어 보내 저장소를 채우거나
 * 숫자를 흐릴 수 있다. 서명이 있으면 이 서버가 실제로 보낸 답변에만 평가가 붙고, 틀린 표는 Redis에 가기 전에 돌려보낸다.
 * 그래서 평가가 차지하는 저장 공간은 답변 수(하루 전체 한도)를 넘지 않는다.
 * 서명의 열쇠는 서버만 아는 값(Redis 토큰)이다. 방문자 해시(store.ts)와 같은 값을 쓴다.
 *
 * 남는 것은 기록 id와 평가뿐이다. 누가 눌렀는지는 남기지 않는다 (기록 한 건에 이미 방문자 해시가 있다).
 * 평가 요청은 건수 한도(rateLimit.ts)에 넣지 않는다. 모델을 부르지 않아 요금이 들지 않고, 한도를 세면 Redis 명령만 더 든다.
 *
 * 저장 형태 (날짜는 그 답변의 기록이 들어 있는 한국 날짜)
 *   - `<prefix>:feedback:<날짜>`  해시. 필드 = 기록 id, 값 = 'up' 또는 'down'
 *   - 평가마다 쓴 때부터 CHAT_LOG_RETENTION_DAYS일이 지나면 자동으로 지워진다. prefix는 대화 기록과 같다.
 */

export const feedbackKey = (dataset: ChatDataset, day: string) => `${KEY_PREFIXES[dataset]}:feedback:${day}`;

/** 평가를 쓸 때 Redis를 이 시간 넘게 기다리지 않는다 */
const WRITE_TIMEOUT_MS = 3000;

const FEEDBACK_WINDOW_MS = FEEDBACK_WINDOW_HOURS * 60 * 60 * 1000;

/** 표의 형식: `<기록 id>.<서명 24자>`. 기록 id는 log.ts의 newLogId가 만든다 (`<시각을 36진수로>-<대화 표시, 방문자 표시, 임의의 글자>`) */
const TOKEN = /^([a-z0-9]{1,16})-([a-z0-9]{1,16})\.([0-9a-f]{24})$/;

/** 기록 id의 서명 (16진수 24자). 서버만 아는 값이 없으면 null */
async function signature(id: string): Promise<string | null> {
  const secret = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!secret) return null;
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  // 개발용 서버가 만든 표로 운영 기록에 평가를 남기지 못하게, 어느 쪽 데이터인지도 함께 서명한다 (두 서버가 같은 Redis 토큰을 쓴다).
  const mac = await crypto.subtle.sign('HMAC', key, encoder.encode(`chat-answer|${CURRENT_DATASET}|${id}`));
  return Array.from(new Uint8Array(mac).slice(0, 12), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * 답변 하나의 표를 만든다. 기록을 남길 수 없는 서버(Redis 환경변수가 없음)에서는 null이고, 그때는 위젯에 평가 버튼이 뜨지 않는다.
 * 예외를 던지지 않는다.
 */
export async function issueAnswerToken(id: string): Promise<string | null> {
  if (!getRedis()) return null;
  try {
    const signed = await signature(id);
    return signed && `${id}.${signed}`;
  } catch (error) {
    console.warn('[chatbot] failed to sign the answer token:', error);
    return null;
  }
}

/**
 * 평가 요청 한 건을 처리한다. 예외를 던지지 않는다.
 * @param feedback 요청 본문의 `feedback` 칸 (형식을 확인하기 전의 값)
 * @param now 요청이 도착한 시각 (ms)
 * @returns saved: 남김(또는 지움). invalid: 형식이 틀렸거나, 서명이 맞지 않거나, 평가할 수 있는 시간이 지남.
 *          unavailable: Redis를 쓸 수 없어 남기지 못함
 */
export async function saveFeedback(feedback: unknown, now: number): Promise<'saved' | 'invalid' | 'unavailable'> {
  const { answer, rating } = (feedback ?? {}) as { answer?: unknown; rating?: unknown };
  if (rating !== 'up' && rating !== 'down' && rating !== null) return 'invalid';
  const match = typeof answer === 'string' ? TOKEN.exec(answer) : null;
  if (!match) return 'invalid';

  const id = `${match[1]}-${match[2]}`;
  try {
    const expected = await signature(id);
    if (!expected) return 'unavailable';
    if (!sameText(expected, match[3])) return 'invalid';
  } catch (error) {
    console.warn('[chatbot] failed to check the answer token:', error);
    return 'unavailable';
  }

  // 서명이 맞으므로 id 앞부분은 이 서버가 적은 질문 도착 시각이다. 기록도 이 시각의 날짜에 들어 있다.
  const at = parseInt(match[1], 36);
  if (!Number.isFinite(at) || now - at > FEEDBACK_WINDOW_MS) return 'invalid';

  const redis = getRedis();
  if (!redis) return 'unavailable';
  try {
    const key = feedbackKey(CURRENT_DATASET, logDay(at));
    // 남길 때도 지울 때도 명령 하나다.
    const write: Promise<unknown> =
      rating === null
        ? redis.hdel(key, id)
        : setHashFieldWithExpiry(redis, key, id, rating satisfies ChatRating, RETENTION_SECONDS);
    await withTimeout(write, WRITE_TIMEOUT_MS);
    return 'saved';
  } catch (error) {
    console.warn('[chatbot] failed to write the feedback:', error);
    return 'unavailable';
  }
}

/** 두 글자열이 같은지. 어디서 달라지는지에 따라 걸리는 시간이 달라지지 않게 끝까지 비교한다 */
function sameText(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let index = 0; index < a.length; index++) difference |= a.charCodeAt(index) ^ b.charCodeAt(index);
  return difference === 0;
}
