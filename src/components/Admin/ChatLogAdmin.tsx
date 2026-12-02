'use client';

import Link from 'next/link';
import { useMemo, useState, useTransition } from 'react';
import { IoChevronDown, IoChevronForward, IoFunnel, IoThumbsDown, IoThumbsUp } from 'react-icons/io5';

import {
  deleteAllChatLogsAction,
  deleteChatLogDayAction,
  deleteChatLogEntriesAction,
} from '@/app/admin/chatbot/actions';
import { BUTTON_DANGER, ConfirmDialog } from '@/components/Admin/ConfirmDialog';
import {
  CHAT_DATASETS,
  DELETE_ALL_CONFIRM_TEXT,
  DELETE_ENTRIES_MAX,
  type ChatAdminData,
  type ChatAdminDay,
  type ChatAdminResult,
  type ChatAdminSettings,
  type ChatDataset,
  type ChatLogEntry,
  type ChatLogStatus,
  type ChatRating,
} from '@/lib/chatAdminShared';

/**
 * 관리자 챗봇 화면의 본문 (/admin/chatbot). 날짜를 골라 그날의 질문과 답변을 대화 단위로 읽고, 지운다.
 * 데이터는 page(서버)가 넘겨 주고, 지우는 일은 서버 액션(`app/admin/chatbot/actions.ts`)이 한다.
 * 액션이 성공하면 page가 다시 그려져 새 목록이 props로 들어온다.
 *
 * 운영 기록과 개발용 기록 중 하나를 골라 본다 (주소의 ?data=). 날짜도 주소에 있다 (?day=). 삭제는 지금 고른 쪽에만 적용된다.
 *
 * 삭제는 되돌릴 수 없어서 모두 확인 창을 거친다. 하루치와 전체는 확인 문구를 직접 입력해야 실행된다
 * (하루치는 그 날짜, 전체는 "전체 삭제". 같은 문구를 서버에서도 다시 확인한다).
 *
 * 목록에는 기록 한 건이 한 줄이다: 질문이 도착한 시각, 질문, (정상으로 끝나지 않았으면) 표시, 삭제.
 * 질문을 누르면 그 아래에 답변이 펼쳐지고, 다시 누르면 접힌다 (질문 앞의 화살표).
 *   - 답변 앞의 시각은 답변이 나오기 시작한 때다. 답변 아래에 부가 정보(첫 글자까지 걸린 시간, 전체 시간, 페이지, 모델)가 한 줄 붙는다.
 *   - 같은 부가 정보가 질문의 시각에 마우스를 올려도 뜬다. 터치 화면에는 올리는 동작이 없으므로 펼쳐서 본다.
 *   - 답변이 없는 기록(실패 등)도 펼칠 수 있고, 그때는 부가 정보만 나온다.
 * 검색어가 답변에 들어 있으면 그 답변은 처음부터 펼쳐 둔다 (왜 걸렸는지 보이도록).
 *
 * 방문자가 답변에 남긴 평가(위젯의 "도움이 됐어요 / 안 됐어요")는 질문 옆에 표시로 붙는다. 그날의 평가 수는 요약 줄에 있고,
 * "도움 안 됨만"으로 걸러 볼 수 있다. 평가는 기록과 함께 지워진다.
 *
 * 걸러 보기(실패만, 도움 안 됨만, 검색어, 방문자)는 대화 단위로 적용한다. 조건에 맞는 질문이 하나라도 있으면 그 대화를 통째로 보여 준다.
 * 실패했거나 나쁜 평가를 받은 답변을 읽을 때 앞뒤 질문이 같이 보여야 하기 때문이다.
 */

type StatusFilter = 'all' | 'failed' | 'down';

type Dialog =
  | { type: 'entries'; target: 'entry' | 'conversation'; entries: ChatLogEntry[] }
  | { type: 'day' }
  | { type: 'all' };

interface ChatLogAdminProps {
  data: ChatAdminData;
  /** 지금 접속한 서버의 챗봇 설정 */
  settings: ChatAdminSettings;
}

interface Conversation {
  key: string;
  visitor: string;
  /** 시간순 */
  entries: ChatLogEntry[];
}

/** 대화 목록 안의 삭제 버튼. 목록을 촘촘하게 보이려고 공용 버튼(BUTTON_DANGER)보다 작게 둔다 */
const LIST_DELETE_BUTTON =
  'px-2 py-0.5 rounded-md border border-red-300 text-[13px] leading-4 text-red-700 transition-colors hover:bg-red-50 disabled:opacity-40 disabled:cursor-not-allowed';

const DATASET_LABEL: Record<ChatDataset, string> = { production: '운영', development: '개발용' };

/** 답변이 정상으로 끝나지 않은 경우의 표시. 방문자가 멈춘 것은 실패로 보지 않고 회색으로만 알린다 */
const STATUS_LABEL: Record<Exclude<ChatLogStatus, 'ok'>, string> = {
  empty: '빈 답변',
  stopped: '중단됨',
  timeout: '시간 초과',
  upstream_error: '모델 호출 실패',
};

const isFailed = (entry: ChatLogEntry) => entry.status !== 'ok' && entry.status !== 'stopped';

const STATUS_FILTERS: { value: StatusFilter; label: string }[] = [
  { value: 'all', label: '전체' },
  { value: 'failed', label: '실패만' },
  { value: 'down', label: '도움 안 됨만' },
];

/** 방문자가 남긴 평가의 이름. 위젯의 버튼("도움이 됐어요", "도움이 안 됐어요")을 줄여 쓴다 */
const RATING_LABEL: Record<ChatRating, string> = { up: '도움됨', down: '도움 안 됨' };

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
const pad = (value: number) => String(value).padStart(2, '0');

const formatCount = (count: number) => count.toLocaleString('en-US');

/**
 * 날짜("2026-11-30")를 "2026.11.30 (월)"처럼 적는다.
 * Intl이나 toLocaleString을 쓰지 않는다. 서버(Node)와 브라우저의 표기가 조금만 달라도 hydration 경고가 나기 때문이다.
 */
function formatDay(day: string): string {
  const weekday = WEEKDAYS[new Date(`${day}T00:00:00Z`).getUTCDay()];
  return `${day.replaceAll('-', '.')} (${weekday})`;
}

/** 시각을 한국 시간으로 "08:59:07"처럼 적는다 */
function formatClock(at: number): string {
  const kst = new Date(at + KST_OFFSET_MS);
  return `${pad(kst.getUTCHours())}:${pad(kst.getUTCMinutes())}:${pad(kst.getUTCSeconds())}`;
}

const formatSeconds = (ms: number) => `${(ms / 1000).toFixed(1)}초`;

/** 기록 한 건의 부가 정보 한 줄: 첫 글자까지 걸린 시간, 전체 시간, 질문할 때 보던 페이지, 모델, (있으면) 방문자의 평가 */
function describeEntry(entry: ChatLogEntry, rating: ChatRating | undefined): string {
  return [
    entry.firstMs != null && `첫 글자까지 ${formatSeconds(entry.firstMs)}`,
    `전체 ${formatSeconds(entry.ms)}`,
    entry.page && `페이지 ${entry.page}`,
    entry.model,
    rating && `방문자 평가 ${RATING_LABEL[rating]}`,
  ]
    .filter(Boolean)
    .join(' · ');
}

/** 한국의 지역 코드(ISO 3166-2:KR의 뒷부분) → 이름. 숫자만으로는 알아보기 어려워서 풀어 쓴다. 다른 나라는 코드를 그대로 보여 준다 */
const KOREA_REGIONS: Record<string, string> = {
  '11': '서울', '26': '부산', '27': '대구', '28': '인천', '29': '광주', '30': '대전', '31': '울산', '50': '세종',
  '41': '경기', '42': '강원', '43': '충북', '44': '충남', '45': '전북', '46': '전남', '47': '경북', '48': '경남', '49': '제주',
};

/** 대화 머리줄에 보여 줄 위치: "나라 · 지역 · 도시". 값이 없는 칸은 건너뛴다. 위치가 없는 기록이면 빈 문자열 */
function describePlace(entry: ChatLogEntry | undefined): string {
  const place = entry?.place;
  if (!place) return '';
  const region = place.country === 'KR' ? (KOREA_REGIONS[place.region] ?? place.region) : place.region;
  return [place.country, region, place.city].filter(Boolean).join(' · ');
}

/** 방문자 해시의 앞부분. 화면에서 방문자를 구분하는 이름으로 쓴다 */
const shortVisitor = (visitor: string) => visitor.slice(0, 6) || '알 수 없음';

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

const limitedTotal = (day: ChatAdminDay) => day.limited.minute + day.limited.day + day.limited.total;

/**
 * 기록을 대화 단위로 묶는다. 최근에 질문이 있었던 대화가 앞에 온다.
 * 대화 id는 위젯이 만든 값이라, 방문자까지 같아야 같은 대화로 본다. id가 없는 요청(위젯을 거치지 않음)은 한 건이 대화 하나다.
 */
function groupConversations(entries: ChatLogEntry[]): Conversation[] {
  const groups = new Map<string, Conversation>();
  for (const entry of entries) {
    const key = entry.conversation ? `${entry.visitor}/${entry.conversation}` : `single/${entry.id}`;
    const group = groups.get(key);
    if (group) group.entries.push(entry);
    else groups.set(key, { key, visitor: entry.visitor, entries: [entry] });
  }
  const lastAt = (group: Conversation) => group.entries[group.entries.length - 1].at;
  return [...groups.values()].sort((a, b) => lastAt(b) - lastAt(a));
}

export function ChatLogAdmin({ data, settings }: ChatLogAdminProps) {
  const { dataset, day, days, entries, ratings, today, usedToday } = data;

  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [query, setQuery] = useState('');
  const [visitorFilter, setVisitorFilter] = useState<string | null>(null);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [notice, setNotice] = useState<ChatAdminResult | null>(null);
  /** 기록 id → 답변을 펼쳤는지. 사용자가 질문을 눌러 바꾼 것만 들어 있고, 없는 기록은 기본 상태를 따른다. 검색어가 바뀌면 비운다 */
  const [answerToggles, setAnswerToggles] = useState<Record<string, boolean>>({});
  const [isPending, startTransition] = useTransition();

  const conversations = useMemo(() => groupConversations(entries), [entries]);

  const needle = query.trim().toLowerCase();

  /** 답변을 펼쳐 보일지. 누른 적이 없으면 접혀 있고, 검색어가 답변에 들어 있을 때만 펼쳐 둔다 */
  const isAnswerOpen = (entry: ChatLogEntry) =>
    answerToggles[entry.id] ?? (needle !== '' && entry.answer.toLowerCase().includes(needle));

  const toggleAnswer = (entry: ChatLogEntry) =>
    setAnswerToggles((current) => ({ ...current, [entry.id]: !isAnswerOpen(entry) }));

  const visibleConversations = useMemo(() => {
    return conversations.filter((conversation) => {
      if (visitorFilter != null && conversation.visitor !== visitorFilter) return false;
      return conversation.entries.some(
        (entry) =>
          (statusFilter === 'all' || (statusFilter === 'failed' ? isFailed(entry) : ratings[entry.id] === 'down')) &&
          (needle === '' || entry.question.toLowerCase().includes(needle) || entry.answer.toLowerCase().includes(needle))
      );
    });
  }, [conversations, statusFilter, needle, visitorFilter, ratings]);

  const summary = useMemo(
    () => ({
      visitors: new Set(entries.map((entry) => entry.visitor)).size,
      failed: entries.filter(isFailed).length,
      stopped: entries.filter((entry) => entry.status === 'stopped').length,
      firstMs: median(entries.flatMap((entry) => (entry.firstMs == null ? [] : [entry.firstMs]))),
      ratedUp: entries.filter((entry) => ratings[entry.id] === 'up').length,
      ratedDown: entries.filter((entry) => ratings[entry.id] === 'down').length,
    }),
    [entries, ratings]
  );

  const selectedDay = days.find((item) => item.day === day);
  const selectedLimited = selectedDay?.limited ?? { minute: 0, day: 0, total: 0 };
  const selectedLimitedTotal = selectedLimited.minute + selectedLimited.day + selectedLimited.total;
  // 표에는 기록이나 거절이 있는 날만 둔다. 오늘과 지금 펼친 날은 비어 있어도 둔다.
  const listedDays = days.filter(
    (item) => item.questions > 0 || limitedTotal(item) > 0 || item.day === today || item.day === day
  );
  const totalQuestions = days.reduce((sum, item) => sum + item.questions, 0);
  const totalLimited = days.reduce((sum, item) => sum + limitedTotal(item), 0);
  const daysWithData = days.filter((item) => item.questions > 0 || limitedTotal(item) > 0).length;
  const limitReached = usedToday >= settings.limits.totalPerDay;

  /** 서버 액션을 실행하고 결과를 알린다. 성공하면 열려 있던 확인 창을 닫는다 */
  const run = (action: () => Promise<ChatAdminResult>) => {
    startTransition(async () => {
      try {
        const result = await action();
        setNotice(result);
        if (result.ok) setDialog(null);
      } catch {
        setNotice({ ok: false, message: '요청이 거부되었거나 실패했습니다. 페이지를 새로 고쳐 다시 로그인한 뒤 시도하세요.' });
      }
    });
  };

  const hrefFor = (nextDataset: ChatDataset, nextDay?: string) =>
    `/admin/chatbot/?data=${nextDataset}${nextDay ? `&day=${nextDay}` : ''}`;

  const datasetWarning = (
    <p className={`mt-2 ${dataset === 'production' ? 'text-red-700' : 'text-gray-600'}`}>
      {dataset === 'production'
        ? '운영 데이터입니다. 실제 방문자의 대화 기록이 지워집니다.'
        : '개발용 데이터입니다. 실제 방문자의 대화 기록은 그대로입니다.'}
    </p>
  );

  const statusBadge = (entry: ChatLogEntry) => {
    if (entry.status === 'ok') return null;
    const detail =
      entry.status === 'upstream_error' && entry.upstream != null
        ? entry.upstream === 0
          ? ' (연결 실패)'
          : ` (HTTP ${entry.upstream})`
        : '';
    return (
      <span
        className={`px-1.5 py-0.5 rounded text-[12px] font-medium ${
          isFailed(entry) ? 'bg-red-50 text-red-700' : 'bg-gray-100 text-gray-600'
        }`}
      >
        {STATUS_LABEL[entry.status]}
        {detail}
      </span>
    );
  };

  /** 방문자가 그 답변에 남긴 평가의 표시. 남기지 않았으면 없다 */
  const ratingBadge = (entry: ChatLogEntry) => {
    const rating = ratings[entry.id];
    if (!rating) return null;
    return (
      <span
        title={`방문자가 이 답변을 "${RATING_LABEL[rating]}"으로 평가했습니다.`}
        className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[12px] font-medium ${
          rating === 'up' ? 'bg-green-50 text-green-700' : 'bg-amber-50 text-amber-800'
        }`}
      >
        {rating === 'up' ? <IoThumbsUp aria-hidden="true" size={11} /> : <IoThumbsDown aria-hidden="true" size={11} />}
        {RATING_LABEL[rating]}
      </span>
    );
  };

  return (
    <div className="max-w-screen-xl mx-auto px-4 pt-10 text-[15px]">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 mb-6">
        <h1 className="text-[26px] font-medium tracking-tight">챗봇 관리</h1>
        {/* 볼 데이터 고르기. 주소(?data=)가 바뀌면 page가 그쪽 기록을 읽어 다시 그린다. 운영은 빨간색으로 구분한다 */}
        <nav aria-label="데이터 선택" className="inline-flex border border-gray-300 rounded-lg overflow-hidden text-[14px]">
          {CHAT_DATASETS.map((value) => {
            const active = value === dataset;
            const activeStyle = value === 'production' ? 'bg-red-600 text-white' : 'bg-gray-700 text-white';
            return (
              <Link
                key={value}
                href={hrefFor(value)}
                replace
                scroll={false}
                prefetch={false}
                aria-current={active ? 'page' : undefined}
                className={`px-3 py-1.5 ${active ? activeStyle : 'bg-white text-gray-700 hover:bg-gray-100'}`}
              >
                {DATASET_LABEL[value]} 데이터
              </Link>
            );
          })}
        </nav>
      </div>

      <section aria-label="현재 상태" className="mb-8 border border-gray-200 rounded-lg divide-y divide-gray-100">
        <dl className="grid sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-gray-100">
          <div className="px-4 py-3">
            <dt className="text-gray-500 text-[13px] mb-0.5">오늘 사용량 ({DATASET_LABEL[dataset]})</dt>
            <dd>
              <span className={`text-[19px] font-medium tabular-nums ${limitReached ? 'text-red-700' : ''}`}>
                {formatCount(usedToday)}
              </span>
              <span className="text-gray-500 tabular-nums"> / {formatCount(settings.limits.totalPerDay)}건</span>
              <span className="block text-[13px] text-gray-500">
                {limitReached
                  ? '하루 한도에 닿아, 지금은 모든 방문자의 질문이 거절됩니다.'
                  : '거절된 요청도 포함합니다. 오전 9시에 0이 됩니다.'}
              </span>
            </dd>
          </div>
          <div className="px-4 py-3">
            <dt className="text-gray-500 text-[13px] mb-0.5">답변 생성 (이 서버)</dt>
            <dd>
              <span className={`text-[19px] font-medium ${settings.hasApiKey ? '' : 'text-red-700'}`}>
                {settings.hasApiKey ? '켜짐' : '꺼짐'}
              </span>
              <span className="block text-[13px] text-gray-500 break-all">
                {settings.hasApiKey
                  ? [settings.model, settings.host, settings.reasoningEffort && `추론 ${settings.reasoningEffort}`]
                      .filter(Boolean)
                      .join(' · ')
                  : 'OPENAI_API_KEY가 없어 모든 질문에 "설정되지 않았습니다"라고 답합니다.'}
              </span>
            </dd>
          </div>
          <div className="px-4 py-3">
            <dt className="text-gray-500 text-[13px] mb-0.5">사용 한도</dt>
            <dd className="text-[14px] leading-relaxed">
              방문자 한 명: 1분 {formatCount(settings.limits.perVisitorPerMinute)}건, 하루{' '}
              {formatCount(settings.limits.perVisitorPerDay)}건
              <span className="block">사이트 전체: 하루 {formatCount(settings.limits.totalPerDay)}건</span>
            </dd>
          </div>
          <div className="px-4 py-3">
            <dt className="text-gray-500 text-[13px] mb-0.5">기록 보관</dt>
            <dd className="text-[14px] leading-relaxed">
              {settings.retentionDays}일. 지나면 자동으로 지워집니다.
              <span className="block text-gray-500">
                남아 있는 기록: {daysWithData}일치, 질문 {formatCount(totalQuestions)}건
              </span>
            </dd>
          </div>
        </dl>
      </section>

      {/* 실행 결과. 화면 읽기 프로그램에도 알린다 */}
      <div aria-live="polite" className="min-h-[28px] mb-2">
        {notice && <p className={notice.ok ? 'text-interactive-primary' : 'text-red-700'}>{notice.message}</p>}
      </div>

      <div className="grid gap-8 lg:grid-cols-[19rem_minmax(0,1fr)] items-start">
        <section aria-label="날짜별 기록">
          <div className="flex items-center justify-between gap-3 mb-3">
            <h2 className="text-[19px] font-medium">날짜</h2>
            <button
              type="button"
              className={BUTTON_DANGER}
              disabled={isPending || daysWithData === 0}
              onClick={() => setDialog({ type: 'all' })}
            >
              전체 삭제
            </button>
          </div>
          <div className="border border-gray-200 rounded-lg overflow-hidden">
            <table className="w-full border-collapse">
              <thead className="bg-gray-50 text-left text-gray-700 border-b border-gray-200">
                <tr>
                  <th scope="col" className="px-3 py-2 font-medium">날짜</th>
                  <th scope="col" className="px-3 py-2 font-medium text-right">질문</th>
                  <th scope="col" className="px-3 py-2 font-medium text-right">한도 거절</th>
                </tr>
              </thead>
              <tbody>
                {listedDays.map((item) => {
                  const active = item.day === day;
                  return (
                    <tr
                      key={item.day}
                      className={`border-b border-gray-100 last:border-b-0 ${active ? 'bg-gray-100' : 'hover:bg-gray-50'}`}
                    >
                      <td className="px-3 py-2 whitespace-nowrap">
                        <Link
                          href={hrefFor(dataset, item.day)}
                          replace
                          scroll={false}
                          prefetch={false}
                          aria-current={active ? 'page' : undefined}
                          className={`tabular-nums hover:text-interactive-primary ${active ? 'font-medium' : 'underline underline-offset-2 decoration-gray-300'}`}
                        >
                          {formatDay(item.day)}
                        </Link>
                        {item.day === today && <span className="ml-1.5 text-[13px] text-gray-500">오늘</span>}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">{formatCount(item.questions)}</td>
                      <td className={`px-3 py-2 text-right tabular-nums ${limitedTotal(item) > 0 ? 'text-red-700' : 'text-gray-400'}`}>
                        {formatCount(limitedTotal(item))}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-[13px] text-gray-500 leading-relaxed">
            날짜는 한국 시간 기준입니다. 남아 있는 기록을 모두 합치면 질문 {formatCount(totalQuestions)}건, 한도 거절{' '}
            {formatCount(totalLimited)}건입니다. 한도에 걸려 거절한 요청은 내용 없이 횟수만 셉니다.
          </p>
        </section>

        <section aria-label="선택한 날짜의 기록" className="min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-1">
            <h2 className="text-[19px] font-medium tabular-nums">
              {formatDay(day)}
              {day === today && <span className="ml-2 text-[14px] font-normal text-gray-500">오늘</span>}
            </h2>
            <button
              type="button"
              className={BUTTON_DANGER}
              disabled={isPending || (entries.length === 0 && selectedLimitedTotal === 0)}
              onClick={() => setDialog({ type: 'day' })}
            >
              이 날짜 삭제
            </button>
          </div>
          <p className="text-gray-600 mb-3">
            질문 <span className="font-medium text-gray-900">{formatCount(entries.length)}</span>건 · 대화{' '}
            <span className="font-medium text-gray-900">{formatCount(conversations.length)}</span>개 · 방문자{' '}
            <span className="font-medium text-gray-900">{formatCount(summary.visitors)}</span>명
            {summary.failed > 0 && (
              <>
                {' '}· 실패 <span className="font-medium text-red-700">{formatCount(summary.failed)}</span>건
              </>
            )}
            {summary.stopped > 0 && <> · 중단 {formatCount(summary.stopped)}건</>}
            {summary.firstMs != null && <> · 첫 글자까지 {formatSeconds(summary.firstMs)} (중앙값)</>}
            {(summary.ratedUp > 0 || summary.ratedDown > 0) && (
              <>
                {' '}· 평가: {RATING_LABEL.up} {formatCount(summary.ratedUp)}건, {RATING_LABEL.down}{' '}
                <span className={summary.ratedDown > 0 ? 'font-medium text-amber-800' : ''}>{formatCount(summary.ratedDown)}</span>건
              </>
            )}
            {selectedLimitedTotal > 0 && (
              <span className="block text-red-700">
                한도 거절 {formatCount(selectedLimitedTotal)}건 (방문자 1분{' '}
                {formatCount(selectedLimited.minute)} · 방문자 하루 {formatCount(selectedLimited.day)} · 전체 하루{' '}
                {formatCount(selectedLimited.total)})
              </span>
            )}
          </p>

          <div className="flex flex-wrap items-center gap-3 mb-4">
            <div className="inline-flex border border-gray-300 rounded-lg overflow-hidden" role="group" aria-label="보기 범위">
              {STATUS_FILTERS.map(({ value, label }) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={statusFilter === value}
                  onClick={() => setStatusFilter(value)}
                  className={`px-3 py-1.5 text-[14px] ${statusFilter === value ? 'bg-interactive-primary text-white' : 'bg-white text-gray-700 hover:bg-gray-100'}`}
                >
                  {label}
                </button>
              ))}
            </div>
            <input
              type="search"
              aria-label="질문과 답변에서 찾기"
              placeholder="질문·답변에서 찾기"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                // 검색어가 바뀌면 직접 펼치거나 접은 것을 잊고, 새 검색어에 맞는 답변만 펼친 상태에서 다시 시작한다.
                setAnswerToggles({});
              }}
              className="w-56 max-w-full px-3 py-1.5 border border-gray-300 rounded-lg text-[14px] focus:outline-none focus:border-interactive-primary"
            />
            {/* 한 방문자의 대화만 보는 중이라는 표시. 누르면 해제한다. */}
            {visitorFilter != null && (
              <button
                type="button"
                title="이 방문자의 대화만 보는 중입니다. 누르면 해제합니다."
                onClick={() => setVisitorFilter(null)}
                // h-[35px]: 옆의 검색칸과 높이를 맞춘다 (고정폭 글자가 섞여 있어 줄 높이만으로는 2px 커진다)
                className="inline-flex h-[35px] items-center gap-1.5 rounded-lg border border-interactive-primary px-2.5 text-[14px] text-interactive-primary transition-colors hover:bg-gray-100"
              >
                <IoFunnel aria-hidden="true" size={13} />
                <span>
                  방문자 <span className="font-mono">{shortVisitor(visitorFilter)}</span>
                </span>
                <span className="sr-only">만 보는 중. 누르면 해제</span>
              </button>
            )}
            {visibleConversations.length !== conversations.length && (
              <span className="text-gray-600">
                대화 {formatCount(conversations.length)}개 중 {formatCount(visibleConversations.length)}개
              </span>
            )}
          </div>

          {entries.length === 0 ? (
            <p className="text-gray-500">이 날짜에는 기록이 없습니다.</p>
          ) : visibleConversations.length === 0 ? (
            <p className="text-gray-500">조건에 맞는 대화가 없습니다.</p>
          ) : (
            <ol className="space-y-2.5">
              {visibleConversations.map((conversation) => {
                const first = conversation.entries[0];
                const last = conversation.entries[conversation.entries.length - 1];
                // 위치는 대화 안에서 위치가 남아 있는 첫 기록의 것을 쓴다 (한 대화는 같은 방문자라 위치도 같다).
                const placed = conversation.entries.find((entry) => entry.place);
                const place = describePlace(placed);
                return (
                  <li key={conversation.key} className="border border-gray-200 rounded-lg">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-t-lg px-3 py-1.5 bg-gray-50 border-b border-gray-200 text-[14px]">
                      <span className="tabular-nums font-medium">
                        {formatClock(first.at)}
                        {formatClock(last.at) !== formatClock(first.at) && ` – ${formatClock(last.at)}`}
                      </span>
                      <button
                        type="button"
                        title="이 방문자의 대화만 보기"
                        aria-pressed={visitorFilter === conversation.visitor}
                        onClick={() =>
                          setVisitorFilter(visitorFilter === conversation.visitor ? null : conversation.visitor)
                        }
                        className="text-gray-600 hover:text-interactive-primary"
                      >
                        방문자 <span className="font-mono">{shortVisitor(conversation.visitor)}</span>
                      </button>
                      <span className="text-gray-600">질문 {formatCount(conversation.entries.length)}개</span>
                      {!first.conversation && <span className="text-gray-500">위젯 밖에서 온 요청</span>}
                      <span className="ml-auto flex items-center gap-3">
                        {/* 대략의 위치 (나라 · 지역 · 도시). IP로 추정한 값이다. 마우스를 올리면 우편번호가 뜬다. */}
                        {place && (
                          <span
                            className="text-gray-600"
                            title={placed?.place?.postal ? `우편번호 ${placed.place.postal} (IP로 추정한 위치)` : 'IP로 추정한 위치'}
                          >
                            {place}
                          </span>
                        )}
                        <button
                          type="button"
                          className={LIST_DELETE_BUTTON}
                          disabled={isPending || conversation.entries.length > DELETE_ENTRIES_MAX}
                          onClick={() => setDialog({ type: 'entries', target: 'conversation', entries: conversation.entries })}
                        >
                          대화 삭제
                        </button>
                      </span>
                    </div>
                    <ol className="divide-y divide-gray-100">
                      {conversation.entries.map((entry) => {
                        const open = isAnswerOpen(entry);
                        const details = describeEntry(entry, ratings[entry.id]);
                        return (
                          // 한 줄에 시각 · 질문 · 삭제. 펼치면 그 아래에 답변이 시작된 시각 · 답변과 부가 정보가 온다.
                          <li
                            key={entry.id}
                            className="grid grid-cols-[4rem_minmax(0,1fr)_auto] items-start gap-x-2 gap-y-0.5 px-3 py-1.5 leading-normal"
                          >
                            {/* 질문이 도착한 시각. 마우스를 올리면 부가 정보가 뜬다 (펼친 답변 아래에도 같은 내용이 있어, 터치 화면에서는 펼쳐서 본다). */}
                            <span className="group/time relative cursor-help text-[13px] leading-[22.5px] tabular-nums text-gray-500">
                              <time dateTime={new Date(entry.at).toISOString()}>{formatClock(entry.at)}</time>
                              <span
                                role="tooltip"
                                className="pointer-events-none absolute left-0 top-full z-20 mt-0.5 hidden whitespace-nowrap rounded-md bg-gray-900 px-2 py-1 text-[12px] leading-normal text-white shadow-lg group-hover/time:block"
                              >
                                {details}
                              </span>
                            </span>
                            <div className="flex min-w-0 flex-wrap items-start gap-x-2 gap-y-0.5">
                              {/* 질문 자체가 펼치는 단추다. 누르다가 글자가 긁혀 선택되지 않게 한다 (select-none). */}
                              <div
                                role="button"
                                tabIndex={0}
                                aria-expanded={open}
                                aria-controls={`answer-${entry.id}`}
                                onClick={() => toggleAnswer(entry)}
                                onKeyDown={(event) => {
                                  if (event.key !== 'Enter' && event.key !== ' ') return;
                                  event.preventDefault();
                                  toggleAnswer(entry);
                                }}
                                className="group flex min-w-0 cursor-pointer select-none items-start gap-1.5 rounded font-medium hover:text-interactive-primary
                                  focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-interactive-primary"
                              >
                                {/* mt: 화살표를 질문 첫 줄의 가운데 높이에 맞춘다 (줄 높이 22.5px, 아이콘 14px) */}
                                <span aria-hidden="true" className="mt-1 shrink-0 text-gray-500 group-hover:text-interactive-primary">
                                  {open ? <IoChevronDown size={14} /> : <IoChevronForward size={14} />}
                                </span>
                                <span className="min-w-0 whitespace-pre-wrap break-words">{entry.question}</span>
                              </div>
                              {statusBadge(entry)}
                              {ratingBadge(entry)}
                            </div>
                            <button
                              type="button"
                              className={LIST_DELETE_BUTTON}
                              disabled={isPending}
                              onClick={() => setDialog({ type: 'entries', target: 'entry', entries: [entry] })}
                            >
                              삭제
                            </button>
                            {open && (
                              <>
                                {/* 답변이 나오기 시작한 시각. 글자가 한 번도 나오지 않았으면 비워 둔다. */}
                                <span className="text-[13px] leading-[22.5px] tabular-nums text-gray-400">
                                  {entry.answer && entry.firstMs != null && (
                                    <time dateTime={new Date(entry.at + entry.firstMs).toISOString()}>
                                      {formatClock(entry.at + entry.firstMs)}
                                    </time>
                                  )}
                                </span>
                                {/* pl-5: 질문 글자와 같은 자리에서 시작한다 (화살표 14px + 틈 6px) */}
                                <div id={`answer-${entry.id}`} className="col-span-2 min-w-0 pl-5">
                                  {entry.answer && <p className="whitespace-pre-wrap break-words text-gray-800">{entry.answer}</p>}
                                  {/* 답변 바로 아래에 붙으면 답변의 마지막 줄처럼 보여서, 답변이 있을 때는 조금 띄운다 */}
                                  <p className={`text-[13px] text-gray-500 ${entry.answer ? 'mt-1.5' : ''}`}>{details}</p>
                                </div>
                              </>
                            )}
                          </li>
                        );
                      })}
                    </ol>
                  </li>
                );
              })}
            </ol>
          )}
        </section>
      </div>

      {dialog?.type === 'entries' && (
        <ConfirmDialog
          title={dialog.target === 'conversation' ? '대화 삭제' : '기록 삭제'}
          confirmLabel="삭제"
          danger
          pending={isPending}
          onClose={() => setDialog(null)}
          onConfirm={() =>
            run(() =>
              deleteChatLogEntriesAction(
                dataset,
                day,
                dialog.entries.map((entry) => entry.id)
              )
            )
          }
        >
          <p>
            {dialog.target === 'conversation' ? (
              <>
                이 대화의 질문 <strong>{formatCount(dialog.entries.length)}개</strong>와 그 답변을 지웁니다.
              </>
            ) : (
              '이 질문과 답변을 지웁니다.'
            )}{' '}
            되돌릴 수 없습니다.
          </p>
          <p className="mt-2 px-3 py-2 bg-gray-50 rounded-md text-gray-700 line-clamp-3 whitespace-pre-wrap break-words">
            {dialog.entries[0].question}
          </p>
          {datasetWarning}
        </ConfirmDialog>
      )}

      {dialog?.type === 'day' && (
        <ConfirmDialog
          title="하루치 기록 삭제"
          confirmLabel="이 날짜 삭제"
          danger
          pending={isPending}
          acceptedTexts={[day]}
          promptText={day}
          onClose={() => setDialog(null)}
          onConfirm={(typed) => run(() => deleteChatLogDayAction(dataset, day, typed))}
        >
          <p>
            <strong>{formatDay(day)}</strong>의 기록 <strong>{formatCount(entries.length)}건</strong>과 그날의 한도 거절 횟수를
            지웁니다. 지금 걸러 보는 조건과 상관없이 그날 기록이 모두 지워지고, 되돌릴 수 없습니다.
          </p>
          {datasetWarning}
        </ConfirmDialog>
      )}

      {dialog?.type === 'all' && (
        <ConfirmDialog
          title="전체 기록 삭제"
          confirmLabel="전체 삭제"
          danger
          pending={isPending}
          acceptedTexts={[DELETE_ALL_CONFIRM_TEXT]}
          promptText={DELETE_ALL_CONFIRM_TEXT}
          onClose={() => setDialog(null)}
          onConfirm={(typed) => run(() => deleteAllChatLogsAction(dataset, typed))}
        >
          <p>
            남아 있는 기록 <strong>전부</strong>({daysWithData}일치, 질문 {formatCount(totalQuestions)}건)와 한도 거절 횟수를
            지웁니다. 되돌릴 수 없습니다.
          </p>
          <p className="mt-2 text-gray-600">사용 한도를 세는 숫자는 그대로라서, 오늘 남은 한도는 늘어나지 않습니다.</p>
          {datasetWarning}
        </ConfirmDialog>
      )}
    </div>
  );
}
