import { Redis } from '@upstash/redis';

/**
 * 챗봇 API가 쓰는 Upstash Redis. 사용 한도(rateLimit.ts)와 대화 기록(log.ts)이 함께 쓴다. 서버 전용.
 * 조회수 집계와 같은 Redis이고, 키 앞머리로 구분한다.
 *
 * 환경변수 `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`이 없으면 getRedis()가 null을 돌려준다.
 * 그때는 한도를 세지 못하고 기록도 남지 않는다. 챗봇 자체는 동작한다.
 */

/**
 * 저장 키의 앞머리. 운영 데이터와 개발용 데이터(로컬 개발 서버 `next dev`가 쌓는 것)를 같은 Redis 안에 따로 둔다.
 * 개발 중에 보낸 질문이 운영 사이트의 한도를 깎거나 운영 기록에 섞이지 않게 하기 위해서다.
 */
export const KEY_PREFIXES = { production: 'chat', development: 'chat-dev' } as const;

/** 데이터의 종류: 운영(배포된 사이트가 쌓는 것) 또는 개발용 */
export type ChatDataset = keyof typeof KEY_PREFIXES;

/** 이 서버가 쌓는 쪽 */
export const CURRENT_DATASET: ChatDataset = process.env.NODE_ENV === 'development' ? 'development' : 'production';

let client: Redis | null | undefined;

/** Upstash 클라이언트. 환경변수가 없거나 형식이 잘못됐으면 null. */
export function getRedis(): Redis | null {
  if (client !== undefined) return client;

  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  try {
    client = url && token ? new Redis({ url, token }) : null;
  } catch {
    client = null;
  }
  if (!client) console.warn('[chatbot] Upstash Redis is not configured; rate limiting and chat logs are off.');
  return client;
}

/**
 * 방문자를 구분하는 값. IP에 서버만 아는 값(Redis 토큰)을 섞어 해시한다. IP 자체는 어디에도 저장하지 않는다.
 * 섞지 않으면 IPv4 주소 전체를 미리 해시해 보는 것만으로 원래 IP를 알아낼 수 있다.
 * IP 헤더는 Vercel이 넣어 준다. 헤더가 없으면(프록시 없는 로컬 등) 모두 같은 방문자가 된다.
 */
export async function visitorId(request: Request): Promise<string> {
  const ip =
    request.headers.get('x-real-ip') ??
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    'unknown';

  const bytes = new TextEncoder().encode(`${process.env.UPSTASH_REDIS_REST_TOKEN}|${ip}`);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest).slice(0, 12), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * 해시(key)의 한 칸(field)에 값을 쓰고, 그 칸이 seconds초 뒤에 저절로 지워지게 한다.
 *
 * 명령 하나(HSETEX)로 한다. 예전에는 쓰기(HSET)와 보관 기간(EXPIRE)을 따로 보내 둘이었다.
 * 보관 기간은 키가 아니라 칸마다 붙는다: 칸마다 쓴 때부터 seconds초이고, 마지막 칸이 지워지면 키도 사라진다.
 *
 * 저장소가 HSETEX를 모른다고 답하면 예전 방식으로 한 번 더 쓴다. 이 명령은 Redis에 나중에 들어온 것이라, 지원하지 않는
 * 저장소로 옮겼을 때 기록이 소리 없이 끊기지 않게 하기 위해서다. 그 밖의 실패(연결 끊김 등)는 그대로 던진다.
 */
export async function setHashFieldWithExpiry(redis: Redis, key: string, field: string, value: unknown, seconds: number): Promise<void> {
  try {
    await redis.hsetex(key, { expiration: { ex: seconds } }, { [field]: value });
  } catch (error) {
    if (!/unknown command/i.test(error instanceof Error ? error.message : String(error))) throw error;
    console.warn('[chatbot] HSETEX is not supported by this Redis; writing with HSET + EXPIRE instead.');
    await redis.pipeline().hset(key, { [field]: value }).expire(key, seconds).exec();
  }
}

/** promise가 ms 안에 끝나지 않으면 실패로 끝낸다. Redis가 느릴 때 요청이 같이 붙잡히지 않게 한다. */
export function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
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
