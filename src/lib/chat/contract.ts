/**
 * 챗봇 위젯과 챗봇 API가 주고받는 형식. 양쪽이 함께 쓰는 유일한 파일이다.
 *
 * 같은 주소로 두 가지 요청을 보낸다. 본문의 모양으로 구분한다.
 *
 *   질문  POST <endpoint>, Content-Type: application/json, 본문 = ChatRequestBody
 *   응답  성공 → 200, text/plain 스트림. 답변 글자가 생성되는 대로 이어서 온다.
 *                헤더에 이 답변을 가리키는 표가 실려 온다 (CHAT_ANSWER_HEADER). 평가를 보낼 때 쓴다.
 *                요청이 청했으면(ChatRequestBody의 followUps) 답변 글자가 끝난 뒤에 덧붙임이 한 번 올 수 있다
 *                (CHAT_EXTRAS_SEPARATOR 한 글자 + JSON = ChatAnswerExtras). 청하지 않은 요청의 응답은 답변 글자뿐이다.
 *         실패 → 4xx/5xx, application/json, 본문 = ChatErrorBody
 *         사용 한도를 센 응답이면 성공이든 실패든 헤더에 방문자의 오늘 사용량이 실려 온다 (CHAT_USAGE_HEADERS)
 *
 *   평가  POST <endpoint>, Content-Type: application/json, 본문 = ChatFeedbackBody
 *   응답  성공 → 204 (본문 없음)
 *         실패 → 4xx/5xx, application/json, 본문 = ChatErrorBody
 *
 * 파일 위치
 *   src/lib/chat/         API. 이 폴더가 통째로 "나중에 다른 저장소·서버로 옮길 수 있는 부분"이다.
 *                         입구는 handler.ts의 handleChatRequest (웹 표준 Request → Response 함수) 하나다.
 *   src/components/Chat/  화면. 사이트에 남는 부분이다. 입구는 <ChatWidget endpoint="…" /> 하나다.
 *
 * API를 옮길 수 있게 지키는 규칙
 *   - 이 폴더(src/lib/chat) 안의 파일은 폴더 밖의 코드(`@/…`)와 `next/*`를 가져오지 않는다.
 *   - 화면은 이 폴더에서 이 파일만 가져온다. 나머지(handler.ts 등)는 서버 전용이다.
 *   - 사이트와 맞닿는 곳은 세 군데뿐이다: `src/app/api/chat/route.ts`(API 연결. 챗봇에 알려 줄 연구실 정보도 여기서 넘긴다),
 *     `src/app/layout.tsx`(위젯 배치), `src/lib/chatAdmin.ts`(관리자 화면이 대화 기록을 읽고 지운다).
 *
 * 옮길 때 할 일
 *   1. 이 폴더를 새 프로젝트로 복사하고, 그쪽 서버의 POST 경로에 handleChatRequest를 연결한다.
 *   2. 주소가 달라지므로 새 서버의 응답에 CORS 헤더를 붙인다 (지금은 같은 주소라 없다).
 *      사용량 헤더(CHAT_USAGE_HEADERS)와 답변 표 헤더(CHAT_ANSWER_HEADER)는 Access-Control-Expose-Headers에도 적어야
 *      위젯이 읽을 수 있다.
 *   3. layout.tsx의 <ChatWidget />에 endpoint="https://…"를 넘기고 `src/app/api/chat`을 지운다.
 *   4. 이 폴더에는 이 파일만 남기고 나머지를 지운다. 위젯이 이 파일을 계속 쓴다.
 */

/** 위젯이 기본으로 부르는 주소. next.config.mjs가 trailingSlash: true라서 끝에 `/`를 붙인다 (없으면 308로 한 번 돌아간다). */
export const DEFAULT_CHAT_ENDPOINT = '/api/chat/';

/**
 * 요청 한 건의 크기 제한. 서버가 검사하고, 위젯은 넘지 않게 잘라서 보낸다.
 * 대화가 길어지면 위젯이 오래된 메시지부터 빼고 보낸다 (`src/components/Chat/chatApi.ts`의 buildRequestMessages).
 */
export const CHAT_LIMITS = {
  /** 한 번에 보내는 메시지 수 (이전 대화 포함) */
  maxMessages: 16,
  /** 사용자가 입력하는 메시지 하나의 글자 수 */
  maxUserChars: 2000,
  /** 메시지 하나의 글자 수 (답변은 입력보다 길 수 있어 따로 둔다) */
  maxMessageChars: 8000,
  /** 메시지 전체의 글자 수 합 */
  maxTotalChars: 16000,
} as const;

/**
 * 방문자의 오늘 사용량. 서버가 응답 헤더(CHAT_USAGE_HEADERS)에 실어 보내고, 위젯이 대화창에 보여 준다.
 * 방금 받은 질문까지 센 값이다. 사용량만 따로 묻는 요청은 없다 (서버 요청과 Redis 명령을 늘리지 않기 위해서다).
 * 그래서 위젯은 첫 질문의 응답을 받기 전에는 이 값을 모른다.
 */
export interface ChatUsage {
  /** 방문자 한 명이 하루에 보낼 수 있는 질문 수 */
  limit: number;
  /** 오늘 더 보낼 수 있는 질문 수. 사이트 전체의 하루 한도가 먼저 닿으면 그만큼으로 줄어든다 */
  remaining: number;
}

/** ChatUsage를 실어 보내는 응답 헤더. 서버가 한도를 세지 못했으면(Redis를 쓸 수 없을 때) 붙지 않는다. */
export const CHAT_USAGE_HEADERS = { limit: 'X-RateLimit-Limit', remaining: 'X-RateLimit-Remaining' } as const;

/**
 * 답변 하나를 가리키는 표를 실어 보내는 응답 헤더. 답변 스트림을 여는 응답에만 붙는다.
 * 표는 서버가 만든 기록 id에 서명을 붙인 글자다 (`feedback.ts`). 위젯은 뜻을 모르는 채로 들고 있다가, 방문자가 그 답변을
 * 평가하면 ChatFeedbackBody에 그대로 넣어 돌려준다. 서버가 기록을 남기지 못하는 동안(Redis를 쓸 수 없을 때)에는 붙지 않는다.
 */
export const CHAT_ANSWER_HEADER = 'X-Chat-Answer';

/** 방문자가 답변에 남기는 평가: 도움이 됐다(up), 도움이 안 됐다(down) */
export type ChatRating = 'up' | 'down';

/**
 * 답변 하나에 대한 평가. 같은 답변에 다시 보내면 나중 것이 남는다.
 * 서버는 표를 만든 지 FEEDBACK_WINDOW_HOURS시간 안의 평가만 받는다.
 */
export interface ChatFeedbackBody {
  feedback: {
    /** 답변 응답의 CHAT_ANSWER_HEADER로 받은 표 */
    answer: string;
    /** null이면 남겼던 평가를 지운다 */
    rating: ChatRating | null;
  };
}

/** 답변을 받은 뒤 평가를 보낼 수 있는 시간. 지나면 서버가 받지 않는다 (invalid_request). */
export const FEEDBACK_WINDOW_HOURS = 24;

export type ChatRole = 'user' | 'assistant';

export interface ChatMessage {
  role: ChatRole;
  content: string;
  /**
   * 선택. 답변(assistant)에만 쓴다. 그 답변을 받을 때 함께 온 후속 질문(ChatAnswerExtras의 followUps)을 그대로 돌려준다.
   * 서버가 이미 제안한 질문을 다시 제안하지 않는 데 쓴다. 형식이 틀리면 없는 것으로 본다.
   */
  followUps?: string[];
}

/**
 * 방문자가 질문을 어떻게 보냈는지. 위젯이 질문마다 알려 주고 (ChatRequestBody의 source), 서버는 기록에 남기기만 한다 (`log.ts`).
 * 관리자 화면이 질문 옆에 보여 준다. 답변을 만드는 데는 쓰지 않는다.
 *   typed     입력칸에 직접 적어 보냄
 *   example   예시 질문(전구 버튼으로 펼치는 목록) 가운데 하나를 누름
 *   followUp  답변 아래의 후속 질문 버튼을 누름
 */
export type ChatQuestionSource = 'typed' | 'example' | 'followUp';

/** 서버가 받는 ChatQuestionSource 값 전부. 이 밖의 값은 없는 것으로 본다 */
export const CHAT_QUESTION_SOURCES: readonly ChatQuestionSource[] = ['typed', 'example', 'followUp'];

const KOREA_OFFSET_MS = 9 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * 시각이 속한 한국 날짜 ("2026-11-30"). 챗봇의 "하루"는 한국 시간 0시에 바뀐다 (한국은 서머타임이 없어 UTC+9로 고정).
 * 하루 사용 한도(`rateLimit.ts`), 대화 기록의 날짜(`log.ts`), 위젯이 적어 둔 사용량을 버리는 때(`useChat.ts`)가 모두 이 날짜를 쓴다.
 */
export const koreaDay = (at: number) => new Date(at + KOREA_OFFSET_MS).toISOString().slice(0, 10);

/** 한국 시간으로 다음 날 0시가 되는 시각 (ms) */
export const nextKoreaDayAt = (at: number) => (Math.floor((at + KOREA_OFFSET_MS) / DAY_MS) + 1) * DAY_MS - KOREA_OFFSET_MS;

/** 서버가 대화 기록(질문과 답변)을 보관하는 날 수. 지나면 자동으로 지워진다 (`log.ts`). */
export const CHAT_LOG_RETENTION_DAYS = 30;

/**
 * 마지막 메시지가 이번 질문(role: 'user')이고, 그 앞은 이전 대화다.
 * 서버는 답변을 만들 때 저장해 둔 대화를 쓰지 않는다. 그래서 위젯이 질문할 때마다 이전 대화를 함께 보낸다.
 * (질문과 답변을 기록으로 남기기는 한다. 관리자가 읽는 용도이고, 답변을 만드는 데는 쓰지 않는다.)
 */
export interface ChatRequestBody {
  messages: ChatMessage[];
  /**
   * 선택. 대화 하나를 가리키는 임의의 값 (영문·숫자 8~32자). 위젯이 새 대화마다 새로 만든다.
   * 기록에서 같은 대화의 질문들을 묶는 데만 쓴다. 형식이 틀리면 없는 것으로 본다.
   */
  conversation?: string;
  /**
   * 선택. true면 답변 뒤에 후속 질문 제안을 덧붙여 달라는 뜻이다 (ChatAnswerExtras).
   * 덧붙임을 읽을 줄 아는 쪽만 청한다. 청하지 않으면 응답은 답변 글자뿐이라, 그대로 화면에 찍는 쪽(이 칸이 생기기 전에
   * 열어 둔 위젯, curl)에 뜻 모를 글자가 보이지 않는다.
   */
  followUps?: boolean;
  /**
   * 선택. 방문자가 이번 질문(마지막 메시지)을 어떻게 보냈는지: 직접 입력, 예시 질문, 후속 질문 (ChatQuestionSource).
   * 기록에 남기는 데만 쓴다. 위젯이 알려 주는 대로 적는 값이라, API를 직접 부르는 쪽은 아무 값이나 넣을 수 있다.
   * 넣지 않았거나 형식이 틀리면 없는 것으로 본다 (기록에 칸을 만들지 않는다).
   */
  source?: ChatQuestionSource;
}

/**
 * 답변 스트림에서 답변 글자와 덧붙임을 가르는 글자 (U+001E, 화면에 보이지 않는 제어 문자).
 * 이 글자 앞이 답변이고, 뒤는 끝까지 JSON 한 덩이(ChatAnswerExtras)다. 서버는 답변 글자에서 이 글자를 빼고 보내므로
 * 스트림에 많아야 한 번 나온다.
 */
export const CHAT_EXTRAS_SEPARATOR = '\u001e';

/** 답변 뒤에 붙어 오는 덧붙임. 보낼 것이 없으면 구분 글자째로 오지 않는다. */
export interface ChatAnswerExtras {
  /**
   * 이어서 물어볼 만한 질문. 모델이 답변과 함께 만든다 (`followUps.ts`). 위젯이 답변 아래에 버튼으로 보여 준다.
   * 위젯은 다음 질문을 보낼 때 이 값을 그 답변의 ChatMessage에 실어 돌려준다 (같은 질문을 다시 제안받지 않기 위해서다).
   */
  followUps?: string[];
}

/** 후속 질문 제안의 크기. 서버가 이 안으로 추려서 보내고, 위젯도 받은 것을 같은 값으로 한 번 더 추린다. */
export const CHAT_FOLLOW_UPS = {
  /**
   * 답변 하나에 붙는 질문 수. 0이면 제안을 만들지 않는다 (모델에 청하지도 않는다).
   * 모델에는 가벼운 질문 하나와 연구실에 대한 진지한 질문 하나를 청한다. 그 규칙의 글은 `followUps.ts`에 있고,
   * 이 값을 바꾸면 그 글도 고친다.
   */
  count: 2,
  /** 질문 하나의 글자 수. 넘는 것은 버린다 (버튼에 담기에 길다) */
  maxChars: 80,
} as const;

/**
 * 실패 종류.
 *   invalid_request  요청 형식이 잘못됨 (400). 평가 요청에서는 표가 틀렸거나 평가할 수 있는 시간이 지났을 때도 이 값이다
 *   rate_limited     사용 한도를 넘음 (429, Retry-After 헤더에 남은 초)
 *   not_configured   서버에 API 키가 없음 (503). 평가 요청에서는 평가를 저장하지 못했다는 뜻이다 (Redis를 쓸 수 없음)
 *   upstream_error   모델 API 호출이 실패함 (502)
 */
export type ChatErrorCode = 'invalid_request' | 'rate_limited' | 'not_configured' | 'upstream_error';

export interface ChatErrorBody {
  error: {
    code: ChatErrorCode;
    /** 개발자가 읽는 설명. 화면에 보이는 문구는 위젯이 code로 고른다. */
    message: string;
  };
}
