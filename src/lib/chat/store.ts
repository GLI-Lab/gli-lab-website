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
