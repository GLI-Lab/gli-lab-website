import { RATE_LIMITS } from './config';
import type { ChatUsage } from './contract';
import { CURRENT_DATASET, getRedis, KEY_PREFIXES, withTimeout, type ChatDataset } from './store';

/**
 * 사용 한도. Upstash Redis에 질문 수를 세고, 한도를 넘으면 막는다. 서버 전용.
 *
 * 세는 단위는 셋이다 (값은 config.ts의 RATE_LIMITS).
 *   - 방문자별 1분: 연속으로 쏟아붓는 요청을 막는다.
 *   - 방문자별 하루: 한 사람이 오래 붙어서 쓰는 것을 막는다.
 *   - 전체 하루: IP를 바꿔 가며 부르더라도 하루 요금이 정해진 선을 넘지 않게 한다.
 *
 * 저장 형태: `<prefix>:rl:<단위>:<시간 구간>:<방문자>` = 그 구간의 질문 수.
 *   - 키 이름에 시간 구간(분 번호, 날짜)이 들어 있어서 구간이 바뀌면 새 키로 넘어간다.
 *     만료 시간은 지난 키를 치우는 용도일 뿐이라, 만료 설정이 실패해도 한도가 풀리지 않는 일은 없다.
 *   - prefix는 로컬 개발 서버(`next dev`)면 `chat-dev`, 그 밖에는 `chat` (store.ts).
 *   - 방문자는 IP를 해시한 값이다 (store.ts의 visitorId). IP 자체는 저장하지 않는다.
 *
 * Redis 환경변수가 없거나 Redis가 응답하지 않으면 한도 없이 통과시킨다. Redis 장애로 챗봇까지 멈추지 않게 하기 위해서다.
 * 그동안은 건수가 막히지 않으므로, OpenAI 쪽에도 월 예산 한도를 걸어 둔다.
 */

/** 어느 한도에 걸렸는지: 방문자별 1분, 방문자별 하루, 전체 하루 */
export type RateLimitScope = 'minute' | 'day' | 'total';

/** usage: 이 요청까지 센 방문자의 오늘 사용량. 세지 못하고 통과시킨 경우에는 null */
export type RateLimitResult =
  | { allowed: true; usage: ChatUsage | null }
  | { allowed: false; scope: RateLimitScope; retryAfterSeconds: number; usage: ChatUsage };

/** Redis 응답을 이 시간 넘게 기다리지 않는다. 넘으면 통과시킨다. */
const REDIS_TIMEOUT_MS = 1500;

/** UTC 날짜. 하루 한도는 이 날짜로 나뉘므로, 한국 시간으로는 오전 9시에 새로 센다. */
const utcDay = (now: number) => new Date(now).toISOString().slice(0, 10);

/** 사이트 전체의 하루 질문 수가 쌓이는 키. 관리자 화면이 오늘 사용량을 읽을 때도 쓴다. */
export const dailyTotalKey = (dataset: ChatDataset, now: number) => `${KEY_PREFIXES[dataset]}:rl:day:${utcDay(now)}:all`;

/**
 * 이 요청을 세고, 받아도 되는지 돌려준다. 어떤 경우에도 예외를 던지지 않는다.
 * @param visitor store.ts의 visitorId가 만든 값
 * @param now 요청이 도착한 시각 (ms)
 */
export async function checkRateLimit(visitor: string, now: number): Promise<RateLimitResult> {
  const redis = getRedis();
  if (!redis) return { allowed: true, usage: null };

  try {
    const prefix = KEY_PREFIXES[CURRENT_DATASET];
    const minuteKey = `${prefix}:rl:min:${Math.floor(now / 60_000)}:${visitor}`;
    const dayKey = `${prefix}:rl:day:${utcDay(now)}:${visitor}`;
    const totalKey = dailyTotalKey(CURRENT_DATASET, now);

    // 여섯 명령을 한 번의 요청으로 보낸다.
    const pipeline = redis
      .pipeline()
      .incr(minuteKey)
      .expire(minuteKey, 120)
      .incr(dayKey)
      .expire(dayKey, 60 * 60 * 48)
      .incr(totalKey)
      .expire(totalKey, 60 * 60 * 48);

    const results = await withTimeout(pipeline.exec(), REDIS_TIMEOUT_MS);
    const perMinute = Number(results[0]);
    const perDay = Number(results[2]);
    const total = Number(results[4]);

    // 방문자에게 보여 줄 오늘 사용량. 방문자 한도와 사이트 전체 한도 중 먼저 닿는 쪽까지 남은 만큼이 "남은 질문 수"다.
    const usage: ChatUsage = {
      limit: RATE_LIMITS.perVisitorPerDay,
      remaining: Math.max(0, Math.min(RATE_LIMITS.perVisitorPerDay - perDay, RATE_LIMITS.totalPerDay - total)),
    };

    if (perMinute > RATE_LIMITS.perVisitorPerMinute) {
      return { allowed: false, scope: 'minute', retryAfterSeconds: 60 - Math.floor((now % 60_000) / 1000), usage };
    }
    if (perDay > RATE_LIMITS.perVisitorPerDay || total > RATE_LIMITS.totalPerDay) {
      const nextDay = Date.UTC(
        new Date(now).getUTCFullYear(),
        new Date(now).getUTCMonth(),
        new Date(now).getUTCDate() + 1
      );
      return {
        allowed: false,
        scope: perDay > RATE_LIMITS.perVisitorPerDay ? 'day' : 'total',
        retryAfterSeconds: Math.ceil((nextDay - now) / 1000),
        usage,
      };
    }
    return { allowed: true, usage };
  } catch (error) {
    console.warn('[chatbot] rate limit check failed; allowing the request:', error);
    return { allowed: true, usage: null };
  }
}
