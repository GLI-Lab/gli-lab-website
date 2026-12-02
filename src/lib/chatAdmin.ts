import { RATE_LIMITS, readChatServerConfig } from '@/lib/chat/config';
import { CHAT_LOG_RETENTION_DAYS, type ChatRating } from '@/lib/chat/contract';
import { feedbackKey } from '@/lib/chat/feedback';
import { limitedKey, logDay, logKey, type ChatLogEntry, type ChatLogStatus } from '@/lib/chat/log';
import { dailyTotalKey } from '@/lib/chat/rateLimit';
import { getRedis, type ChatDataset } from '@/lib/chat/store';
import type { ChatAdminData, ChatAdminDay, ChatAdminResult, ChatAdminSettings } from '@/lib/chatAdminShared';

/**
 * 관리자 페이지(/admin/chatbot)가 쓰는 대화 기록 읽기·삭제. 서버 전용.
 * 기록을 쌓는 일은 챗봇 API(`src/lib/chat/log.ts`)가 하고, 이 파일은 사람이 그것을 읽고 지우는 일만 맡는다.
 * 권한 확인은 여기서 하지 않는다. 부르는 쪽(page, 서버 액션)이 먼저 확인한다.
 *
 * 어느 기록을 다루는지: 모든 함수가 첫 인자로 dataset을 받는다. 'production'이면 배포된 사이트가 쌓는 기록(`chat`),
 * 'development'면 로컬 개발 서버가 쌓는 기록(`chat-dev`)이다. 둘은 같은 Redis에 있어서, 어느 서버에서 실행하든 둘 다 다룰 수 있다.
 *
 * 방문자가 답변에 남긴 평가(`src/lib/chat/feedback.ts`)도 여기서 함께 읽고, 기록을 지울 때 함께 지운다.
 *
 * 삭제는 되돌릴 수 없다. 기록(질문·답변), 그 평가, 한도 거절 횟수만 지우고, 사용 한도를 세는 숫자(`<prefix>:rl:…`)는 건드리지 않는다.
 * 그래서 기록을 지워도 그날의 남은 한도는 늘어나지 않는다.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

const STORE_UNAVAILABLE = '기록 저장소에 연결할 수 없습니다. 환경변수(UPSTASH_REDIS_REST_URL, UPSTASH_REDIS_REST_TOKEN)를 확인하세요.';

const STATUSES: readonly ChatLogStatus[] = ['ok', 'empty', 'stopped', 'timeout', 'upstream_error'];

/**
 * 기록이 남아 있을 수 있는 날짜들 (한국 날짜, 오늘이 앞).
 * 기록은 마지막으로 쓴 뒤 보관 기간이 지나면 지워지므로, 오늘과 그 앞의 보관 기간만큼을 보면 전부다.
 */
function recentLogDays(now: number): string[] {
  return Array.from({ length: CHAT_LOG_RETENTION_DAYS + 1 }, (_, index) => logDay(now - index * DAY_MS));
}

function toCount(value: unknown): number {
  const count = Number(value);
  return Number.isFinite(count) && count > 0 ? count : 0;
}

/** 저장소에서 읽은 값을 기록으로 바꾼다. 형식이 달라 읽을 수 없으면 null (화면이 깨지지 않게 건너뛴다) */
function toEntry(value: unknown): ChatLogEntry | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Record<string, unknown>;
  if (typeof raw.id !== 'string' || typeof raw.at !== 'number') return null;

  const text = (field: unknown) => (typeof field === 'string' ? field : '');
  const status = STATUSES.includes(raw.status as ChatLogStatus) ? (raw.status as ChatLogStatus) : 'ok';
  const place = raw.place && typeof raw.place === 'object' ? (raw.place as Record<string, unknown>) : null;
  return {
    id: raw.id,
    at: raw.at,
    visitor: text(raw.visitor),
    conversation: text(raw.conversation),
    page: text(raw.page),
    ...(place
      ? { place: { country: text(place.country), region: text(place.region), city: text(place.city), postal: text(place.postal) } }
      : {}),
    model: text(raw.model),
    status,
    ...(typeof raw.upstream === 'number' ? { upstream: raw.upstream } : {}),
    question: text(raw.question),
    answer: text(raw.answer),
    inputChars: toCount(raw.inputChars),
    firstMs: typeof raw.firstMs === 'number' ? raw.firstMs : null,
    ms: toCount(raw.ms),
  };
}

function failure(action: string, error: unknown): ChatAdminResult {
  console.error(`Failed to ${action}:`, error);
  return { ok: false, message: '저장소 요청이 실패했습니다. 지워지지 않았을 수 있으니 화면을 새로 고쳐 확인하세요.' };
}

/**
 * 날짜별 요약과, 한 날짜의 기록 전체를 읽는다. 저장소를 쓸 수 없으면 null.
 * @param requestedDay 펼쳐 볼 날짜. 보관 기간 밖이거나 null이면 오늘을 본다
 */
export async function readChatAdminData(dataset: ChatDataset, requestedDay: string | null): Promise<ChatAdminData | null> {
  const redis = getRedis();
  if (!redis) return null;

  const now = Date.now();
  const dayList = recentLogDays(now);
  const day = requestedDay && dayList.includes(requestedDay) ? requestedDay : dayList[0];

  try {
    // 날짜마다 두 개씩(기록 수, 거절 횟수), 그리고 펼쳐 볼 날짜의 기록, 오늘 사용량, 그 날짜의 평가를 한 번의 요청으로 읽는다.
    // 명령 수는 "(보관 일수 + 1) × 2 + 3"이다. 바꾸면 src/components/Chat/README.md의 7)도 고친다.
    const pipeline = redis.pipeline();
    for (const item of dayList) {
      pipeline.hlen(logKey(dataset, item));
      pipeline.hgetall(limitedKey(dataset, item));
    }
    pipeline.hgetall(logKey(dataset, day));
    pipeline.get(dailyTotalKey(dataset, now));
    pipeline.hgetall(feedbackKey(dataset, day));
    const results = (await pipeline.exec()) as unknown[];

    const days: ChatAdminDay[] = dayList.map((item, index) => {
      const limited = (results[index * 2 + 1] ?? {}) as Record<string, unknown>;
      return {
        day: item,
        questions: toCount(results[index * 2]),
        limited: { minute: toCount(limited.minute), day: toCount(limited.day), total: toCount(limited.total) },
      };
    });

    const stored = (results[dayList.length * 2] ?? {}) as Record<string, unknown>;
    const entries = Object.values(stored)
      .map(toEntry)
      .filter((entry): entry is ChatLogEntry => entry != null)
      .sort((a, b) => a.at - b.at || a.id.localeCompare(b.id));

    // 평가는 지금 남아 있는 기록의 것만 넘긴다 (기록이 먼저 지워진 평가는 화면에 붙일 곳이 없다).
    const storedRatings = (results[dayList.length * 2 + 2] ?? {}) as Record<string, unknown>;
    const ratings: Record<string, ChatRating> = {};
    for (const entry of entries) {
      const rating = storedRatings[entry.id];
      if (rating === 'up' || rating === 'down') ratings[entry.id] = rating;
    }

    return { dataset, today: dayList[0], days, day, entries, ratings, usedToday: toCount(results[dayList.length * 2 + 1]) };
  } catch (error) {
    console.error(`Failed to read chat admin data (${dataset}/${day}):`, error);
    return null;
  }
}

/** 지금 접속한 서버의 챗봇 설정. API 키는 있는지만 알린다 */
export function readChatAdminSettings(): ChatAdminSettings {
  const config = readChatServerConfig();
  let host = '';
  try {
    host = config ? new URL(config.baseUrl).host : '';
  } catch {
    host = config?.baseUrl ?? '';
  }
  return {
    hasApiKey: config != null,
    model: config?.model ?? '',
    host,
    reasoningEffort: config?.reasoningEffort ?? null,
    limits: { ...RATE_LIMITS },
    retentionDays: CHAT_LOG_RETENTION_DAYS,
  };
}

/** 한 날짜의 기록 가운데 고른 것들을 지운다 (기록 한 건, 또는 대화 하나에 속한 기록들) */
export async function deleteChatLogEntries(dataset: ChatDataset, day: string, ids: string[]): Promise<ChatAdminResult> {
  const redis = getRedis();
  if (!redis) return { ok: false, message: STORE_UNAVAILABLE };
  try {
    // 기록과 그 기록에 달린 평가를 함께 지운다.
    const results = (await redis
      .pipeline()
      .hdel(logKey(dataset, day), ...ids)
      .hdel(feedbackKey(dataset, day), ...ids)
      .exec()) as unknown[];
    const removed = toCount(results[0]);
    // 이미 없던 기록도 성공으로 본다. 화면을 다시 그려 지금 상태를 보여 주기 위해서다.
    return { ok: true, message: removed > 0 ? `기록 ${removed}건을 삭제했습니다.` : '이미 삭제된 기록입니다.' };
  } catch (error) {
    return failure(`delete chat log entries (${dataset}/${day})`, error);
  }
}

/** 한 날짜의 기록 전체와 그 평가, 그날의 한도 거절 횟수를 지운다 */
export async function deleteChatLogDay(dataset: ChatDataset, day: string): Promise<ChatAdminResult> {
  const redis = getRedis();
  if (!redis) return { ok: false, message: STORE_UNAVAILABLE };
  try {
    const results = (await redis
      .pipeline()
      .hlen(logKey(dataset, day))
      .del(logKey(dataset, day), limitedKey(dataset, day), feedbackKey(dataset, day))
      .exec()) as unknown[];
    const removed = toCount(results[0]);
    if (removed === 0 && toCount(results[1]) === 0) return { ok: true, message: '지울 기록이 없습니다.' };
    return { ok: true, message: `${day}의 기록 ${removed}건을 삭제했습니다.` };
  } catch (error) {
    return failure(`delete chat log day (${dataset}/${day})`, error);
  }
}

/** 남아 있는 기록과 그 평가, 한도 거절 횟수를 모두 지운다 */
export async function deleteAllChatLogs(dataset: ChatDataset): Promise<ChatAdminResult> {
  const redis = getRedis();
  if (!redis) return { ok: false, message: STORE_UNAVAILABLE };
  try {
    // 날짜가 바뀌는 순간에 걸쳐도 빠지는 날이 없도록 내일까지 포함한다.
    const now = Date.now();
    const dayList = [logDay(now + DAY_MS), ...recentLogDays(now)];

    const pipeline = redis.pipeline();
    for (const day of dayList) pipeline.hlen(logKey(dataset, day));
    pipeline.del(...dayList.flatMap((day) => [logKey(dataset, day), limitedKey(dataset, day), feedbackKey(dataset, day)]));
    const results = (await pipeline.exec()) as unknown[];

    const removed = results.slice(0, dayList.length).reduce<number>((sum, count) => sum + toCount(count), 0);
    if (removed === 0 && toCount(results[dayList.length]) === 0) return { ok: true, message: '지울 기록이 없습니다.' };
    return { ok: true, message: `기록 ${removed}건을 모두 삭제했습니다.` };
  } catch (error) {
    return failure(`delete all chat logs (${dataset})`, error);
  }
}
