/**
 * 관리자 챗봇 화면(/admin/chatbot)의 서버 코드와 브라우저 코드가 함께 쓰는 타입과 상수.
 * 브라우저 쪽 컴포넌트가 가져다 쓰므로, 서버 전용 모듈(Redis, next/headers 등)을 여기서 import하면 안 된다.
 * (`import type`은 괜찮다. 타입만 가져오고 코드는 딸려 오지 않는다.)
 */

import type { ChatRating } from '@/lib/chat/contract';
import type { ChatLogEntry, ChatLogStatus } from '@/lib/chat/log';
import type { ChatDataset } from '@/lib/chat/store';

export type { ChatDataset, ChatLogEntry, ChatLogStatus, ChatRating };

/** 주소의 ?data= 값으로도 쓴다 */
export const CHAT_DATASETS: readonly ChatDataset[] = ['production', 'development'];

export function isChatDataset(value: unknown): value is ChatDataset {
  return value === 'production' || value === 'development';
}

/** 날짜 형식("2026-11-30")이고 실제로 있는 날짜인지. 주소의 ?day= 값과 삭제 요청을 확인할 때 쓴다 */
export function isLogDay(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value;
}

/** 기록 id의 형식 (`src/lib/chat/log.ts`의 newLogId가 만든다) */
export function isLogEntryId(value: unknown): value is string {
  return typeof value === 'string' && /^[a-z0-9]{1,16}-[a-z0-9]{1,16}$/.test(value);
}

/**
 * 기록이 속한 대화를 가리키는 값. 대화 id는 위젯이 만든 값이라, 방문자까지 같아야 같은 대화로 본다.
 * id가 없는 요청(위젯을 거치지 않음)은 한 건이 대화 하나다.
 */
export const conversationKeyOf = (entry: ChatLogEntry) =>
  entry.conversation ? `${entry.visitor}/${entry.conversation}` : `single/${entry.id}`;

export const DATASET_LABEL: Record<ChatDataset, string> = { production: '운영', development: '개발용' };

/** 답변이 정상으로 끝나지 않은 경우의 이름. 화면의 표시와 내보낸 파일이 같은 말을 쓴다 */
export const STATUS_LABEL: Record<Exclude<ChatLogStatus, 'ok'>, string> = {
  empty: '빈 답변',
  stopped: '중단됨',
  timeout: '시간 초과',
  upstream_error: '모델 호출 실패',
};

/** 방문자가 남긴 평가의 이름. 위젯의 버튼("도움이 됐어요", "도움이 안 됐어요")을 줄여 쓴다 */
export const RATING_LABEL: Record<ChatRating, string> = { up: '도움됨', down: '도움 안 됨' };

/** 전체 기록을 지우려면 확인 창에 이 문구를 직접 입력해야 한다. 하루치를 지울 때는 그 날짜를 입력한다 */
export const DELETE_ALL_CONFIRM_TEXT = '전체 삭제';

/** 한 번의 요청으로 지울 수 있는 기록 수 (대화 하나를 통째로 지울 때를 넉넉히 덮는다) */
export const DELETE_ENTRIES_MAX = 200;

/** 날짜 하나의 요약. 날짜는 한국 시간 기준이다 */
export interface ChatAdminDay {
  day: string;
  /** 기록으로 남아 있는 질문 수. 기록을 지우면 줄어든다 */
  questions: number;
  /** 그 질문들이 속한 대화 수. 화면의 대화 목록과 같은 기준으로 센다 (conversationKeyOf) */
  conversations: number;
  /** 그 질문들을 보낸 방문자 수 (IP 기준) */
  visitors: number;
}

export interface ChatAdminData {
  /** 이 기록이 운영 데이터인지 개발용 데이터인지 */
  dataset: ChatDataset;
  /** 오늘 (한국 날짜) */
  today: string;
  /** 보관 기간 안의 날짜들. 최근 날짜가 앞 */
  days: ChatAdminDay[];
  /** 지금 펼쳐 보는 날짜 */
  day: string;
  /** 그 날짜의 기록. 시간순 (오래된 것이 앞) */
  entries: ChatLogEntry[];
  /** 그 날짜의 기록에 방문자가 남긴 평가. 기록 id → 평가. 평가가 없는 기록은 들어 있지 않다 */
  ratings: Record<string, ChatRating>;
  /** 사이트 전체 하루 한도에서 오늘 지금까지 쓴 건수. 거절된 요청도 포함한다 (한국 날짜 기준이라 0시에 0이 된다) */
  usedToday: number;
}

/** 지금 접속한 서버의 챗봇 설정. 비밀 값(API 키)은 넣지 않고, 있는지만 알린다 */
export interface ChatAdminSettings {
  hasApiKey: boolean;
  model: string;
  /** 모델 API 서버의 호스트 (예: api.openai.com) */
  host: string;
  reasoningEffort: string | null;
  limits: { perVisitorPerMinute: number; perVisitorPerDay: number; totalPerDay: number };
  retentionDays: number;
}

export type ChatAdminResult = { ok: true; message: string } | { ok: false; message: string };

/** 남아 있는 기록 전부를 내보낸 결과 (날짜 표 위의 "추출"). 성공하면 브라우저가 text를 filename이라는 파일로 내려받는다 (`src/lib/chatExport.ts`) */
export type ChatExportResult = { ok: true; message: string; filename: string; text: string } | { ok: false; message: string };
