import { Redis } from '@upstash/redis';

import { RATE_LIMITS } from './config';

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
 *   - prefix는 로컬 개발 서버(`next dev`)면 `chat-dev`, 그 밖에는 `chat`.
 *   - 방문자는 IP를 해시한 값이다. IP 자체는 저장하지 않는다.
 *
 * Redis 환경변수가 없거나 Redis가 응답하지 않으면 한도 없이 통과시킨다. Redis 장애로 챗봇까지 멈추지 않게 하기 위해서다.
 * 그동안은 건수가 막히지 않으므로, OpenAI 쪽에도 월 예산 한도를 걸어 둔다.
 */

export type RateLimitResult =
  | { allowed: true }
  | { allowed: false; retryAfterSeconds: number };

const KEY_PREFIX = process.env.NODE_ENV === 'development' ? 'chat-dev' : 'chat';

/** Redis 응답을 이 시간 넘게 기다리지 않는다. 넘으면 통과시킨다. */
const REDIS_TIMEOUT_MS = 1500;

let client: Redis | null | undefined;

function getRedis(): Redis | null {
  if (client !== undefined) return client;

  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  try {
    client = url && token ? new Redis({ url, token }) : null;
  } catch {
    client = null;
  }
  if (!client) console.warn('[chatbot] Upstash Redis is not configured; rate limiting is off.');
  return client;
}

/** 이 요청을 세고, 받아도 되는지 돌려준다. 어떤 경우에도 예외를 던지지 않는다. */
export async function checkRateLimit(request: Request): Promise<RateLimitResult> {
  const redis = getRedis();
  if (!redis) return { allowed: true };

  try {
    const now = Date.now();
    const minute = Math.floor(now / 60_000);
    const day = new Date(now).toISOString().slice(0, 10); // UTC 날짜. 한국 시간으로는 오전 9시에 바뀐다.
    const visitor = await visitorId(request);

    const minuteKey = `${KEY_PREFIX}:rl:min:${minute}:${visitor}`;
    const dayKey = `${KEY_PREFIX}:rl:day:${day}:${visitor}`;
    const totalKey = `${KEY_PREFIX}:rl:day:${day}:all`;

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

    if (perMinute > RATE_LIMITS.perVisitorPerMinute) {
      return { allowed: false, retryAfterSeconds: 60 - Math.floor((now % 60_000) / 1000) };
    }
    if (perDay > RATE_LIMITS.perVisitorPerDay || total > RATE_LIMITS.totalPerDay) {
      const nextDay = Date.UTC(
        new Date(now).getUTCFullYear(),
        new Date(now).getUTCMonth(),
        new Date(now).getUTCDate() + 1
      );
      return { allowed: false, retryAfterSeconds: Math.ceil((nextDay - now) / 1000) };
    }
    return { allowed: true };
  } catch (error) {
    console.warn('[chatbot] rate limit check failed; allowing the request:', error);
    return { allowed: true };
  }
}

/**
 * 방문자를 구분하는 값. IP에 서버만 아는 값(Redis 토큰)을 섞어 해시한다.
 * 섞지 않으면 IPv4 주소 전체를 미리 해시해 보는 것만으로 원래 IP를 알아낼 수 있다.
 * IP 헤더는 Vercel이 넣어 준다. 헤더가 없으면(프록시 없는 로컬 등) 모두 같은 방문자로 센다.
 */
async function visitorId(request: Request): Promise<string> {
  const ip =
    request.headers.get('x-real-ip') ??
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    'unknown';

  const bytes = new TextEncoder().encode(`${process.env.UPSTASH_REDIS_REST_TOKEN}|${ip}`);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest).slice(0, 12), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`timed out after ${ms}ms`)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      }
    );
  });
}
