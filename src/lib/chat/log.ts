import { CHAT_LIMITS, CHAT_LOG_RETENTION_DAYS, koreaDay, type ChatQuestionSource } from './contract';
import { CURRENT_DATASET, getRedis, KEY_PREFIXES, setHashFieldWithExpiry, withTimeout, type ChatDataset } from './store';

/**
 * 대화 기록. 방문자의 질문과 챗봇의 답변을 Upstash Redis에 남긴다. 서버 전용.
 * 읽고 지우는 일은 관리자 화면(/admin/chatbot, `src/lib/chatAdmin.ts`)이 한다. 답변을 만드는 데는 쓰지 않는다.
 *
 * 무엇을 남기나
 *   - 사용 한도를 통과해 모델을 부른 질문은 한 건씩 남긴다 (ChatLogEntry). 모델 호출이 실패한 경우도 포함한다.
 *   - 한도에 걸려 거절한 요청은 남기지 않는다 (내용도, 횟수도). 거절은 한도 없이 쌓일 수 있어서, 남기면
 *     요청을 쏟아붓는 것만으로 저장소를 채우고 Redis 명령을 쓰게 할 수 있기 때문이다.
 *     (2026-12 초까지는 횟수를 `<prefix>:limited:<날짜>`에 셌다. 그때 쌓인 키는 마지막으로 쓴 때부터 보관 기간이 지나면 저절로 지워진다.)
 *   - 형식이 틀린 요청과 API 키가 없어 거절한 요청은 남기지 않는다.
 *   - IP는 남기지 않는다. 방문자는 한도를 셀 때와 같은 해시 값으로만 구분한다 (store.ts).
 *   - 대략의 위치(나라, 지역, 도시, 우편번호)는 남긴다. 호스팅(Vercel)이 IP로 추정해 요청 헤더에 넣어 주는 값이고,
 *     로컬 개발 서버에는 그 헤더가 없어서, 화면 확인용 표본("KR, 11, localhost")이 대신 들어간다.
 *   - 방문자가 질문을 어떻게 보냈는지(직접 입력, 예시 질문, 후속 질문)는 위젯이 알려 준 대로 남긴다 (ChatLogEntry의 source).
 *
 * 저장 형태 (날짜는 한국 시간 기준. 관리자가 "어제의 대화"를 한국 날짜로 찾기 때문이다)
 *   - `<prefix>:log:<날짜>`      해시. 필드 = 기록 id, 값 = ChatLogEntry. 한 건만 골라 지울 수 있게 해시로 둔다.
 *   - 기록은 한 건마다 쓴 때부터 CHAT_LOG_RETENTION_DAYS일이 지나면 자동으로 지워진다 (보관 기간이 칸마다 붙는다. store.ts의
 *     setHashFieldWithExpiry).
 *   - 방문자가 답변에 남긴 평가는 같은 날짜의 다른 키(`<prefix>:feedback:<날짜>`)에 따로 쌓인다 (feedback.ts).
 *   - prefix는 사용 한도와 같다: 로컬 개발 서버면 `chat-dev`, 그 밖에는 `chat`.
 *
 * 크기: 하루 전체 한도(RATE_LIMITS.totalPerDay)가 하루에 남는 기록 수의 상한이기도 하다.
 * 기록 한 건은 보통 1KB 안팎이고, 질문과 답변이 모두 한도까지 찬 한글이면 15KB쯤 된다.
 * 하루 한도를 매일 꽉 채우는 날이 한 달 이어지면 200MB를 넘는다 (Upstash 무료 저장 한도는 250MB).
 * 그런 일은 관리자 화면의 사용량에 먼저 드러나므로, 그때 기록을 지우거나 보관 기간을 줄인다.
 *
 * 이 파일의 함수는 예외를 던지지 않는다. 기록이 실패해도 답변은 그대로 나가야 하기 때문이다.
 */

/**
 * 질문 한 건이 어떻게 끝났는지.
 *   ok              답변을 끝까지 보냄
 *   empty           모델이 글자를 하나도 내지 않고 끝냄 (출력 한도를 추론에 다 쓴 경우 등)
 *   stopped         방문자가 멈춤 버튼을 눌렀거나 창을 닫음. answer에는 그때까지 보낸 부분이 들어 있다
 *   timeout         UPSTREAM_TIMEOUT_MS를 넘겨 서버가 끊음
 *   upstream_error  모델 API가 답변을 시작하지 못함 (키·모델 이름이 틀림, 요금 한도 초과 등). upstream에 HTTP 상태
 */
export type ChatLogStatus = 'ok' | 'empty' | 'stopped' | 'timeout' | 'upstream_error';

export interface ChatLogEntry {
  /** 기록을 가리키는 값 (삭제 요청에 쓴다) */
  id: string;
  /** 질문이 도착한 시각 (ms) */
  at: number;
  /** 방문자를 구분하는 해시 값. 같은 IP면 날짜가 달라도 같다 */
  visitor: string;
  /** 위젯이 대화마다 만드는 임의의 값. 위젯을 거치지 않은 요청이면 빈 문자열 */
  conversation: string;
  /** 질문할 때 보고 있던 페이지의 경로 (Referer 헤더에서 읽는다). 알 수 없으면 빈 문자열 */
  page: string;
  /** 대략의 위치 (readPlace). 위치를 남기기 전의 기록에는 없다 */
  place?: ChatLogPlace;
  /**
   * 방문자가 질문을 어떻게 보냈는지: 직접 입력, 예시 질문, 후속 질문 (contract.ts의 ChatQuestionSource).
   * 위젯이 요청에 적어 보낸 값이고, 서버는 확인하지 않고 그대로 남긴다.
   * 없는 기록: 이 칸을 남기기 전(2026-12 초까지)의 기록, 위젯을 거치지 않은 요청, 이 칸이 생기기 전에 열어 둔 탭의 위젯이 보낸 질문.
   */
  source?: ChatQuestionSource;
  model: string;
  status: ChatLogStatus;
  /** status가 'upstream_error'일 때 모델 API가 돌려준 HTTP 상태. 연결 자체가 안 됐으면 0 */
  upstream?: number;
  question: string;
  answer: string;
  /** 모델에 보낸 글자 수 (이전 대화 + 이번 질문). 지시문은 빼고 센다 */
  inputChars: number;
  /** 첫 글자가 나올 때까지 걸린 시간 (ms). 글자가 하나도 나오지 않았으면 null */
  firstMs: number | null;
  /** 끝날 때까지 걸린 시간 (ms) */
  ms: number;
}

/**
 * 방문자의 대략의 위치. IP로 추정한 값이라 틀릴 수 있다 (휴대폰 데이터는 통신사 기준이라 도시가 어긋나기도 한다).
 * 알 수 없는 칸은 빈 문자열이다.
 */
export interface ChatLogPlace {
  /** 나라. 두 글자 코드 (예: KR) */
  country: string;
  /** 나라 안의 지역. ISO 3166-2의 뒷부분 (예: 서울은 11) */
  region: string;
  /** 도시 이름. IP 대역에 따라 시 이름일 때도, 구 이름일 때도 있다 (예: Seoul, Gwangjin-gu) */
  city: string;
  /** 우편번호 (예: 05029) */
  postal: string;
}

/**
 * 요청 헤더에서 대략의 위치를 읽는다. Vercel이 붙이는 `x-vercel-ip-*` 헤더를 쓴다.
 * 헤더가 하나도 없으면 undefined (기록에 칸을 만들지 않는다). 로컬 개발 서버에서만 표본 값을 대신 돌려준다.
 * 다른 호스팅으로 옮기면 그쪽이 주는 헤더 이름으로 바꾼다.
 */
export function readPlace(request: Request): ChatLogPlace | undefined {
  const read = (name: string, maxLength: number) => {
    const raw = request.headers.get(name)?.trim() ?? '';
    let value = raw;
    try {
      // 도시 이름은 영문이 아닌 글자가 %XX로 실려 온다 (예: S%C3%A3o%20Paulo).
      value = decodeURIComponent(raw);
    } catch {
      // 풀 수 없는 값이면 온 그대로 둔다.
    }
    // 화면에 그대로 보여 줄 값이라 줄바꿈 같은 제어 문자는 빼고, 길이를 묶는다.
    return value.replace(/[\u0000-\u001f\u007f]/g, '').slice(0, maxLength);
  };
  const place: ChatLogPlace = {
    country: read('x-vercel-ip-country', 8),
    region: read('x-vercel-ip-country-region', 16),
    city: read('x-vercel-ip-city', 80),
    postal: read('x-vercel-ip-postal-code', 16),
  };
  if (place.country || place.region || place.city || place.postal) return place;
  // 로컬 개발 서버에는 위치 헤더가 없다. 관리자 화면에서 위치 표시를 확인할 수 있게 표본 값을 남긴다.
  // 도시가 localhost라 실제 값과 구분되고, 개발용 데이터에만 쌓인다.
  return CURRENT_DATASET === 'development' ? DEV_SAMPLE_PLACE : undefined;
}

/** 로컬 개발 서버에서 위치 헤더가 없을 때 대신 남기는 표본 */
const DEV_SAMPLE_PLACE: ChatLogPlace = { country: 'KR', region: '11', city: 'localhost', postal: '' };

/** 기록을 쓴 뒤 남아 있는 시간(초). 답변 평가(feedback.ts)도 같은 기간을 쓴다 */
export const RETENTION_SECONDS = 60 * 60 * 24 * CHAT_LOG_RETENTION_DAYS;

/** 기록을 쓸 때 Redis를 이 시간 넘게 기다리지 않는다. 답변을 다 보낸 뒤의 일이라 방문자는 기다리지 않는다. */
const WRITE_TIMEOUT_MS = 3000;

/** 시각이 속한 한국 날짜 ("2026-11-30"). 기록이 쌓이는 키의 날짜다. 하루 한도를 세는 날짜와 같다 (contract.ts) */
export const logDay = koreaDay;

export const logKey = (dataset: ChatDataset, day: string) => `${KEY_PREFIXES[dataset]}:log:${day}`;

/** id 뒤쪽에 들어가는 표시(대화, 방문자) 하나와 임의의 글자의 길이 (36진수 글자 수) */
const TAG_LENGTH = 6;
const RANDOM_LENGTH = 4;
/** 표시 하나가 가질 수 있는 값의 수 (36의 6제곱, 약 21억) */
const TAG_SPACE = 36 ** TAG_LENGTH;

/**
 * 새 기록의 id: `<시각을 36진수로>-<대화 표시 6자><방문자 표시 6자><임의의 글자 4자>`.
 * 시각이 앞에 있어서 글자순으로 늘어놓으면 시간순이 된다.
 *
 * 대화 표시는 같은 방문자의 같은 대화면 같은 값이고, 방문자 표시는 같은 방문자면 같은 값이다.
 * 그래서 관리자 화면은 날짜의 id들만 읽어도 (HKEYS. 질문과 답변은 읽지 않는다) 그날의 질문 수, 대화 수, 방문자 수를 함께 센다
 * (logTagsOf, `src/lib/chatAdmin.ts`). 이 수들을 따로 세어 두면 질문마다 Redis 명령이 더 든다.
 * 대화 id가 없는 요청(위젯을 거치지 않음)은 한 건이 대화 하나이므로, 건마다 다른 대화 표시를 받는다.
 * 표시는 값을 약 21억 가지로 줄인 것이다. 같은 날 서로 다른 둘이 겹칠 일은 없다고 봐도 된다 (500개 가운데 겹칠 확률이 0.006%쯤).
 * @param visitor 방문자 해시 (store.ts의 visitorId)
 * @param conversation 위젯이 대화마다 만드는 값. 없으면 빈 문자열
 */
export function newLogId(at: number, visitor: string, conversation: string): string {
  const random = Math.random().toString(36).slice(2, 2 + RANDOM_LENGTH).padEnd(RANDOM_LENGTH, '0');
  const conversationTag = tagOf(conversation ? `${visitor}/${conversation}` : `single/${at}/${Math.random()}`);
  return `${at.toString(36)}-${conversationTag}${tagOf(visitor)}${random}`;
}

/** 글을 36진수 6자로 줄인다 (FNV-1a). 비밀을 지키는 용도가 아니라 같은 대화, 같은 방문자를 알아보는 표시다 */
function tagOf(text: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index++) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return ((hash >>> 0) % TAG_SPACE).toString(36).padStart(TAG_LENGTH, '0');
}

/**
 * 기록 id에서 대화 표시와 방문자 표시를 읽는다. 표시를 넣기 전의 id(2026-12 초까지. 뒤쪽이 더 짧다)면 null이다.
 * 그런 기록은 보관 기간이 지나면 모두 사라진다.
 */
export function logTagsOf(id: string): { conversation: string; visitor: string } | null {
  const tail = id.slice(id.indexOf('-') + 1);
  if (tail.length !== TAG_LENGTH * 2 + RANDOM_LENGTH) return null;
  return { conversation: tail.slice(0, TAG_LENGTH), visitor: tail.slice(TAG_LENGTH, TAG_LENGTH * 2) };
}

/** 기록 한 건을 남긴다. 저장소가 없거나 실패하면 조용히 넘어간다. */
export async function writeChatLog(entry: ChatLogEntry): Promise<void> {
  const redis = getRedis();
  if (!redis) return;
  try {
    const key = logKey(CURRENT_DATASET, logDay(entry.at));
    const stored: ChatLogEntry = { ...entry, answer: entry.answer.slice(0, CHAT_LIMITS.maxMessageChars) };
    await withTimeout(setHashFieldWithExpiry(redis, key, entry.id, stored, RETENTION_SECONDS), WRITE_TIMEOUT_MS);
  } catch (error) {
    console.warn('[chatbot] failed to write the chat log:', error);
  }
}

export interface RecordedAnswer {
  /** 모은 답변 글자. 중간에 끊겼으면 그때까지 보낸 부분 */
  text: string;
  /** 첫 글자를 보낸 시각 (ms). 글자가 하나도 나오지 않았으면 null */
  firstAt: number | null;
}

/**
 * 답변 스트림을 그대로 흘려보내면서 글자를 모으고, 스트림이 끝나면 save를 한 번 부른다.
 *
 * 끝나는 경우는 셋이다: 답변이 다 나옴, 읽는 쪽이 그만 읽음(cancel), signal이 끊김(방문자가 나감 또는 시간 초과).
 * 셋 중 먼저 일어난 것에서 한 번만 부른다. signal도 보는 이유는, 연결이 끊긴 뒤에는 스트림을 더 읽어 주는 쪽이 없어서
 * 스트림만 봐서는 끝난 줄 모를 수 있기 때문이다.
 *
 * @returns stream: 방문자에게 보낼 스트림. done: save까지 끝나면 풀리는 Promise (실패하지 않는다).
 *          답변을 다 보낸 뒤에야 기록을 쓰므로, 방문자는 기록을 기다리지 않는다.
 */
export function recordAnswer(
  source: ReadableStream<Uint8Array>,
  signal: AbortSignal,
  save: (answer: RecordedAnswer) => Promise<void>
): { stream: ReadableStream<Uint8Array>; done: Promise<void> } {
  const reader = source.getReader();
  const decoder = new TextDecoder();
  let text = '';
  let firstAt: number | null = null;
  let ended = false;

  let settle!: () => void;
  const done = new Promise<void>((resolve) => {
    settle = resolve;
  });

  const end = () => {
    if (ended) return;
    ended = true;
    signal.removeEventListener('abort', end);
    save({ text: text + decoder.decode(), firstAt }).then(settle, settle);
  };

  if (signal.aborted) end();
  else signal.addEventListener('abort', end, { once: true });

  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const { value, done: finished } = await reader.read();
        if (finished) {
          controller.close();
          end();
          return;
        }
        if (!ended) {
          firstAt ??= Date.now();
          // stream: true — 한글 한 글자(3바이트)가 조각 경계에서 잘려 와도 다음 조각과 이어 붙여 해석한다.
          text += decoder.decode(value, { stream: true });
        }
        controller.enqueue(value);
      } catch (error) {
        end();
        controller.error(error);
      }
    },
    cancel(reason) {
      end();
      return reader.cancel(reason).catch(() => {});
    },
  });

  return { stream, done };
}
