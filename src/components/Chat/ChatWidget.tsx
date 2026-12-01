"use client"

import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';
import { IoArrowUp, IoBulbOutline, IoChatbubbleEllipsesOutline, IoClose, IoRefresh, IoStop } from 'react-icons/io5';

import { CHAT_LIMITS, DEFAULT_CHAT_ENDPOINT } from '@/lib/chat/contract';
import { CORNER_INSET } from '@/lib/cornerInset';
import { useScrollToTopVisible } from '@/lib/useScrollToTopVisible';
import type { ChatFailure } from './chatApi';
import ChatMascot, { MASCOT_IMAGE_URL, type MascotMood } from './ChatMascot';
import LinkedText from './LinkedText';
import { useChat, type UiMessage } from './useChat';

/**
 * 화면 오른쪽 아래의 챗봇. 캐릭터(ChatMascot)를 누르면 대화창이 열린다.
 * `src/app/layout.tsx`에 한 번 넣으면 Next.js가 그리는 모든 페이지에 뜬다. 관리자 화면(/admin/ 아래)만 예외다.
 * (next.config.mjs의 rewrites로 가져오는 강의 자료·교수 페이지는 layout을 거치지 않아 뜨지 않는다.)
 *
 * 쌓이는 순서: 캐릭터(말풍선 포함)와 대화창은 130으로, 사이트의 다른 것보다 앞에 온다.
 *   헤더(65)·모바일 메뉴(70)·모달(80, 90)과 링크에 마우스를 올리면 뜨는 카드(HoverCardLink의 120)보다 위다.
 *   토스트(tailwind.config.ts의 zIndex.toast, 1000)만 그 위에 온다. 캐릭터와 대화창은 값이 같고, 뒤에 그리는 캐릭터가 위다.
 * 캐릭터의 자리는 화면 오른쪽 아래 구석이다 (오른쪽 여백 24px). ScrollToTop 버튼이 보이는 동안에는 그 자리를 내주고 버튼 바로 왼쪽에 선다
 * (오른쪽 여백 74px, 좁은 화면에서는 70px). 대화창은 캐릭터 키만큼 위에 뜬다.
 * 화면이 메인 커버(1600px)보다 넉넉히 넓으면 화면 오른쪽 끝을 따라가지 않고 커버 바로 오른쪽에 선다. ScrollToTop 버튼도 같다
 * (`src/lib/cornerInset.ts`).
 *
 * 넓은 화면에서는 대화창의 왼쪽·위쪽 가장자리(또는 왼쪽 위 모서리)를 끌어 크기를 키울 수 있다. 기본 크기의 두 배까지,
 * 그리고 화면에 들어가는 만큼까지다. 대화창이 오른쪽 아래에 붙어 있어서 왼쪽과 위로만 늘어난다. 바꾼 크기는 창을 닫았다 열어도 남고,
 * 새로고침하면 기본 크기로 돌아간다.
 *
 * @param endpoint 챗봇 API 주소. API를 다른 서버로 옮기면 그 주소를 넘긴다.
 */
export default function ChatWidget({ endpoint = DEFAULT_CHAT_ENDPOINT }: { endpoint?: string }) {
  const [open, setOpen] = useState(false);
  // 사용자가 끌어서 바꾼 대화창 크기(px). 바꾼 적이 없으면 null이고 기본 크기를 쓴다. 창을 닫아도 남도록 여기서 든다.
  const [panelSize, setPanelSize] = useState<PanelSize | null>(null);
  // 대화는 여기서 들고 있어서, 창을 닫았다 열어도 남아 있다.
  const chat = useChat(endpoint);
  // ScrollToTop 버튼이 보이면 구석 자리를 내준다.
  const cornerTaken = useScrollToTopVisible();
  const launcherRef = useRef<HTMLButtonElement>(null);
  // 관리자 화면에서는 띄우지 않는다. 캐릭터가 표 오른쪽 끝의 수정·삭제 버튼을 가리기 때문이다.
  // 대화는 이 컴포넌트가 계속 들고 있으므로, 다른 페이지로 나가면 하던 대화가 그대로 다시 보인다.
  const pathname = usePathname();
  const hidden = pathname === '/admin' || pathname.startsWith('/admin/');

  // 캐릭터 그림(책 없는 세트)을 다 받은 뒤에 캐릭터를 그린다 (받는 중에는 아무것도 없다).
  // 그림을 받지 못하면 챗봇을 열 방법이 없어지므로, 그때는 둥근 아이콘 버튼으로 대신한다.
  const [mascot, setMascot] = useState<'loading' | 'ready' | 'unavailable'>('loading');
  useEffect(() => {
    const image = new Image();
    image.onload = () => setMascot('ready');
    image.onerror = () => setMascot('unavailable');
    image.src = MASCOT_IMAGE_URL;
    return () => {
      image.onload = null;
      image.onerror = null;
    };
  }, []);

  // 좁은 화면(폰)에서는 대화창이 화면을 거의 다 덮는다. 열려 있는 동안 뒤의 페이지가 손가락을 따라 움직이지 않게 스크롤을 잠근다.
  // 사이트의 다른 모달(갤러리, 프로필)과 같은 방법이다. 잠그기 전의 값을 기억했다가 그대로 되돌려, 모달 위에서 열고 닫아도 모달의 잠금을 풀지 않는다.
  useEffect(() => {
    if (!open || hidden) return;
    const narrow = window.matchMedia(`(max-width: ${SCROLL_LOCK_BELOW_PX - 1}px)`);
    let previous: string | null = null;
    const sync = () => {
      if (narrow.matches && previous === null) {
        previous = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
      } else if (!narrow.matches && previous !== null) {
        document.body.style.overflow = previous;
        previous = null;
      }
    };
    sync();
    // 화면을 돌리거나 창 폭을 바꿔 넓은 화면이 되면 잠금을 푼다.
    narrow.addEventListener('change', sync);
    return () => {
      narrow.removeEventListener('change', sync);
      if (previous !== null) document.body.style.overflow = previous;
    };
  }, [open, hidden]);

  const toggle = () => setOpen((value) => !value);
  const close = () => {
    setOpen(false);
    launcherRef.current?.focus();
  };

  // 캐릭터가 보여 줄 대화 상태 (동작은 ChatMascot.tsx 참고)
  //   - failed는 요청이 실패했을 때만이다. "자료가 없다"는 답변은 정상 답변이므로 done이다.
  //   - searching(연구실 자료를 찾는 중)은 아직 만들지 않는다. 지금 API는 자료를 찾지 않고, 찾더라도 그 사실을 알려 줄 길이 없다
  //     (응답이 글자뿐이다). 자료 조회를 붙일 때 API가 그 구간을 알려 주면 여기서 'searching'을 넘긴다. 캐릭터 쪽은 준비되어 있다.
  const last = chat.messages[chat.messages.length - 1];
  const mood: MascotMood = chat.busy
    ? last?.content
      ? 'answering'
      : 'thinking'
    : last?.state === 'failed'
      ? 'failed'
      : last?.role === 'assistant'
        ? 'done'
        : 'listening';

  if (hidden) return null;

  return (
    // Esc는 여기서 받는다. 포커스가 대화창 안에 있든 캐릭터에 있든(대화창이 열린 채 캐릭터를 누르면 그리로 옮겨 간다) 닫힌다.
    <div
      className="print:hidden [--chat-beside:4.375rem] sm:[--chat-beside:4.625rem]"
      style={{
        ...(cornerTaken ? SEAT_BESIDE_BUTTON : SEAT_IN_CORNER),
        ...(panelSize && ({ '--chat-w': `${panelSize.w}px`, '--chat-h': `${panelSize.h}px` } as CSSProperties)),
      }}
      onKeyDown={(event) => {
        if (open && event.key === 'Escape') close();
      }}
    >
      {open && <ChatPanel chat={chat} onClose={close} onResize={setPanelSize} />}
      {/* mascot이 ready가 되는 것은 브라우저에서 그림을 받은 뒤다. 그래서 여기서는 브라우저 언어를 읽어도 된다 (pickStrings). */}
      {mascot === 'ready' && (
        <ChatMascot
          open={open}
          mood={mood}
          onToggle={toggle}
          buttonRef={launcherRef}
          greeting={pickStrings().greeting}
          cornerTaken={cornerTaken}
        />
      )}
      {mascot === 'unavailable' && (
        <button
          ref={launcherRef}
          type="button"
          onClick={toggle}
          aria-expanded={open}
          aria-label={open ? 'Close chat' : 'Open chat'}
          className={`fixed bottom-4 right-[var(--chat-seat,1.5rem)] z-[130] flex h-12 w-12 items-center justify-center rounded-full sm:bottom-6
            bg-brand-primary text-white shadow-lg transition duration-200 hover:bg-interactive-hover active:bg-interactive-active
            focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary`}
        >
          {open ? <IoClose size={24} /> : <IoChatbubbleEllipsesOutline size={24} />}
        </button>
      )}
    </div>
  );
}

/**
 * 캐릭터와 대화창의 오른쪽 여백. 감싼 요소에 넣어 두고, 캐릭터와 대화창의 right가 가져다 쓴다.
 * 넓은 화면에서는 CORNER_INSET만큼 더 들어온다 (커버 바로 오른쪽에 서게. cornerInset.ts 참고).
 *   --chat-right  구석의 오른쪽 여백 (24px). 대화창의 오른쪽 끝이다.
 *   --chat-seat   캐릭터의 오른쪽 여백. 구석 자리는 24px, ScrollToTop 버튼이 보일 때는 그 왼쪽 (--chat-beside)
 * --chat-beside는 ScrollToTop 버튼 왼쪽 자리의 오른쪽 여백이고, 화면 폭에 따라 달라서 감싼 요소의 className에 있다.
 *   넓은 화면 74px: 버튼(오른쪽 24px, 폭 38px)에서 12px 떨어진다.
 *   좁은 화면 70px: 버튼(오른쪽 24px, 폭 34px)에서 12px 떨어진다. 버튼이 작은 만큼 4px 당겨, 둘 사이를 넓은 화면과 같게 둔다.
 */
const CORNER_RIGHT = `calc(${CORNER_INSET} + 1.5rem)`;
const SEAT_IN_CORNER = { '--chat-right': CORNER_RIGHT, '--chat-seat': CORNER_RIGHT } as CSSProperties;
const SEAT_BESIDE_BUTTON = { '--chat-right': CORNER_RIGHT, '--chat-seat': `calc(${CORNER_INSET} + var(--chat-beside, 4.625rem))` } as CSSProperties;

/** 이 폭(px)보다 좁은 화면에서는 대화창이 열린 동안 뒤의 페이지 스크롤을 잠근다. 대화창이 화면 폭에 맞춰지는 기준(sm)과 같다. */
const SCROLL_LOCK_BELOW_PX = 640;

/** 사용자가 끌어서 정한 대화창 크기 (px) */
interface PanelSize {
  w: number;
  h: number;
}

/**
 * 넓은 화면에서 대화창의 기본 크기(rem)와, 끌어서 키울 수 있는 최대 배율.
 * 기본 크기는 대화창 className의 `--chat-w`, `--chat-h` 기본값과 같아야 한다 (23.5rem, 37.125rem = 594px).
 */
const PANEL_WIDTH_REM = 23.5;
const PANEL_HEIGHT_REM = 37.125;
const PANEL_MAX_SCALE = 2;

type ResizeEdge = 'left' | 'top' | 'corner';

/** 입력칸이 늘어나는 최대 높이(px). 넘으면 입력칸 안에서 스크롤된다. */
const INPUT_MAX_HEIGHT = 120;

/**
 * 대화창. 버튼을 눌러야 그려지므로 서버에서는 그려지지 않는다.
 * 그래서 브라우저 언어(navigator.language)를 바로 읽어도 서버·브라우저 결과가 어긋날 일이 없다.
 */
function ChatPanel({
  chat,
  onClose,
  onResize,
}: {
  chat: ReturnType<typeof useChat>;
  onClose: () => void;
  /** 사용자가 가장자리를 끌어 크기를 바꿀 때마다 부른다 */
  onResize: (size: PanelSize) => void;
}) {
  const [t] = useState(pickStrings);
  const [draft, setDraft] = useState('');
  /** 예시 질문 목록을 펼쳤는지. 처음에는 접혀 있다 */
  const [showExamples, setShowExamples] = useState(false);
  const { usage } = chat;

  const panelRef = useRef<HTMLElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  /** 목록이 맨 아래에 붙어 있는지. 사용자가 위로 올려 읽는 중이면 새 글자가 와도 끌어내리지 않는다. */
  const stickToBottom = useRef(true);

  // 열리면 바로 입력할 수 있게 입력칸에 포커스를 둔다.
  // 터치 기기에서는 두지 않는다: 화면 키보드가 올라와 대화창을 가린다. 그때는 대화창 자체에 두고, 입력칸을 누르면 키보드가 올라온다.
  useEffect(() => {
    const touchDevice = window.matchMedia('(pointer: coarse)').matches;
    (touchDevice ? panelRef.current : inputRef.current)?.focus();
  }, []);

  useEffect(() => {
    const list = listRef.current;
    if (list && stickToBottom.current) list.scrollTop = list.scrollHeight;
    // showExamples: 예시 질문을 펼치고 접으면 대화 목록의 높이가 바뀐다. 맨 아래를 보고 있었으면 계속 맨 아래가 보이게 한다.
  }, [chat.messages, showExamples]);

  // 입력칸 높이를 내용에 맞춘다.
  useEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    input.style.height = 'auto';
    input.style.height = `${Math.min(input.scrollHeight, INPUT_MAX_HEIGHT)}px`;
  }, [draft]);

  // 보내기·멈춤 버튼은 누른 직후 서로 바뀌며 사라진다. 포커스가 사라진 버튼에 남으면 Esc와 Tab이 먹지 않으므로,
  // 누를 때마다 포커스를 입력칸으로 돌려놓는다.
  const submit = () => {
    inputRef.current?.focus();
    if (!draft.trim() || chat.busy) return;
    stickToBottom.current = true;
    chat.send(draft);
    setDraft('');
  };

  // 예시 질문을 누르면 그 질문을 바로 보내고 목록을 접는다 (입력칸에 적던 글은 그대로 둔다).
  // 누른 버튼은 목록과 함께 사라지므로 포커스를 옮겨 둔다. 터치 기기에서는 입력칸 대신 창으로 옮긴다 (입력칸이면 키보드가 올라와 답변을 가린다).
  const ask = (question: string) => {
    const touchDevice = window.matchMedia('(pointer: coarse)').matches;
    (touchDevice ? panelRef.current : inputRef.current)?.focus();
    if (chat.busy) return;
    setShowExamples(false);
    stickToBottom.current = true;
    chat.send(question);
  };

  const stop = () => {
    inputRef.current?.focus();
    chat.stop();
  };

  // ---- 크기 조절. 대화창이 오른쪽 아래에 붙어 있으므로, 왼쪽으로 끈 만큼 폭이, 위로 끈 만큼 높이가 늘어난다.
  /** 끄는 중의 정보: 어느 가장자리인지, 끌기 시작한 곳과 그때의 크기, 넘지 못하는 최소·최대 크기 */
  const resizeRef = useRef<{
    edge: ResizeEdge;
    pointerId: number;
    startX: number;
    startY: number;
    startW: number;
    startH: number;
    min: PanelSize;
    max: PanelSize;
  } | null>(null);

  const startResize = (edge: ResizeEdge) => (event: ReactPointerEvent<HTMLDivElement>) => {
    const panel = panelRef.current;
    if (!panel || event.button !== 0) return;
    event.preventDefault(); // 끄는 동안 글자가 선택되지 않게 한다.
    // 포인터를 손잡이에 붙잡아 둔다. 빠르게 끌어 손잡이를 벗어나도 계속 따라오고, 커서 모양도 유지된다.
    event.currentTarget.setPointerCapture(event.pointerId);

    const rect = panel.getBoundingClientRect();
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    // 화면에 들어가는 한도: 위쪽에 2rem, 왼쪽에 0.75rem을 남긴다 (대화창 className의 높이·최대 폭과 같은 값).
    const roomAbove = rect.bottom - 2 * rem;
    const roomLeft = rect.right - 0.75 * rem;
    const baseW = PANEL_WIDTH_REM * rem;
    const baseH = Math.min(PANEL_HEIGHT_REM * rem, roomAbove);
    resizeRef.current = {
      edge,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startW: rect.width,
      startH: rect.height,
      min: { w: baseW, h: baseH },
      max: {
        w: Math.max(baseW, Math.min(baseW * PANEL_MAX_SCALE, roomLeft)),
        h: Math.max(baseH, Math.min(PANEL_HEIGHT_REM * rem * PANEL_MAX_SCALE, roomAbove)),
      },
    };
  };

  const moveResize = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = resizeRef.current;
    if (!drag || event.pointerId !== drag.pointerId) return;
    const clamp = (value: number, low: number, high: number) => Math.min(Math.max(value, low), high);
    onResize({
      w: drag.edge === 'top' ? drag.startW : clamp(drag.startW + drag.startX - event.clientX, drag.min.w, drag.max.w),
      h: drag.edge === 'left' ? drag.startH : clamp(drag.startH + drag.startY - event.clientY, drag.min.h, drag.max.h),
    });
    // 맨 아래를 보고 있었다면 높이가 바뀐 뒤에도 맨 아래에 붙여 둔다.
    requestAnimationFrame(() => {
      const list = listRef.current;
      if (list && stickToBottom.current) list.scrollTop = list.scrollHeight;
    });
  };

  const endResize = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (resizeRef.current?.pointerId === event.pointerId) resizeRef.current = null;
  };

  // 좁은 화면에서는 대화창이 페이지를 거의 다 덮는다. 답변 속의 사이트 링크를 누르면 창을 닫아, 옮겨 간 페이지가 보이게 한다.
  // 대화는 남아 있어서 다시 열면 이어진다. 넓은 화면에서는 창을 그대로 둔다 (옆의 페이지가 바뀌는 것이 보인다).
  const leaveForPage = () => {
    if (window.matchMedia(`(max-width: ${SCROLL_LOCK_BELOW_PX - 1}px)`).matches) onClose();
  };

  /** 손잡이 셋이 함께 쓰는 속성. 넓은 화면에서만 보이고(sm:block), 화면 읽기 프로그램에는 알리지 않는다. */
  const resizeHandle = (edge: ResizeEdge) => ({
    'aria-hidden': true,
    onPointerDown: startResize(edge),
    onPointerMove: moveResize,
    onPointerUp: endResize,
    onPointerCancel: endResize,
  });

  return (
    // tabIndex={-1}: 대화 내용처럼 포커스를 받지 않는 곳을 눌러도 포커스가 창 안에 남아 Esc로 닫을 수 있다 (Esc는 ChatWidget이 받는다).
    <section
      ref={panelRef}
      role="dialog"
      aria-label={t.title}
      tabIndex={-1}
      // 아래 여백 = 캐릭터가 화면 아래에서 떠 있는 높이(좁은 화면 0, 넓은 화면 8px) + 캐릭터 키(71.5px, 97.5px) + 틈.
      // 높이는 화면에서 그만큼과 위쪽 틈을 뺀 값까지.
      className="fixed bottom-[4.875rem] left-3 right-3 z-[130] flex h-[min(37.125rem,calc(100dvh_-_6.625rem))] flex-col overflow-hidden
        rounded-2xl border border-border-primary bg-white shadow-2xl outline-none animate-fade-up [animation-duration:200ms] motion-reduce:animate-none
        sm:bottom-[7.125rem] sm:left-auto sm:right-[var(--chat-right,1.5rem)] sm:h-[min(var(--chat-h,37.125rem),calc(100dvh_-_9.125rem))]
        sm:w-[var(--chat-w,23.5rem)] sm:max-w-[calc(100vw_-_var(--chat-right,1.5rem)_-_0.75rem)]"
    >
      {/* 크기 조절 손잡이: 왼쪽 가장자리(폭), 위쪽 가장자리(높이), 왼쪽 위 모서리(둘 다). 마우스를 올리면 옅게 표시된다.
          위쪽 손잡이의 두께(4px)는 머리말의 위 여백과 같아서 머리말의 버튼을 가리지 않는다. */}
      <div {...resizeHandle('left')} className="absolute inset-y-0 left-0 z-10 hidden w-1.5 cursor-ew-resize touch-none transition-colors hover:bg-brand-primary/30 sm:block" />
      <div {...resizeHandle('top')} className="absolute inset-x-0 top-0 z-10 hidden h-1 cursor-ns-resize touch-none transition-colors hover:bg-white/40 sm:block" />
      {/* 모서리는 둥글게 깎여 있어(16px) 바깥쪽 귀퉁이는 눌리지 않는다. 그 안쪽까지 덮도록 20px로 둔다. */}
      <div {...resizeHandle('corner')} className="absolute left-0 top-0 z-20 hidden h-5 w-5 cursor-nwse-resize touch-none sm:block" />
      <header className="flex items-center justify-between gap-2 bg-brand-primary py-1 pl-4 pr-2 text-white">
        {/* 아주 좁은 화면(320px)에서 사용량 표시까지 한 줄에 들어가지 않으면, 줄을 바꾸지 않고 제목 끝을 줄인다. */}
        <h2 className="min-w-0 truncate text-[15.5px] font-semibold">{t.title}</h2>
        <div className="flex shrink-0 items-center">
          {/* 오늘 사용량. 서버가 응답에 실어 보내므로, 첫 질문의 응답을 받은 뒤부터 보인다 (useChat의 usage). */}
          {usage && (
            <span
              title={t.usageDetail(usage.limit - usage.remaining, usage.limit)}
              className="mr-1.5 whitespace-nowrap rounded-full bg-white/15 px-2 py-0.5 text-[12px] font-medium tabular-nums"
            >
              {/* 표시 글은 언어와 상관없이 같다. 설명만 브라우저 언어를 따른다. */}
              <span aria-hidden="true">
                Limit {usage.limit - usage.remaining}/{usage.limit}
              </span>
              <span className="sr-only">{t.usageDetail(usage.limit - usage.remaining, usage.limit)}</span>
            </span>
          )}
          <button
            type="button"
            onClick={chat.reset}
            disabled={chat.messages.length === 0}
            aria-label={t.reset}
            title={t.reset}
            className="rounded-md p-1.5 transition hover:bg-white/15 disabled:opacity-40 disabled:hover:bg-transparent"
          >
            <IoRefresh size={18} />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.close}
            title={t.close}
            className="rounded-md p-1.5 transition hover:bg-white/15"
          >
            <IoClose size={20} />
          </button>
        </div>
      </header>

      <div
        ref={listRef}
        role="log"
        aria-live="polite"
        aria-busy={chat.busy}
        onScroll={(event) => {
          const list = event.currentTarget;
          stickToBottom.current = list.scrollHeight - list.scrollTop - list.clientHeight < 48;
        }}
        // 스크롤바를 얇게: scrollbar-width는 Firefox와 요즘 Chrome이, ::-webkit-scrollbar는 Safari가 따른다.
        className="flex-1 space-y-2 overflow-y-auto overscroll-contain bg-background-secondary px-3 py-4
          [scrollbar-color:#d1d5db_transparent] [scrollbar-width:thin]
          [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-gray-300 [&::-webkit-scrollbar]:w-1.5"
      >
        <Bubble role="assistant">{t.intro}</Bubble>
        {chat.messages.map((message) => (
          <MessageBubble key={message.id} message={message} t={t} onSiteLink={leaveForPage} />
        ))}
      </div>

      <form
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
        className="border-t border-border-primary bg-white p-2"
      >
        {/* 예시 질문. 입력 상자 맨 앞의 전구 버튼을 누르면 입력 상자 위로 펼쳐진다. 대화 중에도 쓸 수 있다.
            입력 영역 안에 둔다: 대화 목록과는 위의 구분선으로 나뉘어, 스크롤되는 말풍선과 붙어 보이지 않는다. */}
        {showExamples && (
          <div id="chat-examples" role="group" aria-label={t.suggestionsLabel} className="flex flex-wrap gap-1.5 pb-2 pt-0.5">
            {t.suggestions.map((question) => (
              <button
                key={question}
                type="button"
                // 답변을 받는 중에는 새 질문을 보낼 수 없다.
                disabled={chat.busy}
                onClick={() => ask(question)}
                className="rounded-full border border-brand-primary/40 bg-white px-3 py-0.5 text-left text-[13.5px] font-medium leading-snug text-brand-primary shadow-sm transition
                  hover:border-brand-primary hover:bg-brand-primary hover:text-white disabled:pointer-events-none disabled:opacity-50"
              >
                {question}
              </button>
            ))}
          </div>
        )}
        <div className="flex items-end gap-2 rounded-xl border border-border-secondary p-1 transition focus-within:border-brand-primary">
          {/* 예시 질문을 펼치고 접는 전구 버튼 (글자는 없고, 이름은 aria-label과 title에 있다). 보내기 버튼과 같은 크기이고, 입력칸이 여러 줄로 늘어나도 아래쪽에 붙어 있다.
              평소에는 회색 테두리에 회색 전구이고 바탕은 없다. 마우스를 올리거나 펼쳐져 있는 동안은 테두리와 전구가 초록색이 된다. */}
          <button
            type="button"
            onClick={() => setShowExamples((shown) => !shown)}
            aria-expanded={showExamples}
            aria-controls="chat-examples"
            aria-label={t.suggestionsLabel}
            title={t.suggestionsLabel}
            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border transition hover:border-brand-primary hover:text-brand-primary ${
              showExamples ? 'border-brand-primary bg-brand-primary/5 text-brand-primary' : 'border-border-secondary text-text-secondary'
            }`}
          >
            <IoBulbOutline size={18} aria-hidden="true" />
          </button>
          {/* 글자 크기 16px: 그보다 작으면 iOS Safari가 입력칸을 누를 때 화면을 확대한다. */}
          <textarea
            ref={inputRef}
            rows={1}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              // Enter = 보내기, Shift+Enter = 줄바꿈.
              // 한글 조합 중의 Enter는 글자를 확정하는 키이므로 보내지 않는다 (229는 Safari가 이때 주는 값).
              if (event.key !== 'Enter' || event.shiftKey) return;
              if (event.nativeEvent.isComposing || event.keyCode === 229) return;
              event.preventDefault();
              submit();
            }}
            maxLength={CHAT_LIMITS.maxUserChars}
            placeholder={t.placeholder}
            aria-label={t.placeholder}
            // min-w-0: 입력칸은 기본 폭(20글자)보다 좁아지지 않으려 해서, 좁은 화면에서 보내기 버튼을 대화창 밖으로 밀어낸다 (Firefox에서 확인).
            className="min-w-0 flex-1 resize-none bg-transparent py-0.5 text-base leading-snug text-text-primary placeholder:text-text-muted focus:outline-none"
            style={{ maxHeight: INPUT_MAX_HEIGHT }}
          />
          {/* key를 달리해 두 버튼을 서로 다른 요소로 그린다. 같은 요소를 고쳐 쓰면 배경색이 바뀌는 과정이 잠깐 보인다. */}
          {chat.busy ? (
            <button
              key="stop"
              type="button"
              onClick={stop}
              aria-label={t.stop}
              title={t.stop}
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-text-primary text-white transition hover:bg-black"
            >
              <IoStop size={13} />
            </button>
          ) : (
            <button
              key="send"
              type="submit"
              disabled={!draft.trim()}
              aria-label={t.send}
              title={t.send}
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-brand-primary text-white transition
                hover:bg-interactive-hover disabled:bg-interactive-disabled"
            >
              <IoArrowUp size={16} />
            </button>
          )}
        </div>
      </form>
    </section>
  );
}

function MessageBubble({ message, t, onSiteLink }: { message: UiMessage; t: Strings; onSiteLink: () => void }) {
  const waiting = message.state === 'streaming' && !message.content;
  // 답변 속의 주소만 링크로 바꾼다. 방문자가 적은 글은 그대로 둔다.
  const content = message.role === 'assistant' ? <LinkedText text={message.content} onSiteLink={onSiteLink} /> : message.content;

  return (
    <Bubble role={message.role}>
      {waiting ? <TypingDots /> : content}
      {message.state === 'failed' && (
        <span className={`block text-[13.5px] text-red-600 ${message.content ? 'mt-2' : ''}`}>
          {t.failures[message.failure ?? 'network']}
        </span>
      )}
    </Bubble>
  );
}

/** 말풍선. 답변은 받은 글자를 그대로 보여 준다 (Markdown을 해석하지 않는다. 줄바꿈을 살리고, 주소만 LinkedText가 링크로 바꾼다). */
function Bubble({ role, children }: { role: UiMessage['role']; children: React.ReactNode }) {
  const isUser = role === 'user';

  return (
    <div className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}>
      <div
        className={`max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-3.5 py-1.5 text-[14.5px] leading-snug ${
          isUser
            ? 'rounded-br-md bg-brand-primary text-white'
            : 'rounded-bl-md border border-border-primary bg-white text-text-primary'
        }`}
      >
        {children}
      </div>
    </div>
  );
}

/** 답변의 첫 글자를 기다리는 동안 보이는 점 세 개 */
function TypingDots() {
  return (
    <span className="flex items-center gap-1 py-1.5" aria-hidden="true">
      {[0, 150, 300].map((delay) => (
        <span
          key={delay}
          className="h-1.5 w-1.5 animate-bounce rounded-full bg-text-muted motion-reduce:animate-none"
          style={{ animationDelay: `${delay}ms` }}
        />
      ))}
    </span>
  );
}

interface Strings {
  title: string;
  /** 캐릭터가 가끔 머리 위에 띄우는 말풍선 (대화창이 닫혀 있을 때) */
  greeting: string;
  intro: string;
  /**
   * 입력 상자 맨 앞의 전구 버튼을 누르면 펼쳐지는 질문들. 누르면 그대로 보낸다. 세 종류다.
   *   - 정보를 묻는 질문: 챗봇이 정확히 답할 수 있는 것 (src/data/chat.yaml의 sections에 있는 내용, 멤버 목록에 있는 인원수)
   *   - 멤버의 모토를 빗댄 가벼운 질문이나 혼잣말: 프로필 yaml의 quote에서 온다. 그 멤버가 모토를 바꾸거나 연구실을 떠나면 함께 바꾼다
   *     (모든 벽은 문일까? = 백혜윤, 날뛰어볼까? = 오병국, 매일 서툴어..ㅠㅠ = 이동천 "오늘의 서툶이 내일의 실력이 된다")
   *   - 연구와 연구 생활에 대한 가벼운 질문 (연구실 주제의 미래 전망은?, 논문 쓰기 싫을 때는?, GNN이랑 LLM 중에 누가 이겨?): 정해진 답은 없고,
   *     챗봇이 연구실 정보와 엮어 답한다 (chat.yaml의 instructions에 그 규칙이 있다)
   */
  suggestions: string[];
  /** 전구 버튼과 질문 묶음의 이름. 버튼에 글자가 없어서, 마우스를 올리면 뜨는 설명과 화면 읽기 프로그램이 이 이름을 쓴다 */
  suggestionsLabel: string;
  placeholder: string;
  /** 대화창 머리말의 오늘 사용량 표시("Limit 3/50")에 마우스를 올리면 뜨는 설명. 화면 읽기 프로그램은 이 문장을 읽는다 */
  usageDetail: (used: number, limit: number) => string;
  send: string;
  stop: string;
  reset: string;
  close: string;
  failures: Record<ChatFailure, string>;
}

/** 화면 문구. 브라우저 언어가 한국어면 ko, 아니면 en. */
const STRINGS: Record<'ko' | 'en', Strings> = {
  ko: {
    title: 'GLI Lab 챗봇',
    greeting: '안녕하세요!\n궁금한 것을 물어보세요.',
    intro: '안녕하세요! 궁금한 것을 물어보세요.',
    suggestions: ['지원하려면 어떻게 하나요?', '어떤 연구를 하나요?', '연구실 주제의 미래 전망은?', '구성원은 몇 명인가요?', '모든 벽은 문일까?', '날뛰어볼까?', '매일 서툴어..ㅠㅠ', '논문 쓰기 싫을 때는?', 'GNN이랑 LLM 중에 누가 이겨?'],
    suggestionsLabel: '예시 질문',
    placeholder: '메시지를 입력하세요',
    usageDetail: (used, limit) => `오늘 보낸 질문 ${used}건, 하루 한도 ${limit}건`,
    send: '보내기',
    stop: '답변 멈추기',
    reset: '대화 지우기',
    close: '닫기',
    failures: {
      rate_limited: '사용 한도를 넘었습니다. 나중에 다시 시도해 주세요.',
      not_configured: '챗봇이 아직 설정되지 않았습니다.',
      network: '서버에 연결하지 못했습니다. 인터넷 연결을 확인해 주세요.',
      upstream_error: '답변을 받지 못했습니다. 잠시 후 다시 시도해 주세요.',
      invalid_request: '답변을 받지 못했습니다. 잠시 후 다시 시도해 주세요.',
      empty: '답변을 받지 못했습니다. 잠시 후 다시 시도해 주세요.',
    },
  },
  en: {
    title: 'GLI Lab Assistant',
    greeting: 'Hello!\nAsk me anything.',
    intro: 'Hello! Ask me anything.',
    suggestions: ['How do I apply?', 'What does the lab research?', 'What is the future of this research?', 'How many members are there?', 'Is every wall a door?', 'Shall we run wild?', 'Still clumsy every day..', 'Tired of writing papers?', 'GNN vs. LLM: who wins?'],
    suggestionsLabel: 'Example questions',
    placeholder: 'Type a message',
    usageDetail: (used, limit) => `${used} of ${limit} questions used today`,
    send: 'Send',
    stop: 'Stop',
    reset: 'Clear conversation',
    close: 'Close',
    failures: {
      rate_limited: 'Usage limit reached. Please try again later.',
      not_configured: 'The chatbot is not set up yet.',
      network: 'Could not reach the server. Please check your connection.',
      upstream_error: 'No answer was received. Please try again shortly.',
      invalid_request: 'No answer was received. Please try again shortly.',
      empty: 'No answer was received. Please try again shortly.',
    },
  },
};

/** 화면 문구를 고른다. 브라우저에서만 부른다 (서버에는 navigator가 없다). */
function pickStrings(): Strings {
  return STRINGS[navigator.language?.toLowerCase().startsWith('ko') ? 'ko' : 'en'];
}
