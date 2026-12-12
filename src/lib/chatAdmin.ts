import { RATE_LIMITS, readChatServerConfig } from '@/lib/chat/config';
import { CHAT_LOG_RETENTION_DAYS, CHAT_QUESTION_SOURCES, type ChatRating } from '@/lib/chat/contract';
import { feedbackKey } from '@/lib/chat/feedback';
import { logDay, logKey, logTagsOf, type ChatLogEntry, type ChatLogStatus } from '@/lib/chat/log';
import { dailyTotalKey } from '@/lib/chat/rateLimit';
import { getRedis, type ChatDataset } from '@/lib/chat/store';
import { conversationKeyOf, type ChatAdminData, type ChatAdminDay, type ChatAdminResult, type ChatAdminSettings } from '@/lib/chatAdminShared';
import { readChatReviewConfig, reviewFieldsOfDeletedConversations, reviewFieldsOfDeletedDay, reviewKey } from '@/lib/chatReview';

/**
 * 관리자 페이지(/admin/chatbot)가 쓰는 대화 기록 읽기·삭제. 서버 전용.
 * 기록을 쌓는 일은 챗봇 API(`src/lib/chat/log.ts`)가 하고, 이 파일은 사람이 그것을 읽고 지우는 일만 맡는다.
 * 권한 확인은 여기서 하지 않는다. 부르는 쪽(page, 서버 액션)이 먼저 확인한다.
 *
 * 어느 기록을 다루는지: 모든 함수가 첫 인자로 dataset을 받는다. 'production'이면 배포된 사이트가 쌓는 기록(`chat`),
 * 'development'면 로컬 개발 서버가 쌓는 기록(`chat-dev`)이다. 둘은 같은 Redis에 있어서, 어느 서버에서 실행하든 둘 다 다룰 수 있다.
 *
 * 방문자가 답변에 남긴 평가(`src/lib/chat/feedback.ts`)도 여기서 함께 읽고, 기록을 지울 때 함께 지운다.
 * 저장해 둔 대화 검토(`src/lib/chatReview.ts`)도 기록을 지울 때 함께 지운다. 검토 글이 그 대화들을 인용하기 때문이다.
 * 지우는 것은 지운 기록만 인용한 검토다: 대화가 통째로 사라지면 그 대화의 검토, 하루치를 지우면 그 날짜의 검토와 그날 대화들의 검토와
 * 전체 검토, 전체를 지우면 모든 검토. 기록이 남아 있는 범위의 검토는 그대로 둔다 (검토 창이 "검토한 뒤에 기록이 바뀌었다"고 알린다).
 *
 * 삭제는 되돌릴 수 없다. 기록(질문·답변)과 그 평가만 지우고, 사용 한도를 세는 숫자(`<prefix>:rl:…`)는 건드리지 않는다.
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
  // 질문을 어떻게 보냈는지. 이 칸이 없는 기록(예전 기록, 위젯을 거치지 않은 요청)이면 그대로 없다.
  const source = CHAT_QUESTION_SOURCES.find((known) => known === raw.source);
  return {
    id: raw.id,
    at: raw.at,
    visitor: text(raw.visitor),
    conversation: text(raw.conversation),
    page: text(raw.page),
    ...(place
      ? { place: { country: text(place.country), region: text(place.region), city: text(place.city), postal: text(place.postal) } }
      : {}),
    ...(source ? { source } : {}),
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

/** 저장소에서 읽은 하루치(기록 id → 값)를 기록 목록으로 바꾼다. 시간순 (오래된 것이 앞) */
function toEntries(stored: unknown): ChatLogEntry[] {
  return Object.values((stored ?? {}) as Record<string, unknown>)
    .map(toEntry)
    .filter((entry): entry is ChatLogEntry => entry != null)
    .sort((a, b) => a.at - b.at || a.id.localeCompare(b.id));
}

/** 하루치 기록이 몇 개의 대화, 몇 명의 방문자에게서 왔는지 */
interface DayCounts {
  conversations: number;
  visitors: number;
}

/** 기록의 내용을 보고 센다. 대화는 화면의 대화 목록과 같은 기준이다 (conversationKeyOf) */
const countFromEntries = (entries: ChatLogEntry[]): DayCounts => ({
  conversations: new Set(entries.map(conversationKeyOf)).size,
  visitors: new Set(entries.map((entry) => entry.visitor)).size,
});

/**
 * 기록 id들만 보고 센다: id에 들어 있는 대화 표시와 방문자 표시가 각각 몇 가지인지 (log.ts의 newLogId).
 * 표시가 없는 예전 id가 하나라도 섞여 있으면 null이다. 그런 날짜는 내용을 읽어야 셀 수 있다.
 */
function countFromIds(ids: string[]): DayCounts | null {
  const conversations = new Set<string>();
  const visitors = new Set<string>();
  for (const id of ids) {
    const tags = logTagsOf(id);
    if (tags === null) return null;
    conversations.add(tags.conversation);
    visitors.add(tags.visitor);
  }
  return { conversations: conversations.size, visitors: visitors.size };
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
    // 날짜마다 하나씩(그날의 기록 id들), 그리고 펼쳐 볼 날짜의 기록, 오늘 사용량, 그 날짜의 평가를 한 번의 요청으로 읽는다.
    // id만 읽어도 질문 수(id의 수), 대화 수와 방문자 수(id에 든 표시의 가짓수)가 나온다. 질문과 답변은 펼쳐 볼 날짜 것만 읽는다.
    // 명령 수는 "(보관 일수 + 1) + 3"이다. 바꾸면 src/components/Chat/README.md의 7)도 고친다.
    const pipeline = redis.pipeline();
    for (const item of dayList) pipeline.hkeys(logKey(dataset, item));
    pipeline.hgetall(logKey(dataset, day));
    pipeline.get(dailyTotalKey(dataset, now));
    pipeline.hgetall(feedbackKey(dataset, day));
    const results = (await pipeline.exec()) as unknown[];

    const entries = toEntries(results[dayList.length]);

    const idLists = dayList.map((_, index) => (Array.isArray(results[index]) ? (results[index] as unknown[]).map(String) : []));
    // 대화 수와 방문자 수: 펼쳐 볼 날짜는 읽어 온 기록에서 세고 (목록과 꼭 맞는다), 다른 날짜는 id의 표시로 센다.
    const counts = dayList.map((item, index) => (item === day ? countFromEntries(entries) : countFromIds(idLists[index])));

    // 표시가 없는 예전 기록(2026-12 초까지)이 남아 있는 날짜는 내용을 읽어서 센다. 날짜마다 명령이 하나 더 든다.
    // 그 기록들은 보관 기간이 지나면 모두 사라지므로, 그 뒤에는 이 요청이 나가지 않는다 (그때 이 부분을 지워도 된다).
    const untaggedDays = dayList.filter((_, index) => counts[index] === null);
    if (untaggedDays.length > 0) {
      const extra = redis.pipeline();
      for (const item of untaggedDays) extra.hgetall(logKey(dataset, item));
      const stored = (await extra.exec()) as unknown[];
      untaggedDays.forEach((item, index) => {
        counts[dayList.indexOf(item)] = countFromEntries(toEntries(stored[index]));
      });
    }

    const days: ChatAdminDay[] = dayList.map((item, index) => ({
      day: item,
      questions: idLists[index].length,
      conversations: counts[index]?.conversations ?? 0,
      visitors: counts[index]?.visitors ?? 0,
    }));

    const ratings = ratingsOf(entries, results[dayList.length + 2]);

    return { dataset, today: dayList[0], days, day, entries, ratings, usedToday: toCount(results[dayList.length + 1]) };
  } catch (error) {
    console.error(`Failed to read chat admin data (${dataset}/${day}):`, error);
    return null;
  }
}

/** 기록 여러 건과 그 평가. 읽지 못했으면 이유를 돌려준다 */
export type AllChatLogs =
  | { ok: true; entries: ChatLogEntry[]; ratings: Record<string, ChatRating> }
  | { ok: false; message: string };

/** 평가 가운데 남아 있는 기록의 것만 고른다 (기록이 먼저 지워진 평가는 붙일 곳이 없다) */
function ratingsOf(entries: ChatLogEntry[], stored: unknown): Record<string, ChatRating> {
  const ofDay = (stored ?? {}) as Record<string, unknown>;
  const ratings: Record<string, ChatRating> = {};
  for (const entry of entries) {
    const rating = ofDay[entry.id];
    if (rating === 'up' || rating === 'down') ratings[entry.id] = rating;
  }
  return ratings;
}

/**
 * 한 날짜의 기록과 그 평가를 읽는다. 그 날짜를 검토할 때 쓴다 (화면이 가진 기록을 받지 않고 서버가 다시 읽는다).
 * Redis 명령 2개 (기록, 평가).
 */
export async function readChatLogDay(dataset: ChatDataset, day: string): Promise<AllChatLogs> {
  const redis = getRedis();
  if (!redis) return { ok: false, message: STORE_UNAVAILABLE };
  try {
    const results = (await redis.pipeline().hgetall(logKey(dataset, day)).hgetall(feedbackKey(dataset, day)).exec()) as unknown[];
    const entries = toEntries(results[0]);
    return { ok: true, entries, ratings: ratingsOf(entries, results[1]) };
  } catch (error) {
    console.error(`Failed to read chat log day (${dataset}/${day}):`, error);
    return { ok: false, message: '저장소 요청이 실패했습니다. 잠시 뒤에 다시 시도하세요.' };
  }
}

/**
 * 한 날짜의 기록 가운데 대화 하나와 그 평가를 읽는다. 그 대화를 검토할 때 쓴다.
 * 대화는 거기에 속한 질문 하나의 기록 id로 가리킨다 (화면은 첫 질문을 보낸다). 그 기록과 같은 대화인 그날의 기록이 모두 온다.
 * 같은 대화인지는 화면의 대화 목록과 같은 기준으로 본다 (conversationKeyOf). 그 기록이 없으면(그사이 지워짐) 빈 목록이다.
 * Redis 명령 2개. 대화에 속한 기록의 id를 미리 알 수 없어서, 그날의 기록을 모두 읽어 고른다 (readChatLogDay와 같은 읽기).
 */
export async function readChatLogConversation(dataset: ChatDataset, day: string, entryId: string): Promise<AllChatLogs> {
  const logs = await readChatLogDay(dataset, day);
  if (!logs.ok) return logs;
  const anchor = logs.entries.find((entry) => entry.id === entryId);
  if (!anchor) return { ok: true, entries: [], ratings: {} };

  const key = conversationKeyOf(anchor);
  const entries = logs.entries.filter((entry) => conversationKeyOf(entry) === key);
  const ratings: Record<string, ChatRating> = {};
  for (const entry of entries) {
    if (logs.ratings[entry.id]) ratings[entry.id] = logs.ratings[entry.id];
  }
  return { ok: true, entries, ratings };
}

/**
 * 보관 기간 안의 기록 전부와 그 평가를 읽는다. 관리자 화면에서 기록 전부를 내보내거나 검토할 때 쓴다
 * (날짜 표 위의 "추출"과 "검토". `src/lib/chatExport.ts`, `src/lib/chatReview.ts`).
 *
 * Redis 명령 수는 "(보관 일수 + 1) + 기록이 있는 날 수"다: 날짜마다 기록 하나, 그리고 기록이 있는 날짜의 평가 하나.
 * 바꾸면 src/components/Chat/README.md의 7)도 고친다.
 */
export async function readAllChatLogs(dataset: ChatDataset): Promise<AllChatLogs> {
  const redis = getRedis();
  if (!redis) return { ok: false, message: STORE_UNAVAILABLE };

  const dayList = recentLogDays(Date.now());
  try {
    const logs = redis.pipeline();
    for (const day of dayList) logs.hgetall(logKey(dataset, day));
    const stored = (await logs.exec()) as unknown[];
    const withRecords = dayList
      .map((day, index) => ({ day, entries: toEntries(stored[index]) }))
      .filter((item) => item.entries.length > 0);

    const ratings: Record<string, ChatRating> = {};
    if (withRecords.length > 0) {
      const feedback = redis.pipeline();
      for (const { day } of withRecords) feedback.hgetall(feedbackKey(dataset, day));
      const storedRatings = (await feedback.exec()) as unknown[];
      withRecords.forEach(({ entries }, index) => Object.assign(ratings, ratingsOf(entries, storedRatings[index])));
    }

    return { ok: true, entries: withRecords.flatMap((item) => item.entries), ratings };
  } catch (error) {
    console.error(`Failed to read all chat logs (${dataset}):`, error);
    return { ok: false, message: '저장소 요청이 실패했습니다. 잠시 뒤에 다시 시도하세요.' };
  }
}

/** 지금 접속한 서버의 챗봇 설정. API 키는 있는지만 알린다 */
export function readChatAdminSettings(): ChatAdminSettings {
  const config = readChatServerConfig();
  const review = readChatReviewConfig();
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
    reviewModels: review?.models ?? [],
    reviewModel: review?.model ?? '',
    reviewReasoningEffort: review?.reasoningEffort ?? null,
    limits: { ...RATE_LIMITS },
    retentionDays: CHAT_LOG_RETENTION_DAYS,
  };
}

/**
 * 한 날짜의 기록 가운데 고른 것들을 지운다 (기록 한 건, 또는 대화 하나에 속한 기록들).
 * 지운 탓에 남은 질문이 없어진 대화가 있으면 그 대화의 검토들도 함께 지운다: 대화를 통째로 지웠거나, 대화의 마지막 질문을 지운 경우다.
 * 질문이 남아 있는 대화의 검토, 그 날짜의 검토, 전체 검토는 그대로 둔다.
 * Redis 명령 4개(기록 지우기, 평가 지우기, 남은 기록의 id 읽기, 검토의 칸 이름 읽기). 지울 검토가 있으면 5개.
 * 바꾸면 src/components/Chat/README.md의 7)도 고친다.
 */
export async function deleteChatLogEntries(dataset: ChatDataset, day: string, ids: string[]): Promise<ChatAdminResult> {
  const redis = getRedis();
  if (!redis) return { ok: false, message: STORE_UNAVAILABLE };
  try {
    // 기록과 그 기록에 달린 평가를 함께 지운다. 뒤의 둘은 지운 뒤의 상태를 읽는다 (명령은 적은 순서대로 실행된다).
    const results = (await redis
      .pipeline()
      .hdel(logKey(dataset, day), ...ids)
      .hdel(feedbackKey(dataset, day), ...ids)
      .hkeys(logKey(dataset, day))
      .hkeys(reviewKey(dataset))
      .exec()) as unknown[];
    const removed = toCount(results[0]);

    // 대화의 검토는 그 대화 하나만 인용한다. 대화에 남은 질문이 없으면 화면에서 그 검토를 열 길도 없어지므로 여기서 지운다.
    const reviewFields = reviewFieldsOfDeletedConversations(
      Array.isArray(results[3]) ? results[3] : [],
      day,
      ids,
      Array.isArray(results[2]) ? results[2] : []
    );
    if (reviewFields.length > 0) await redis.hdel(reviewKey(dataset), ...reviewFields);
    // 이미 없던 기록도 성공으로 본다. 화면을 다시 그려 지금 상태를 보여 주기 위해서다.
    return { ok: true, message: removed > 0 ? `기록 ${removed}건을 삭제했습니다.` : '이미 삭제된 기록입니다.' };
  } catch (error) {
    return failure(`delete chat log entries (${dataset}/${day})`, error);
  }
}

/**
 * 한 날짜의 기록 전체와 그 평가를 지운다. 그 날짜의 대화를 인용했을 검토(그 날짜의 검토들, 그날 대화들의 검토들, 전체 검토들)도 함께 지운다.
 * Redis 명령 3개(기록 수 세기, 기록과 평가 지우기, 검토의 칸 이름 읽기). 지울 검토가 있으면 4개.
 */
export async function deleteChatLogDay(dataset: ChatDataset, day: string): Promise<ChatAdminResult> {
  const redis = getRedis();
  if (!redis) return { ok: false, message: STORE_UNAVAILABLE };
  try {
    const results = (await redis
      .pipeline()
      .hlen(logKey(dataset, day))
      .del(logKey(dataset, day), feedbackKey(dataset, day))
      .hkeys(reviewKey(dataset))
      .exec()) as unknown[];
    const removed = toCount(results[0]);

    // 범위마다 검토가 여럿이라 칸 이름을 읽어야 지울 수 있다 (위의 HKEYS).
    const reviewFields = reviewFieldsOfDeletedDay(Array.isArray(results[2]) ? results[2] : [], day);
    if (reviewFields.length > 0) await redis.hdel(reviewKey(dataset), ...reviewFields);

    if (removed === 0 && toCount(results[1]) === 0) return { ok: true, message: '지울 기록이 없습니다.' };
    return { ok: true, message: `${day}의 기록 ${removed}건을 삭제했습니다.` };
  } catch (error) {
    return failure(`delete chat log day (${dataset}/${day})`, error);
  }
}

/** 남아 있는 기록과 그 평가, 저장해 둔 검토를 모두 지운다 */
export async function deleteAllChatLogs(dataset: ChatDataset): Promise<ChatAdminResult> {
  const redis = getRedis();
  if (!redis) return { ok: false, message: STORE_UNAVAILABLE };
  try {
    // 날짜가 바뀌는 순간에 걸쳐도 빠지는 날이 없도록 내일까지 포함한다.
    const now = Date.now();
    const dayList = [logDay(now + DAY_MS), ...recentLogDays(now)];

    const pipeline = redis.pipeline();
    for (const day of dayList) pipeline.hlen(logKey(dataset, day));
    pipeline.del(...dayList.flatMap((day) => [logKey(dataset, day), feedbackKey(dataset, day)]), reviewKey(dataset));
    const results = (await pipeline.exec()) as unknown[];

    const removed = results.slice(0, dayList.length).reduce<number>((sum, count) => sum + toCount(count), 0);
    if (removed === 0 && toCount(results[dayList.length]) === 0) return { ok: true, message: '지울 기록이 없습니다.' };
    return { ok: true, message: `기록 ${removed}건을 모두 삭제했습니다.` };
  } catch (error) {
    return failure(`delete all chat logs (${dataset})`, error);
  }
}
