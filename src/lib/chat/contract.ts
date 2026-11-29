/**
 * 챗봇 위젯과 챗봇 API가 주고받는 형식. 양쪽이 함께 쓰는 유일한 파일이다.
 *
 *   요청  POST <endpoint>, Content-Type: application/json, 본문 = ChatRequestBody
 *   응답  성공 → 200, text/plain 스트림. 답변 글자가 생성되는 대로 이어서 온다.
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
 *   - 사이트와 맞닿는 곳은 두 군데뿐이다: `src/app/api/chat/route.ts`(API 연결), `src/app/layout.tsx`(위젯 배치).
 *
 * 옮길 때 할 일
 *   1. 이 폴더를 새 프로젝트로 복사하고, 그쪽 서버의 POST 경로에 handleChatRequest를 연결한다.
 *   2. 주소가 달라지므로 새 서버의 응답에 CORS 헤더를 붙인다 (지금은 같은 주소라 없다).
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

export type ChatRole = 'user' | 'assistant';

export interface ChatMessage {
  role: ChatRole;
  content: string;
}

/** 마지막 메시지가 이번 질문(role: 'user')이고, 그 앞은 이전 대화다. 서버는 대화를 저장하지 않는다. */
export interface ChatRequestBody {
  messages: ChatMessage[];
}

/**
 * 실패 종류.
 *   invalid_request  요청 형식이 잘못됨 (400)
 *   rate_limited     사용 한도를 넘음 (429, Retry-After 헤더에 남은 초)
 *   not_configured   서버에 API 키가 없음 (503)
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
