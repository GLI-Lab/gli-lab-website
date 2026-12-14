"use client"

import { usePathname } from 'next/navigation';
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react';
import { IoArrowUp, IoBulbOutline, IoChatbubbleEllipsesOutline, IoClose, IoRefresh, IoStop } from 'react-icons/io5';
import { LuMaximize2, LuMinimize2, LuRefreshCw, LuThumbsDown, LuThumbsUp } from 'react-icons/lu';

import type { ChatExampleCategory, ChatProfilePages } from '@/data/loaders/types';
import { CHAT_FOLLOW_UPS, CHAT_LIMITS, DEFAULT_CHAT_ENDPOINT, type ChatQuestionSource, type ChatRating } from '@/lib/chat/contract';
import { CORNER_INSET } from '@/lib/cornerInset';
import { useScrollToTopVisible } from '@/lib/useScrollToTopVisible';
import type { ChatFailure } from './chatApi';
import ChatMascot, { MASCOT_IMAGE_URL, type MascotMood } from './ChatMascot';
import { createExampleDeck, type ExampleDeck } from './exampleDeck';
import { pickExampleFollowUps } from './exampleFollowUps';
import LinkedText, { pendingLinkStart } from './LinkedText';
import { useChat, type UiMessage } from './useChat';

/**
 * 화면 오른쪽 아래의 챗봇. 캐릭터(ChatMascot)를 누르면 대화창이 열린다.
 * `src/app/layout.tsx`에 한 번 넣으면 Next.js가 그리는 모든 페이지에 뜬다. 관리자 화면(/admin/ 아래)만 예외다.
 * (next.config.mjs의 rewrites로 가져오는 강의 자료·교수 페이지는 layout을 거치지 않아 뜨지 않는다.)
 *
 * 쌓이는 순서: 캐릭터(말풍선 포함)와 대화창은 130으로, 사이트의 다른 것보다 앞에 온다.
 *   헤더(65)·모바일 메뉴(70)·모달(80, 90)과 링크에 마우스를 올리면 뜨는 카드(HoverCardLink의 120)보다 위다.
 *   토스트(tailwind.config.ts의 zIndex.toast, 1000)만 그 위에 온다. 캐릭터와 대화창은 값이 같고, 뒤에 그리는 캐릭터가 위다.
 *   연구 키워드 설명 창(src/components/Research/TopicKeywordDialog.tsx)도 넓은 화면에서는 모달과 같은 80이라 대화창이 그 앞에 온다
 *   (2026-12-14, 교수님 결정. 창을 띄워 둔 채 대화를 이어 갈 수 있다). 좁은 화면에서만 그 창이 140으로 캐릭터보다 앞이다.
 * 캐릭터의 자리는 화면 오른쪽 아래 구석이다 (오른쪽 여백 24px). ScrollToTop 버튼이 보이는 동안에는 그 자리를 내주고 버튼 바로 왼쪽에 선다
 * (오른쪽 여백 74px, 좁은 화면에서는 70px). 넓은 화면에서 대화창은 캐릭터 키만큼 위에 뜬다.
 *
 * 좁은 화면(폰, 폭 640px 미만)에서는 대화창이 아래에서 올라오는 시트다 (동영상 앱의 댓글 창처럼). 좌우와 아래가 화면에 붙고
 * 높이는 화면의 85%다. 뒤는 어둡게 덮이고(누르면 닫힌다) 뒤의 페이지 스크롤이 잠긴다. 머리말이나 (맨 위에 있는) 대화 목록을 잡고
 * 아래로 끌어 내려도 닫힌다.
 * 닫힐 때는 어떻게 닫든 (닫기 버튼, 어두운 바탕, 캐릭터, Esc, 끌어 내리기, 답변 속 링크) 같은 움직임으로 닫힌다 (아래의 close):
 *   좁은 화면에서는 시트가 화면 아래로 내려가고 어두운 바탕이 옅어진다. 넓은 화면에서는 열릴 때와 반대로 살짝 가라앉으며 옅어진다.
 * 시트 안의 순서가 넓은 화면과 반대다: 입력창이 머리말 바로 아래에 있고, 대화는 그 밑으로 최신 말풍선부터 거꾸로 놓인다
 * (맨 위가 최신 답, 그 아래가 그 질문, …, 맨 아래가 인사말).
 *   까닭은 화면 키보드다. 브라우저는 누른 입력칸이 키보드에 가려질 때 화면 전체를 위로 민다 (대화창이 통째로 떠오른다).
 *   입력창이 위에 있으면 가려지지 않아 아무것도 움직이지 않고, 키보드는 시트의 아래쪽을 덮기만 한다.
 *   그 아래쪽에 최신 답변이 놓이면 가려지므로, 최신 대화를 입력창 바로 밑에 둔다.
 *   (키보드 높이에 맞춰 코드로 창을 옮기는 방법은 쓰지 않는다. 높이는 키보드가 다 올라온 뒤에야 알 수 있어 창이 한 박자 늦게 움직인다.)
 * 캐릭터는 시트가 열려 있어도 제자리(화면 오른쪽 아래 구석)에서 시트 위에 보인다. 그 밑은 가장 오래된 대화다. 누르면 대화창이 닫힌다.
 *   시트가 ScrollToTop 버튼을 덮으므로, 그동안에는 버튼 옆이 아니라 구석에 선다.
 * 화면이 메인 커버(1600px)보다 넉넉히 넓으면 화면 오른쪽 끝을 따라가지 않고 커버 바로 오른쪽에 선다. ScrollToTop 버튼도 같다
 * (`src/lib/cornerInset.ts`).
 *
 * 넓은 화면에서는 대화창의 왼쪽·위쪽 가장자리(또는 왼쪽 위 모서리)를 끌어 크기를 바꿀 수 있다. 기본 크기의 3/4부터, 폭은 1.5배
 * 높이는 두 배까지, 그리고 화면에 들어가는 만큼까지다. 대화창이 오른쪽 아래에 붙어 있어서 왼쪽과 위쪽 가장자리만 움직인다. 바꾼 크기는 창을 닫았다 열어도 남고,
 * 새로고침해도 남는다.
 *
 * 새로고침하면 대화창이 그전의 모습대로 다시 뜬다: 열려 있었으면 열린 채로, 바꿔 둔 크기 그대로 (아래의 "창 상태 보관").
 * 대화 내용은 useChat이 되살린다. 입력칸에 쓰다 만 글은 되살리지 않는다.
 * 머리말의 "크게 보기" 버튼은 한 번에 가장 큰 크기로 키우고, 다시 누르면 누르기 전의 크기로 되돌린다. 버튼은 머리말 오른쪽에 있다:
 * 대화창의 오른쪽은 움직이지 않아서, 크기가 바뀌어도 버튼의 가로 위치는 그대로다 (창이 위로 커지면 버튼도 그만큼 올라간다).
 *
 * 끝까지 받은 가장 최근 답변 아래에는 평가 버튼(도움이 됐어요 / 안 됐어요)이 한 쌍 뜬다 (MessageBubble). 누르면 서버에 남고,
 * 관리자 화면(/admin/chatbot)에서 본다. 서버가 기록을 남기지 못하는 동안에는 뜨지 않는다.
 * 그 아래에는 이어서 물어볼 만한 질문이 버튼으로 뜬다 (많아야 둘: 가벼운 질문 하나, 연구실에 대한 진지한 질문 하나).
 * 모델이 답변과 함께 만든 것이고 (`src/lib/chat/followUps.ts`), 누르면 그 질문을 바로 보낸다.
 * 모델의 제안이 하나도 오지 않은 답변에는 그 자리에 예시 질문을 둘 골라 보여 준다 (exampleFollowUps.ts. 아래의 전구 버튼이 보여 주는 것과 같은 질문들이다).
 *
 * 입력 상자 맨 앞의 전구 버튼은 예시 질문을 펼친다. 한국어 화면에서는 펼칠 때마다 질문 풀(`src/data/chat-examples.yaml`)에서
 * 분류마다 하나씩 새로 골라 보여 준다 (exampleDeck.ts). 풀은 서버가 읽어 넘겨 주고, 고르는 일은 브라우저에서 한다.
 * 목록이 펼쳐져 있는 동안 전구 버튼 오른쪽에 새로고침 버튼이 생긴다. 누르면 목록을 접지 않고 질문만 새로 고른다.
 *
 * @param endpoint 챗봇 API 주소. API를 다른 서버로 옮기면 그 주소를 넘긴다.
 * @param examples 예시 질문 풀. `src/app/layout.tsx`가 getChatExamples()로 읽어 넘긴다. 넘기지 않거나 비어 있으면
 *   코드에 적힌 예시 질문을 보여 준다 (STRINGS의 suggestions).
 * @param profilePages 멤버 프로필 페이지의 경로와 이름. `src/app/layout.tsx`가 getChatProfilePages()로 읽어 넘긴다. 답변 속의 프로필 링크에
 *   그 멤버의 이름을 적는 데 쓴다 (LinkedText.tsx). 넘기지 않으면 프로필 링크에는 "Members"가 적힌다.
 */
export default function ChatWidget({
  endpoint = DEFAULT_CHAT_ENDPOINT,
  examples = NO_EXAMPLES,
  profilePages,
}: {
  endpoint?: string;
  examples?: readonly ChatExampleCategory[];
  profilePages?: ChatProfilePages;
}) {
  const [open, setOpen] = useState(false);
  // 예시 질문을 나눠 주는 패. 대화창을 닫았다 열어도 앞에서 보여 준 질문을 이어서 피하도록 여기서 든다 (ChatPanel은 닫히면 사라진다).
  // 처음 쓸 때 만들고, 받은 질문 풀이 바뀌면 (페이지를 서버에서 다시 받아 왔을 때) 새로 만든다.
  const exampleDeck = useRef<{ pool: readonly ChatExampleCategory[]; deck: ExampleDeck } | null>(null);
  /** 이번에 보여 줄 예시 질문들을 고른다. 풀이 비어 있으면 빈 목록이다. 버튼을 누른 때에만 부른다 (부를 때마다 결과가 다르다) */
  const dealExamples = () => {
    if (exampleDeck.current?.pool !== examples) exampleDeck.current = { pool: examples, deck: createExampleDeck(examples) };
    return exampleDeck.current.deck.deal();
  };
  // 한 번에 보여 주는 것보다 질문이 많은 분류가 있는지. 없으면 새로 골라도 같은 질문이라 새로고침 버튼을 두지 않는다 (풀이 비어 있을 때도 그렇다).
  const moreExamples = examples.some((category) => category.questions.length > category.show);
  // 사용자가 바꾼 대화창 크기(px). 바꾼 적이 없으면 null이고 기본 크기를 쓴다. 창을 닫아도 남도록 여기서 든다.
  const [panelSize, setPanelSize] = useState<PanelSize | null>(null);
  // "크게 보기" 버튼으로 가장 큰 크기가 되어 있는 동안에만 값이 있다: 버튼을 누르기 전의 크기 (null이면 기본 크기).
  // 그 밖에는 undefined다. 가장자리를 끌어 크기를 바꾸면 undefined로 돌아간다 (더는 "버튼으로 키운 상태"가 아니다).
  const [sizeBeforeMax, setSizeBeforeMax] = useState<PanelSize | null | undefined>(undefined);

  const resizeByDrag = (size: PanelSize) => {
    setPanelSize(size);
    setSizeBeforeMax(undefined);
  };
  /** "크게 보기" 버튼: 가장 큰 크기로 키우거나, 키우기 전의 크기로 되돌린다. maxSize는 지금 화면에서 가질 수 있는 가장 큰 크기다 */
  const toggleMaxSize = (maxSize: PanelSize) => {
    if (sizeBeforeMax !== undefined) {
      setPanelSize(sizeBeforeMax);
      setSizeBeforeMax(undefined);
      return;
    }
    // 끌어서 이미 가장 크게 키워 둔 상태면, 되돌아갈 크기는 기본 크기로 한다 (같은 크기로 되돌아가면 눌러도 아무 일이 없다).
    const alreadyMax = panelSize !== null && Math.abs(panelSize.w - maxSize.w) < 1 && Math.abs(panelSize.h - maxSize.h) < 1;
    setSizeBeforeMax(alreadyMax ? null : panelSize);
    setPanelSize(maxSize);
  };

  // 창 상태 보관 (아래의 savePanel, loadPanel): 새로고침하기 전의 열림 상태와 크기를 되살리고, 바뀔 때마다 적어 둔다.
  // 되살리기는 처음 그린 뒤에 한다. 서버가 그린 화면(닫힌 창)과 브라우저의 첫 화면이 같아야 하기 때문이다.
  // 그래서 열려 있던 창은 페이지가 뜬 직후에 나타난다. panelRestored는 되살리기 전의 처음 값이 저장된 값을 덮어쓰지 않게 막는다.
  const [panelRestored, setPanelRestored] = useState(false);
  /** 지금 열려 있는 창이 새로고침으로 되살아난 것인지 (사용자가 방금 연 것이 아니다). ChatPanel이 포커스를 둘지 정할 때 본다 */
  const reopenedRef = useRef(false);
  useEffect(() => {
    const saved = loadPanel();
    if (saved) {
      setOpen(saved.open);
      setPanelSize(saved.size);
      setSizeBeforeMax(saved.sizeBeforeMax);
      reopenedRef.current = saved.open;
    }
    setPanelRestored(true);
  }, []);
  useEffect(() => {
    if (panelRestored) savePanel(open, panelSize, sizeBeforeMax);
  }, [open, panelSize, sizeBeforeMax, panelRestored]);

  // 답변에 후속 질문이 하나도 붙어 오지 않았을 때 그 자리에 보여 줄 예시 질문을 고른다 (exampleFollowUps.ts). 답변이 끝날 때 useChat이 부른다.
  // 질문을 가져오는 곳은 전구 버튼과 같다 (ChatPanel의 toggleExamples): 한국어 화면은 질문 풀에서, 영어 화면이거나 풀이 비어 있으면 문구 묶음의 질문에서.
  // 패를 전구 버튼과 함께 쓰므로, 여기서 보여 준 질문은 바로 다음에 펼친 예시 목록에 다시 나오지 않는다.
  // 대신 고르려고 받은 한 화면 가운데 쓰지 않은 질문은 보여 주지 않은 채 그 바퀴에서 넘어간다 (다음 바퀴에 다시 나온다).
  const exampleFollowUps = (raised: readonly string[]) => {
    const t = pickStrings();
    const deal = () => {
      const dealt = t.lang === 'ko' ? dealExamples() : [];
      return dealt.length > 0 ? dealt : t.suggestions;
    };
    return pickExampleFollowUps(deal, raised, CHAT_FOLLOW_UPS.count);
  };
  // 대화는 여기서 들고 있어서, 창을 닫았다 열어도 남아 있다.
  const chat = useChat(endpoint, exampleFollowUps);
  const narrow = useNarrowScreen();
  // ScrollToTop 버튼이 보이면 구석 자리를 내준다. 좁은 화면에서 대화창이 열려 있는 동안은 예외다: 시트가 버튼을 덮어서 구석이 비어 있다.
  const cornerTaken = useScrollToTopVisible() && !(open && narrow);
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
  // 화면을 돌리거나 창 폭을 바꿔 넓은 화면이 되면 잠금이 풀린다 (narrow가 바뀐다).
  // 대화창이 열려 있는 사이에 페이지의 창(<dialog>)이 열렸으면 풀지 않는다. 답변 속의 연구 키워드 칩을 누르면 대화창이 닫히는 움직임이
  // 끝나기 전에 키워드 설명 창이 먼저 열려 스크롤을 잠그는데, 여기서 옛 값으로 되돌리면 그 창이 떠 있는 동안 뒤의 페이지가 움직인다.
  // 그때의 잠금은 그 창의 것이고, 그 창이 닫히면서 푼다 (src/components/Research/TopicKeywordDialog.tsx).
  useEffect(() => {
    if (!open || hidden || !narrow) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      if (document.querySelector('dialog[open]')) return;
      document.body.style.overflow = previous;
    };
  }, [open, hidden, narrow]);

  const panelRef = useRef<HTMLElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);
  /** 닫히는 움직임이 진행 중인지. 그동안 또 닫으라는 요청(버튼 연타 등)은 무시한다 */
  const closingRef = useRef(false);

  // 좁은 화면에서 열릴 때: 시트가 올라오는 동안 (ChatPanel의 useLayoutEffect) 어두운 바탕이 서서히 짙어진다.
  // 넓은 화면에서는 바탕이 그려지지 않는다 (sm:hidden).
  useLayoutEffect(() => {
    if (!open || prefersReducedMotion()) return;
    backdropRef.current?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: SHEET_ENTER_MS, easing: 'ease-out' });
  }, [open]);

  const finishClose = () => {
    closingRef.current = false;
    setOpen(false);
  };

  /**
   * 대화창을 닫는다. 닫히는 움직임을 보여 준 뒤에 화면에서 뺀다 ("동작 줄이기"를 켠 사용자에게는 바로 뺀다).
   *   좁은 화면: 시트가 화면 아래로 내려가고 어두운 바탕이 옅어진다.
   *   넓은 화면: 열릴 때(fadeUp)와 반대로, 살짝 가라앉으며 옅어진다.
   * 움직이는 동안에는 아직 열려 있는 것으로 친다 (open이 그대로다): 캐릭터와 스크롤 잠금은 움직임이 끝난 뒤에 바뀐다.
   * @param sheetOffset 좁은 화면에서 시트가 이미 끌려 내려와 있는 거리(px). 끌어 닫을 때 손을 놓은 자리에서 이어 내려간다
   */
  const close = (sheetOffset = 0) => {
    if (!open || closingRef.current) return;
    launcherRef.current?.focus();
    const panel = panelRef.current;
    if (!panel || prefersReducedMotion()) {
      finishClose();
      return;
    }
    closingRef.current = true;
    // 닫히는 움직임이 끝나기 전에 새로고침해도 닫힌 채로 시작하게, 닫힌 것으로 먼저 적어 둔다.
    savePanel(false, panelSize, sizeBeforeMax);

    // 끝난 모습을 요소에 적어 둔다. 움직임이 끝나고 화면에서 빠지기까지의 한순간에 원래 모습이 다시 보이지 않게 한다.
    let exit: Animation;
    if (narrow) {
      panel.style.transform = 'translateY(100%)';
      exit = panel.animate([{ transform: `translateY(${sheetOffset}px)` }, { transform: 'translateY(100%)' }], { duration: SHEET_EXIT_MS, easing: 'ease-in' });
      const backdrop = backdropRef.current;
      if (backdrop) {
        backdrop.style.opacity = '0';
        backdrop.animate([{ opacity: 1 }, { opacity: 0 }], { duration: SHEET_EXIT_MS, easing: 'ease-in' });
      }
    } else {
      panel.style.opacity = '0';
      exit = panel.animate(
        [
          { opacity: 1, transform: 'translateY(0)' },
          { opacity: 0, transform: 'translateY(10px)' },
        ],
        { duration: PANEL_EXIT_MS, easing: 'ease-in' },
      );
    }
    exit.onfinish = finishClose;
    exit.oncancel = finishClose;
  };
  const toggle = () => {
    if (open) {
      close();
      return;
    }
    reopenedRef.current = false;
    setOpen(true);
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
      {/* 좁은 화면에서는 대화창이 모달이다. 갤러리·프로필 모달처럼 뒤를 어둡게 덮고 (같은 색), 그 바탕을 누르면 닫힌다.
          넓은 화면에서는 그리지 않는다 (sm:hidden): 대화창이 구석에 떠 있고 옆의 페이지를 계속 쓸 수 있다. */}
      {open && (
        <div
          ref={backdropRef}
          aria-hidden="true"
          onClick={() => close()}
          className="fixed inset-0 z-[130] sm:hidden"
          style={{ backgroundColor: 'rgba(0,0,0,0.75)' }}
        />
      )}
      {/* 시트 아래로 이어지는 흰 바탕. 평소에는 화면 밖(바로 아래)에 있어 보이지 않는다.
          화면 키보드가 올라와 있는 동안 화면이 시트의 아래 끝보다 더 위로 밀리면 (브라우저에 따라 손으로 끌어 올릴 수 있다),
          시트 아래에 뒤의 페이지 대신 이것이 보인다. */}
      {open && <div aria-hidden="true" className="fixed inset-x-0 top-full z-[130] h-screen bg-white sm:hidden" />}
      {open && (
        <ChatPanel
          chat={chat}
          narrow={narrow}
          panelRef={panelRef}
          reopenedRef={reopenedRef}
          dealExamples={dealExamples}
          moreExamples={moreExamples}
          profilePages={profilePages}
          maximized={sizeBeforeMax !== undefined}
          onClose={close}
          onResize={resizeByDrag}
          onToggleMaxSize={toggleMaxSize}
        />
      )}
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

/**
 * 이 폭(px)보다 좁으면 "좁은 화면(폰)"이다. 대화창 className의 `sm:`(Tailwind의 sm = 640px)과 같은 기준이어야 한다:
 * 시트의 겉모양은 className이, 시트 안의 순서와 스크롤 잠금은 아래의 useNarrowScreen이 정한다.
 */
const NARROW_BELOW_PX = 640;
const NARROW_QUERY = `(max-width: ${NARROW_BELOW_PX - 1}px)`;

function subscribeNarrow(onChange: () => void) {
  const query = window.matchMedia(NARROW_QUERY);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

/** 지금 좁은 화면(폰)인지. 화면을 돌리거나 창 폭을 바꾸면 따라 바뀐다. 서버에서 그릴 때는 넓은 화면으로 본다. */
function useNarrowScreen(): boolean {
  return useSyncExternalStore(
    subscribeNarrow,
    () => window.matchMedia(NARROW_QUERY).matches,
    () => false,
  );
}

/** 사용자가 끌어서 정한 대화창 크기 (px) */
interface PanelSize {
  w: number;
  h: number;
}

/**
 * 넓은 화면에서 대화창의 기본 크기(rem)와, 끌어서 줄이고 키울 수 있는 배율. 줄일 때는 폭과 높이 모두 기본 크기의 3/4까지(297x445.5px),
 * 키울 때는 폭은 1.5배(594px), 높이는 두 배(1188px)까지다. 폭까지 두 배로 키우면 글줄이 너무 길어져 읽기 어렵다.
 * 기본 크기는 대화창 className의 `--chat-w`, `--chat-h` 기본값과 같아야 한다 (24.75rem = 396px, 37.125rem = 594px).
 */
const PANEL_WIDTH_REM = 24.75;
const PANEL_HEIGHT_REM = 37.125;
const PANEL_MIN_SCALE = 0.75;
const PANEL_MAX_WIDTH_SCALE = 1.5;
const PANEL_MAX_HEIGHT_SCALE = 2;

type ResizeEdge = 'left' | 'top' | 'corner';

/**
 * 넓은 화면에서 대화창이 지금 가질 수 있는 가장 작은 크기와 가장 큰 크기 (px). 기본 크기의 3/4부터, 폭은 1.5배 높이는 두 배까지다.
 * 다만 화면에 들어가는 한도는 넘지 않는다: 위쪽에 2rem, 왼쪽에 0.75rem을 남긴다 (대화창 className의 높이·최대 폭과 같은 값).
 * 화면이 아주 작으면 그 한도가 3/4 크기보다도 작다.
 */
function panelLimits(panel: HTMLElement): { min: PanelSize; max: PanelSize } {
  const rect = panel.getBoundingClientRect();
  const rem = rootFontSize();
  const roomAbove = rect.bottom - 2 * rem;
  const roomLeft = rect.right - 0.75 * rem;
  const baseW = PANEL_WIDTH_REM * rem;
  const baseH = PANEL_HEIGHT_REM * rem;
  const min = { w: Math.min(baseW * PANEL_MIN_SCALE, roomLeft), h: Math.min(baseH * PANEL_MIN_SCALE, roomAbove) };
  return {
    min,
    max: {
      w: Math.max(min.w, Math.min(baseW * PANEL_MAX_WIDTH_SCALE, roomLeft)),
      h: Math.max(min.h, Math.min(baseH * PANEL_MAX_HEIGHT_SCALE, roomAbove)),
    },
  };
}

/** 1rem이 몇 px인지 (보통 16) */
function rootFontSize(): number {
  return parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
}

/**
 * 창 상태 보관. 새로고침해도 대화창이 그전의 모습대로 다시 뜨도록, 열려 있는지와 사용자가 바꾼 크기를 탭의 저장소(sessionStorage)에
 * 적어 둔다. 대화 내용은 useChat이 따로 적는다 (useChat.ts의 "대화 보관"). 서버 요청은 없다.
 *   - 탭마다 따로이고, 탭을 닫으면 함께 사라진다.
 *   - 한 번도 열거나 크기를 바꾸지 않았으면 아무것도 남기지 않는다.
 *   - 저장소를 쓸 수 없으면 (꺼 둠, 가득 참) 조용히 넘어간다. 그때는 새로고침하면 닫힌 채 기본 크기로 시작한다.
 *   - 적어 두는 모양을 바꾸면 키 끝의 버전을 올린다. 옛 값은 읽히지 않고 탭이 닫힐 때 사라진다.
 */
const PANEL_STORAGE_KEY = 'gli-chat:panel:v1';

/** ChatWidget의 open, panelSize, sizeBeforeMax를 적어 둔다 */
function savePanel(open: boolean, size: PanelSize | null, sizeBeforeMax: PanelSize | null | undefined): void {
  try {
    if (!open && size === null && sizeBeforeMax === undefined) {
      window.sessionStorage.removeItem(PANEL_STORAGE_KEY);
      return;
    }
    // sizeBeforeMax의 undefined(키우지 않음)와 null(기본 크기에서 키움)은 JSON에서 구별되지 않아, 키웠는지를 따로 적는다.
    const saved = { open, size, maximized: sizeBeforeMax !== undefined, sizeBeforeMax: sizeBeforeMax ?? null };
    window.sessionStorage.setItem(PANEL_STORAGE_KEY, JSON.stringify(saved));
  } catch {
    // 저장소를 쓸 수 없다. 창은 그대로 쓸 수 있고, 새로고침에만 남지 않는다.
  }
}

/** 적어 둔 창 상태를 읽는다. 없거나 읽을 수 없으면 null이다. 저장소의 값은 믿지 않고 하나씩 확인한다 */
function loadPanel(): { open: boolean; size: PanelSize | null; sizeBeforeMax: PanelSize | null | undefined } | null {
  try {
    const raw = window.sessionStorage.getItem(PANEL_STORAGE_KEY);
    if (!raw) return null;
    const saved: unknown = JSON.parse(raw);
    if (typeof saved !== 'object' || saved === null) return null;
    const { open, size, maximized, sizeBeforeMax } = saved as Record<string, unknown>;
    const panelSize = readPanelSize(size);
    return {
      open: open === true,
      size: panelSize,
      // 가장 큰 크기 자체를 읽지 못했으면 "키운 상태"도 아니다.
      sizeBeforeMax: maximized === true && panelSize !== null ? readPanelSize(sizeBeforeMax) : undefined,
    };
  } catch {
    return null;
  }
}

/**
 * 저장소에서 읽은 크기. 크기가 아니면 null(기본 크기)이고, 끌어서 만들 수 있는 범위(기본 크기의 3/4부터, 폭 1.5배·높이 두 배까지)를
 * 벗어난 값은 그 안으로 당긴다. 지금 화면에 들어가는 만큼으로 줄이는 일은 대화창의 className이 한다 (화면이 전보다 작아졌어도 넘치지 않는다).
 */
function readPanelSize(value: unknown): PanelSize | null {
  if (typeof value !== 'object' || value === null) return null;
  const { w, h } = value as Record<string, unknown>;
  if (typeof w !== 'number' || typeof h !== 'number' || !Number.isFinite(w) || !Number.isFinite(h)) return null;
  const baseW = PANEL_WIDTH_REM * rootFontSize();
  const baseH = PANEL_HEIGHT_REM * rootFontSize();
  return {
    w: Math.min(Math.max(w, baseW * PANEL_MIN_SCALE), baseW * PANEL_MAX_WIDTH_SCALE),
    h: Math.min(Math.max(h, baseH * PANEL_MIN_SCALE), baseH * PANEL_MAX_HEIGHT_SCALE),
  };
}

/**
 * 좁은 화면에서 시트를 끌어 내려 닫는 기준.
 *   SHEET_DISMISS_PX       이만큼(px) 넘게 끌어 내리고 놓으면 닫힌다
 *   SHEET_FLICK_PX_PER_MS   덜 내렸어도 이 빠르기(px/ms)보다 빠르게 아래로 튕기면 닫힌다
 *   SHEET_FLICK_MIN_PX      다만 이만큼(px)은 움직였어야 튕긴 것으로 본다 (살짝 건드린 것은 아니다)
 *   SHEET_FLICK_WITHIN_MS   마지막으로 움직인 뒤 이 시간(ms) 안에 놓아야 튕긴 것이다
 */
const SHEET_DISMISS_PX = 120;
const SHEET_FLICK_PX_PER_MS = 0.5;
const SHEET_FLICK_MIN_PX = 24;
const SHEET_FLICK_WITHIN_MS = 100;

/**
 * 열리고 닫힐 때 움직이는 시간(ms).
 *   SHEET_ENTER_MS  좁은 화면에서 시트가 올라오는 시간. 어두운 바탕도 그동안 짙어진다
 *   SHEET_EXIT_MS   좁은 화면에서 시트가 내려가는 시간. 어두운 바탕도 그동안 옅어진다
 *   PANEL_EXIT_MS   넓은 화면에서 창이 가라앉으며 사라지는 시간 (나타나는 시간은 대화창 className의 200ms)
 */
const SHEET_ENTER_MS = 260;
const SHEET_EXIT_MS = 200;
const PANEL_EXIT_MS = 150;

/** 기기에서 "동작 줄이기"를 켰는지. 켰으면 움직임 없이 바로 나타나고 사라진다 */
const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** 시트를 끄는 중의 정보: 시작한 곳, 그리고 놓는 순간의 빠르기를 알기 위한 직전 위치·시각 (px, ms, px/ms) */
interface SheetDrag {
  startY: number;
  lastY: number;
  lastTime: number;
  speed: number;
}

function startSheetDrag(y: number, time: number): SheetDrag {
  return { startY: y, lastY: y, lastTime: time, speed: 0 };
}

/** 끄는 동안: 시트를 손가락 위치로 옮긴다. state를 거치지 않고 시트에 바로 적는다 (움직일 때마다 대화창 전체를 다시 그리지 않게). */
function dragSheetTo(panel: HTMLElement, drag: SheetDrag, y: number, time: number) {
  const elapsed = time - drag.lastTime;
  if (elapsed > 0) {
    drag.speed = (y - drag.lastY) / elapsed;
    drag.lastY = y;
    drag.lastTime = time;
  }
  // 위로는 끌려 올라가지 않는다.
  panel.style.transform = `translateY(${Math.max(0, y - drag.startY)}px)`;
}

/**
 * 놓았을 때: 충분히 내렸거나 아래로 튕겼으면 dismiss를 부르고 (닫히는 움직임은 ChatWidget의 close가 놓은 자리에서 이어 간다),
 * 아니면 제자리로 돌아온다.
 * @param canceled 놓은 것이 아니라 브라우저가 터치를 가져갔다. 그때는 닫지 않는다
 * @param dismiss 닫기. 시트가 내려와 있는 거리(px)를 넘겨받는다
 */
function endSheetDrag(panel: HTMLElement, drag: SheetDrag, y: number, time: number, canceled: boolean, dismiss: (sheetOffset: number) => void) {
  const moved = Math.max(0, y - drag.startY);
  // 손가락을 멈췄다가 놓았으면 튕긴 것이 아니다.
  const speed = time - drag.lastTime > SHEET_FLICK_WITHIN_MS ? 0 : drag.speed;
  if (!canceled && (moved > SHEET_DISMISS_PX || (moved > SHEET_FLICK_MIN_PX && speed > SHEET_FLICK_PX_PER_MS))) {
    dismiss(moved);
    return;
  }
  panel.style.transform = '';
  if (moved > 0 && !prefersReducedMotion()) {
    panel.animate([{ transform: `translateY(${moved}px)` }, { transform: 'translateY(0)' }], { duration: 200, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' });
  }
}

/** 입력칸이 늘어나는 최대 높이(px). 넘으면 입력칸 안에서 스크롤된다. */
const INPUT_MAX_HEIGHT = 120;

/** 예시 질문 풀을 받지 못했을 때의 값. 그릴 때마다 새 배열을 만들지 않게 한 번만 만들어 둔다 (ChatWidget이 풀이 바뀌었는지를 이 값으로 본다) */
const NO_EXAMPLES: readonly ChatExampleCategory[] = [];

/**
 * 대화창. 버튼을 누르거나 새로고침 전의 상태를 되살린 뒤에야 (둘 다 브라우저에서 일어난다) 그려지므로 서버에서는 그려지지 않는다.
 * 그래서 브라우저 언어(navigator.language)를 바로 읽어도 서버·브라우저 결과가 어긋날 일이 없다.
 */
function ChatPanel({
  chat,
  narrow,
  panelRef,
  reopenedRef,
  dealExamples,
  moreExamples,
  profilePages,
  maximized,
  onClose,
  onResize,
  onToggleMaxSize,
}: {
  chat: ReturnType<typeof useChat>;
  /** 좁은 화면(폰)인지. 그때는 입력창이 위에 오고 대화가 최신 것부터 놓인다 (ChatWidget의 머리말 참고) */
  narrow: boolean;
  /** 대화창 요소. 닫히는 움직임을 주는 ChatWidget이 함께 쓴다 */
  panelRef: RefObject<HTMLElement | null>;
  /** 이 창이 새로고침으로 되살아난 것인지 (사용자가 방금 연 것이 아니다). 그때는 넓은 화면에서 포커스를 가져오지 않는다 */
  reopenedRef: RefObject<boolean>;
  /** 질문 풀에서 이번에 보여 줄 예시 질문들을 고른다 (ChatWidget의 dealExamples). 풀이 비어 있으면 빈 목록을 준다 */
  dealExamples: () => string[];
  /** 질문 풀에 한 번에 보여 주는 것보다 많은 질문이 있는지. 그때에만 새로고침 버튼을 둔다 */
  moreExamples: boolean;
  /** 멤버 프로필 페이지의 경로와 이름. 답변 속의 프로필 링크에 이름을 적는 데 쓴다 (LinkedText) */
  profilePages?: ChatProfilePages;
  /** 닫는다. sheetOffset은 좁은 화면에서 시트가 이미 끌려 내려와 있는 거리(px)다 (끌어 닫을 때) */
  onClose: (sheetOffset?: number) => void;
  /** 사용자가 가장자리를 끌어 크기를 바꿀 때마다 부른다 */
  onResize: (size: PanelSize) => void;
  /** "크게 보기" 버튼으로 가장 큰 크기가 되어 있는지. 그동안 버튼은 "원래 크기로"가 된다 */
  maximized: boolean;
  /** "크게 보기" 버튼을 누르면 부른다. 지금 화면에서 가질 수 있는 가장 큰 크기를 넘긴다 */
  onToggleMaxSize: (maxSize: PanelSize) => void;
}) {
  const [t] = useState(pickStrings);
  const [draft, setDraft] = useState('');
  /** 펼쳐 놓은 예시 질문들. 접혀 있는 동안은 null이다 (처음에는 접혀 있다). 펼칠 때(toggleExamples)와 새로고침 버튼을 누를 때(refreshExamples) 새로 고른다 */
  const [exampleQuestions, setExampleQuestions] = useState<string[] | null>(null);
  const showExamples = exampleQuestions !== null;
  const { usage } = chat;

  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  /** 전구 버튼과 그 옆의 새로고침 버튼. 새로고침 버튼이 사라질 때 포커스를 전구 버튼으로 옮기는 데 쓴다 (toggleExamples) */
  const bulbRef = useRef<HTMLButtonElement>(null);
  const refreshRef = useRef<HTMLButtonElement>(null);
  /** 넓은 화면: 목록이 맨 아래(최신 대화)에 붙어 있는지. 사용자가 위로 올려 읽는 중이면 새 글자가 와도 끌어내리지 않는다. */
  const stickToBottom = useRef(true);
  /** 좁은 화면: 방금 질문을 보냈는지. 그 질문이 그려지면 목록을 맨 위(최신 대화)로 올린다. */
  const jumpToTop = useRef(false);

  // 열리면 바로 입력할 수 있게 입력칸에 포커스를 둔다.
  // 터치 기기에서는 두지 않는다: 화면 키보드가 올라와 대화창을 가린다. 그때는 대화창 자체에 두고, 입력칸을 누르면 키보드가 올라온다.
  // 새로고침으로 되살아난 창은 넓은 화면에서 포커스를 가져오지 않는다. 사용자가 연 것이 아니고, 페이지가 뜨자마자 포커스가
  // 구석의 입력칸에 가 있으면 키보드로 페이지를 넘기거나 처음부터 읽어 가는 데 방해가 된다. 좁은 화면에서는 시트가 화면을 덮으므로 그대로 둔다.
  useEffect(() => {
    if (reopenedRef.current && !window.matchMedia(NARROW_QUERY).matches) return;
    const touchDevice = window.matchMedia('(pointer: coarse)').matches;
    (touchDevice ? panelRef.current : inputRef.current)?.focus();
  }, []);

  // 화면 배치가 정해지거나 바뀌면 (열릴 때, 화면을 돌릴 때) 최신 대화가 있는 쪽 끝을 보여 준다: 넓은 화면은 맨 아래, 좁은 화면은 맨 위.
  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    stickToBottom.current = true;
    list.scrollTop = narrow ? 0 : list.scrollHeight;
  }, [narrow]);

  // 넓은 화면: 맨 아래를 보고 있었으면 새 글자가 올 때마다 따라 내려간다.
  //   exampleQuestions: 예시 질문을 펼치거나 접거나 새로 고르면 (줄 수가 달라진다) 대화 목록의 높이가 바뀐다. 그때도 계속 맨 아래가 보이게 한다.
  // 좁은 화면: 답변이 입력창 바로 밑에서 아래로 자라므로 (질문을 밑으로 밀어낸다) 따라갈 것이 없다. 질문을 보낸 때에만 맨 위로 올린다
  //   (지난 대화를 내려 읽다가 보냈으면 새 질문이 보이지 않는다).
  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    if (!narrow) {
      if (stickToBottom.current) list.scrollTop = list.scrollHeight;
    } else if (jumpToTop.current) {
      list.scrollTop = 0;
    }
    jumpToTop.current = false;
  }, [chat.messages, exampleQuestions, narrow]);

  // 좁은 화면에서는 시트가 화면 아래에서 밀려 올라온다. "동작 줄이기"를 켠 사용자에게는 바로 나타난다.
  // (넓은 화면의 떠오르는 움직임은 className의 sm:animate-fade-up이다.) 열릴 때 한 번만 한다.
  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (!panel || !window.matchMedia(NARROW_QUERY).matches) return;
    if (prefersReducedMotion()) return;
    panel.animate([{ transform: 'translateY(100%)' }, { transform: 'translateY(0)' }], { duration: SHEET_ENTER_MS, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' });
  }, []);

  // 입력칸 높이를 내용에 맞춘다.
  useEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    input.style.height = 'auto';
    input.style.height = `${Math.min(input.scrollHeight, INPUT_MAX_HEIGHT)}px`;
  }, [draft]);

  /** 질문을 보낼 때 부른다. 보낸 질문과 그 답이 보이도록, 목록을 최신 대화 쪽 끝으로 옮기게 해 둔다 (옮기는 것은 위의 useEffect다). */
  const showNewest = () => {
    stickToBottom.current = true;
    jumpToTop.current = true;
  };

  // 보내기·멈춤 버튼은 누른 직후 서로 바뀌며 사라진다. 포커스가 사라진 버튼에 남으면 Esc와 Tab이 먹지 않으므로,
  // 누를 때마다 포커스를 입력칸으로 돌려놓는다.
  const submit = () => {
    inputRef.current?.focus();
    if (!draft.trim() || chat.busy) return;
    showNewest();
    chat.send(draft, 'typed');
    setDraft('');
  };

  // 예시 질문이나 답변 아래의 후속 질문을 누르면 그 질문을 바로 보내고 예시 목록을 접는다 (입력칸에 적던 글은 그대로 둔다).
  // 누른 버튼은 사라지므로 포커스를 옮겨 둔다. 터치 기기에서는 입력칸 대신 창으로 옮긴다 (입력칸이면 키보드가 올라와 답변을 가린다).
  // source는 어느 버튼이었는지다 (예시 질문, 후속 질문). 서버가 기록에 남긴다. 답변 아래의 버튼은 모델이 제안한 질문이면 후속 질문,
  // 제안이 없어서 대신 채운 예시 질문이면 예시 질문이다 (MessageBubble이 가려서 넘긴다).
  const ask = (question: string, source: ChatQuestionSource) => {
    const touchDevice = window.matchMedia('(pointer: coarse)').matches;
    (touchDevice ? panelRef.current : inputRef.current)?.focus();
    if (chat.busy) return;
    setExampleQuestions(null);
    showNewest();
    chat.send(question, source);
  };

  // 전구 버튼: 예시 질문을 펼치거나 접는다. 펼칠 때마다 보여 줄 질문을 새로 고른다.
  //   한국어 화면: 질문 풀(chat-examples.yaml)에서 분류마다 고른다. 풀이 비어 있으면 (파일을 읽지 못했다) 문구 묶음의 질문을 쓴다.
  //   영어 화면: 풀이 한국어로만 적혀 있어서, 문구 묶음의 질문을 늘 그대로 쓴다.
  const toggleExamples = () => {
    if (showExamples) {
      // 접으면 새로고침 버튼도 사라진다. 포커스가 거기 있었으면 전구 버튼으로 옮긴다 (사라진 버튼에 두면 포커스가 창 밖으로 나가 Esc로 닫히지 않는다).
      if (document.activeElement === refreshRef.current) bulbRef.current?.focus();
      setExampleQuestions(null);
      return;
    }
    const dealt = t.lang === 'ko' ? dealExamples() : [];
    setExampleQuestions(dealt.length > 0 ? dealt : t.suggestions);
  };

  // 새로고침 버튼 (전구 버튼 오른쪽): 목록을 펼쳐 둔 채로 질문만 새로 고른다. 풀에서 고르는 화면(한국어)이고 풀에 더 보여 줄 질문이 있을 때에만 버튼이 생긴다.
  // 누른 버튼은 그 자리에 남으므로 포커스도 그대로다 (키보드로 이어서 누를 수 있다).
  const canRefreshExamples = t.lang === 'ko' && moreExamples;
  const refreshExamples = () => {
    const dealt = dealExamples();
    if (dealt.length > 0) setExampleQuestions(dealt);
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
    resizeRef.current = {
      edge,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startW: rect.width,
      startH: rect.height,
      ...panelLimits(panel),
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
    keepBottomInView();
  };

  /** 대화창의 높이가 바뀐 뒤에 부른다. 맨 아래(최신 대화)를 보고 있었다면 계속 맨 아래가 보이게 한다. */
  const keepBottomInView = () => {
    requestAnimationFrame(() => {
      const list = listRef.current;
      if (list && stickToBottom.current) list.scrollTop = list.scrollHeight;
    });
  };

  // "크게 보기" 버튼. 지금 화면에서 가질 수 있는 가장 큰 크기를 재서 넘긴다 (키울지 되돌릴지는 ChatWidget이 정한다).
  const toggleMaxSize = () => {
    const panel = panelRef.current;
    if (!panel) return;
    onToggleMaxSize(panelLimits(panel).max);
    keepBottomInView();
  };

  const endResize = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (resizeRef.current?.pointerId === event.pointerId) resizeRef.current = null;
  };

  // 좁은 화면에서는 대화창이 페이지를 거의 다 덮는다. 답변 속의 사이트 링크를 누르면 창을 닫아, 옮겨 간 페이지가 보이게 한다.
  // 대화는 남아 있어서 다시 열면 이어진다. 넓은 화면에서는 창을 그대로 둔다 (옆의 페이지가 바뀌는 것이 보인다).
  // 연구 키워드 칩(누르면 설명 창이 뜬다)도 같다: 좁은 화면에서는 대화창이 닫히고, 설명 창을 닫아도 대화창은 닫힌 채로 있다
  // (2026-12-14, 교수님 결정. 대화로 되돌아오게 하지 않는다). 넓은 화면에서는 대화창이 남아 설명 창 앞에 보인다.
  const leaveForPage = () => {
    if (narrow) onClose();
  };

  // ---- 끌어 내려 닫기 (좁은 화면). 시트를 잡고 아래로 끌면 손가락을 따라 내려간다.
  // 놓았을 때 충분히 내려와 있거나 (SHEET_DISMISS_PX) 아래로 빠르게 튕겼으면 (SHEET_FLICK_PX_PER_MS) 마저 내려가며 닫히고, 아니면 제자리로 돌아온다.
  // 잡을 수 있는 곳은 둘이다. 시트를 옮기고 놓는 일은 둘이 같은 함수를 쓴다 (이 컴포넌트 위의 startSheetDrag, dragSheetTo, endSheetDrag).
  //   머리말: 어디서든 끌 수 있다 (바로 아래의 포인터 처리). 버튼(지우기, 닫기)에서 시작한 것은 끌기로 치지 않는다.
  //   대화 목록: 목록이 맨 위에 있을 때 아래로 끌면 시트가 내려온다. 그 밖에는 목록이 스크롤된다 (그 아래의 useEffect).
  /** 머리말을 끄는 중의 정보 */
  const headerDragRef = useRef<{ pointerId: number; drag: SheetDrag } | null>(null);

  const startHeaderDrag = (event: ReactPointerEvent<HTMLElement>) => {
    if (!narrow || event.button !== 0 || (event.target as Element).closest('button')) return;
    // 포인터를 머리말에 붙잡아 둔다. 손가락이 머리말을 벗어나 내려가도 계속 따라온다.
    event.currentTarget.setPointerCapture(event.pointerId);
    headerDragRef.current = { pointerId: event.pointerId, drag: startSheetDrag(event.clientY, event.timeStamp) };
  };

  const moveHeaderDrag = (event: ReactPointerEvent<HTMLElement>) => {
    const held = headerDragRef.current;
    const panel = panelRef.current;
    if (!held || !panel || event.pointerId !== held.pointerId) return;
    dragSheetTo(panel, held.drag, event.clientY, event.timeStamp);
  };

  const endHeaderDrag = (event: ReactPointerEvent<HTMLElement>) => {
    const held = headerDragRef.current;
    const panel = panelRef.current;
    if (!held || !panel || event.pointerId !== held.pointerId) return;
    headerDragRef.current = null;
    // pointercancel(브라우저가 터치를 가져감)은 놓은 것이 아니므로 닫지 않는다.
    endSheetDrag(panel, held.drag, event.clientY, event.timeStamp, event.type !== 'pointerup', onClose);
  };

  // 대화 목록에서 끌기. 목록은 스크롤되는 곳이라 터치마다 "스크롤인지 끌기인지"를 첫 움직임에서 정한다:
  // 터치를 시작할 때 목록이 맨 위에 있었고 손가락이 (옆보다) 아래로 움직이면 끌기, 아니면 스크롤이다. 한번 정하면 손을 뗄 때까지 바꾸지 않는다.
  // 끌기로 정하면 브라우저의 스크롤을 막는다 (preventDefault). 그러려면 touchmove를 passive가 아니게 달아야 하는데,
  // React의 onTouchMove는 passive라 막을 수 없어서 여기서 직접 단다.
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });
  useEffect(() => {
    const list = listRef.current;
    const panel = panelRef.current;
    if (!narrow || !list || !panel) return;

    let startX = 0;
    let startY = 0;
    let wasAtTop = false;
    let decided = false;
    let drag: SheetDrag | null = null;

    const release = (y: number, time: number, canceled: boolean) => {
      if (drag) endSheetDrag(panel, drag, y, time, canceled, (sheetOffset) => onCloseRef.current(sheetOffset));
      drag = null;
    };
    const onStart = (event: TouchEvent) => {
      // 손가락이 하나 더 닿으면 (두 손가락) 끌기를 그만두고 제자리로 돌린다.
      if (event.touches.length !== 1) {
        release(drag?.lastY ?? 0, event.timeStamp, true);
        decided = true;
        return;
      }
      startX = event.touches[0].clientX;
      startY = event.touches[0].clientY;
      wasAtTop = list.scrollTop <= 0;
      decided = false;
    };
    const onMove = (event: TouchEvent) => {
      const touch = event.touches[0];
      if (!touch) return;
      if (!decided) {
        const dx = touch.clientX - startX;
        const dy = touch.clientY - startY;
        if (dx === 0 && dy === 0) return;
        decided = true;
        if (wasAtTop && dy > 0 && dy >= Math.abs(dx)) drag = startSheetDrag(startY, event.timeStamp);
      }
      if (!drag) return;
      if (event.cancelable) event.preventDefault();
      dragSheetTo(panel, drag, touch.clientY, event.timeStamp);
    };
    const onEnd = (event: TouchEvent) => {
      if (event.touches.length > 0) return; // 아직 닿아 있는 손가락이 있다.
      release(event.changedTouches[0]?.clientY ?? drag?.lastY ?? 0, event.timeStamp, event.type === 'touchcancel');
    };

    list.addEventListener('touchstart', onStart, { passive: true });
    list.addEventListener('touchmove', onMove, { passive: false });
    list.addEventListener('touchend', onEnd);
    list.addEventListener('touchcancel', onEnd);
    return () => {
      list.removeEventListener('touchstart', onStart);
      list.removeEventListener('touchmove', onMove);
      list.removeEventListener('touchend', onEnd);
      list.removeEventListener('touchcancel', onEnd);
      // 끄는 도중에 화면이 넓어졌으면 (폰을 돌림) 시트를 제자리에 둔다.
      if (drag) panel.style.transform = '';
    };
  }, [narrow]);

  /** 손잡이 셋이 함께 쓰는 속성. 넓은 화면에서만 보이고(sm:block), 화면 읽기 프로그램에는 알리지 않는다. */
  const resizeHandle = (edge: ResizeEdge) => ({
    'aria-hidden': true,
    onPointerDown: startResize(edge),
    onPointerMove: moveResize,
    onPointerUp: endResize,
    onPointerCancel: endResize,
  });

  // 대화 목록에 그릴 것: 인사말(대화의 첫마디)과, 주고받은 말풍선들.
  //   넓은 화면: 시간 순서대로 위에서 아래로. 인사말이 맨 위, 최신 말풍선이 맨 아래(입력창 바로 위)다.
  //   좁은 화면: 통째로 거꾸로, 아래에서 위로. 인사말이 늘 맨 아래이고 그 위에 첫 질문, 그 위에 그 답, … 최신 말풍선이 맨 위(입력창 바로 아래)다.
  //     대화가 쌓일수록 인사말과 지난 대화가 아래로 밀려 내려간다.
  //     맨 끝의 여백(pb-20)은 구석에 선 캐릭터(키 71.5px)의 자리다. 끝까지 내리면 마지막 말풍선(인사말)이 캐릭터 위로 올라온다.
  //     맨 위의 여백은 넓은 화면(16px)보다 좁다 (8px. 입력 상자와 구분선 사이, 말풍선 사이와 같은 값이다).
  // 말풍선 사이는 어디서나 8px이다.
  const intro = (
    <Bubble key="intro" role="assistant">
      {t.intro}
    </Bubble>
  );
  // 평가 버튼과 후속 질문은 맨 마지막 말풍선이 끝까지 받은 답변일 때 그 아래에만 둔다 (MessageBubble).
  // 그래서 화면에는 늘 한 벌만 보이고, 다음 질문을 보내면 사라진다.
  const lastMessageId = chat.messages[chat.messages.length - 1]?.id;
  const bubbles = chat.messages.map((message) => (
    <MessageBubble
      key={message.id}
      message={message}
      t={t}
      onSiteLink={leaveForPage}
      profilePages={profilePages}
      onRate={message.id === lastMessageId ? (rating) => chat.rate(message.id, rating) : undefined}
      onAsk={message.id === lastMessageId ? ask : undefined}
    />
  ));
  const list = (
    <div
      key="list"
      ref={listRef}
      role="log"
      aria-live="polite"
      aria-busy={chat.busy}
      onScroll={(event) => {
        const box = event.currentTarget;
        stickToBottom.current = box.scrollHeight - box.scrollTop - box.clientHeight < 48;
      }}
      // 스크롤바를 얇게: scrollbar-width는 Firefox와 요즘 Chrome이, ::-webkit-scrollbar는 Safari가 따른다.
      className={`flex-1 overflow-y-auto overscroll-contain space-y-2 bg-background-secondary px-3 ${narrow ? 'pb-20 pt-2' : 'py-4'}
        [scrollbar-color:#d1d5db_transparent] [scrollbar-width:thin]
        [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-gray-300 [&::-webkit-scrollbar]:w-1.5`}
    >
      {narrow ? [...bubbles.reverse(), intro] : [intro, ...bubbles]}
    </div>
  );

  // 예시 질문. 입력 상자 맨 앞의 전구 버튼을 누르면 펼쳐진다. 대화 중에도 쓸 수 있다. 어떤 질문이 뜨는지는 toggleExamples가 정한다.
  // 입력 상자에서 대화 목록 반대쪽으로 펼쳐진다 (넓은 화면은 입력 상자 위, 좁은 화면은 아래). 입력 영역 안에 있어서
  // 대화 목록과는 구분선으로 나뉘고, 스크롤되는 말풍선과 붙어 보이지 않는다. 줄마다 가운데로 모은다 (justify-center).
  const examples = exampleQuestions && (
    <div
      id="chat-examples"
      role="group"
      aria-label={t.suggestionsLabel}
      className={`flex flex-wrap justify-center gap-1.5 ${narrow ? 'pb-0.5 pt-2' : 'pb-2 pt-0.5'}`}
    >
      {exampleQuestions.map((question) => (
        <button
          key={question}
          type="button"
          // 답변을 받는 중에는 새 질문을 보낼 수 없다.
          disabled={chat.busy}
          onClick={() => ask(question, 'example')}
          className={QUESTION_CHIP}
        >
          {question}
        </button>
      ))}
    </div>
  );

  const form = (
    <form
      key="form"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
      // 대화 목록과 맞닿는 쪽에 구분선을 둔다: 넓은 화면은 위, 좁은 화면은 아래.
      className={`border-border-primary bg-white p-2 ${narrow ? 'border-b' : 'border-t'}`}
    >
      {!narrow && examples}
      <div className="flex items-end gap-2 rounded-xl border border-border-secondary p-1 transition focus-within:border-brand-primary">
        {/* 예시 질문을 펼치고 접는 전구 버튼 (글자는 없고, 이름은 aria-label과 title에 있다). 보내기 버튼과 같은 크기이고, 입력칸이 여러 줄로 늘어나도 아래쪽에 붙어 있다.
            평소에는 회색 테두리에 회색 전구이고 바탕은 없다. 마우스를 올리거나 펼쳐져 있는 동안은 테두리와 전구가 초록색이 된다. */}
        <button
          ref={bulbRef}
          type="button"
          onClick={toggleExamples}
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
        {/* 예시 질문을 새로 고르는 버튼 (canRefreshExamples 참고). 목록이 펼쳐져 있는 동안에만 전구 버튼 오른쪽에 생긴다. 크기는 전구 버튼과 같고(28px)
            모양은 일부러 다르게 했다: 전구는 테두리가 있는 둥근 네모, 이 버튼은 테두리 없이 옅은 초록 바탕의 동그라미다. 둘이 같은 모양이면
            이 버튼이 전구 버튼의 꺼진 상태처럼 보인다. 마우스를 올리면 바탕이 조금 진해진다.
            목록 안에 두지 않는 것은 자리가 움직이지 않게 하려는 것이다: 질문들은 새로 고를 때마다 줄바꿈과 줄 수가 달라지지만 입력 상자의 이 자리는 그대로여서
            이어서 누르기 쉽다. 생기는 동안 입력칸이 36px 좁아지는데, 그때는 질문을 고르는 중이라 글을 쓰고 있지 않다.
            답변을 받는 중에도 누를 수 있다 (질문을 보내는 것이 아니라 목록만 바꾼다). */}
        {showExamples && canRefreshExamples && (
          <button
            ref={refreshRef}
            type="button"
            onClick={refreshExamples}
            aria-controls="chat-examples"
            aria-label={t.refreshExamples}
            title={t.refreshExamples}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-primary/10 text-brand-primary transition hover:bg-brand-primary/20"
          >
            <LuRefreshCw size={15} aria-hidden="true" />
          </button>
        )}
        {/* 글자 크기: 좁은 화면(폰)은 16px. 그보다 작으면 iOS Safari가 입력칸을 누를 때 화면을 확대한다.
            넓은 화면은 15px이다 (말풍선 14.5px보다 조금 크다). 줄 높이 20px에 위아래 여백 4px씩이어서, 한 줄일 때의 높이가 양옆 버튼(28px)과 같다. */}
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
          className="min-w-0 flex-1 resize-none bg-transparent py-0.5 text-base leading-snug text-text-primary placeholder:text-text-muted focus:outline-none sm:py-1 sm:text-[15px] sm:leading-5"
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
      {narrow && examples}
    </form>
  );

  return (
    // tabIndex={-1}: 대화 내용처럼 포커스를 받지 않는 곳을 눌러도 포커스가 창 안에 남아 Esc로 닫을 수 있다 (Esc는 ChatWidget이 받는다).
    <section
      ref={panelRef}
      role="dialog"
      aria-label={t.title}
      tabIndex={-1}
      // 좁은 화면: 아래에서 올라오는 시트. 좌우와 아래가 화면에 붙고, 위쪽 모서리만 둥글다 (24px. 떠 있는 창의 16px보다 둥글다).
      //   높이는 화면의 85%라 위로 어두운 바탕이 보인다.
      //   올라오는 움직임은 위의 useLayoutEffect가 준다.
      // 넓은 화면: 구석에 떠 있는 창. 아래 여백 = 캐릭터가 화면 아래에서 떠 있는 높이(8px) + 캐릭터 키(97.5px) + 틈.
      //   높이는 화면에서 그만큼과 위쪽 틈을 뺀 값까지.
      // 테두리 선은 없다. 옅은 회색 선을 두르면 초록 머리말 둘레에서 흰 줄처럼 보인다. 경계는 그림자(shadow-2xl)가 만든다.
      //   넓은 화면에서는 흰 페이지 위에서 위쪽과 옆의 경계가 흐려지지 않게 아주 옅은 어두운 선을 바깥에 두른다 (sm:ring-1, 검정 5%).
      //   좁은 화면에서는 뒤가 어두운 바탕이라 필요 없다.
      className="fixed inset-x-0 bottom-0 z-[130] flex h-[85dvh] flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl outline-none
        sm:bottom-[7.125rem] sm:left-auto sm:right-[var(--chat-right,1.5rem)] sm:h-[min(var(--chat-h,37.125rem),calc(100dvh_-_9.125rem))]
        sm:w-[var(--chat-w,24.75rem)] sm:max-w-[calc(100vw_-_var(--chat-right,1.5rem)_-_0.75rem)] sm:rounded-2xl sm:ring-1 sm:ring-black/5
        sm:animate-fade-up sm:[animation-duration:200ms] motion-reduce:animate-none"
    >
      {/* 크기 조절 손잡이: 왼쪽 가장자리(폭), 위쪽 가장자리(높이), 왼쪽 위 모서리(둘 다). 마우스를 올리면 옅게 표시된다.
          위쪽 손잡이의 두께(4px)는 머리말의 위 여백과 같아서 머리말의 버튼을 가리지 않는다. */}
      <div {...resizeHandle('left')} className="absolute inset-y-0 left-0 z-10 hidden w-1.5 cursor-ew-resize touch-none transition-colors hover:bg-brand-primary/30 sm:block" />
      <div {...resizeHandle('top')} className="absolute inset-x-0 top-0 z-10 hidden h-1 cursor-ns-resize touch-none transition-colors hover:bg-white/40 sm:block" />
      {/* 모서리는 둥글게 깎여 있어(16px) 바깥쪽 귀퉁이는 눌리지 않는다. 그 안쪽까지 덮도록 20px로 둔다. */}
      <div {...resizeHandle('corner')} className="absolute left-0 top-0 z-20 hidden h-5 w-5 cursor-nwse-resize touch-none sm:block" />
      {/* 좁은 화면에서는 머리말을 잡고 아래로 끌어 닫을 수 있다 (위의 startHeaderDrag). max-sm:touch-none: 여기서 시작한 터치로는
          브라우저가 스크롤이나 "당겨서 새로고침"을 하지 않고 끌기를 넘겨준다. */}
      <header
        onPointerDown={startHeaderDrag}
        onPointerMove={moveHeaderDrag}
        onPointerUp={endHeaderDrag}
        onPointerCancel={endHeaderDrag}
        className="relative flex items-center justify-between gap-2 bg-brand-primary py-1 pl-4 pr-2 text-white max-sm:touch-none"
      >
        {/* 끌 수 있다는 표시 (좁은 화면에만). 머리말 위쪽 가운데의 빈 곳에 놓여서 머리말의 높이를 바꾸지 않는다. */}
        <span aria-hidden="true" className="pointer-events-none absolute left-1/2 top-[5px] h-1 w-9 -translate-x-1/2 rounded-full bg-white/50 sm:hidden" />
        {/* 아주 좁은 화면(320px)에서 사용량 표시까지 한 줄에 들어가지 않으면, 줄을 바꾸지 않고 제목 끝을 줄인다. */}
        <h2 className="min-w-0 truncate text-[15px] font-semibold sm:text-[15.5px]">{t.title}</h2>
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
          {/* 크게 보기 ↔ 원래 크기로. 넓은 화면에만 있다 (좁은 화면의 시트는 크기가 정해져 있다).
              지우기·닫기 버튼과 같은 크기의 누르는 곳을 쓰도록 아이콘을 조금 작게 그린다. */}
          <button
            type="button"
            onClick={toggleMaxSize}
            aria-label={maximized ? t.restoreSize : t.enlarge}
            title={maximized ? t.restoreSize : t.enlarge}
            className="hidden rounded-md p-1.5 transition hover:bg-white/15 sm:block"
          >
            <span className="flex h-[18px] w-[18px] items-center justify-center">{maximized ? <LuMinimize2 size={15} /> : <LuMaximize2 size={15} />}</span>
          </button>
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
            onClick={() => onClose()}
            aria-label={t.close}
            title={t.close}
            className="rounded-md p-1.5 transition hover:bg-white/15"
          >
            <IoClose size={20} />
          </button>
        </div>
      </header>

      {/* 좁은 화면에서는 입력창이 대화 목록 위에 온다 (까닭은 ChatWidget의 머리말). key가 있어서 순서가 바뀌어도 새로 그리지 않는다. */}
      {narrow ? [form, list] : [list, form]}
    </section>
  );
}

/**
 * 주고받은 말풍선 하나. 답변이면 그 아래에 평가(도움이 됐어요 / 안 됐어요)가 붙을 수 있다.
 *   - 평가할 수 있는 것은 끝까지 받은 답변뿐이다. 오는 중이거나, 실패했거나, 방문자가 멈춘 답변에는 붙지 않는다
 *     (서버가 기록을 남기지 못하는 동안에도 붙지 않는다. useChat의 answerToken 참고).
 *   - 버튼은 onRate를 받은 말풍선, 곧 대화의 맨 마지막 말풍선에만 보인다. 누른 쪽은 안이 채워진 초록 아이콘이 되고, 다시 누르면 평가를 지운다.
 *     누를 때마다 바로 서버에 보낸다 (모아 두었다가 보내지 않는다. useChat의 rate).
 *   - 다음 질문을 보내면 버튼은 사라진다. 평가를 남겼던 답변에는 누른 쪽 아이콘 하나만 작게 남는다 (누를 수 없다).
 * 평가 아래에는 후속 질문이 붙을 수 있다 (useChat의 followUps). onAsk를 받은 말풍선, 곧 맨 마지막 말풍선에만 보이고,
 * 누르면 그 질문을 보낸다. 평가와 달리 서버가 기록을 남기지 못하는 동안에도 뜬다.
 *   - 모델의 제안이 하나도 오지 않은 답변에는 같은 자리에 같은 모양으로 예시 질문이 뜬다 (useChat의 exampleFollowUps).
 *     누르면 기록에는 "예시 질문"으로 남는다: 챗봇이 권한 질문이 아니라 사이트가 보여 준 질문이기 때문이다 (관리자 화면에서 둘을 가려 본다).
 */
function MessageBubble({
  message,
  t,
  onSiteLink,
  profilePages,
  onRate,
  onAsk,
}: {
  message: UiMessage;
  t: Strings;
  onSiteLink: () => void;
  profilePages?: ChatProfilePages;
  onRate?: (rating: ChatRating | null) => void;
  onAsk?: (question: string, source: ChatQuestionSource) => void;
}) {
  // 오는 중인 답변은 끝에 걸린, 아직 다 오지 않았을 수 있는 주소를 빼고 보여 준다. 주소가 끝까지 온 뒤에 칩 하나로 나타난다 (pendingLinkStart).
  const streaming = message.role === 'assistant' && message.state === 'streaming';
  const text = streaming ? message.content.slice(0, pendingLinkStart(message.content)) : message.content;
  // 보여 줄 글자가 아직 없으면 점 세 개다 (첫 글자를 기다릴 때와, 답변이 주소로 시작해 그 주소가 오는 중일 때).
  const waiting = message.state === 'streaming' && !text;
  // 답변 속의 주소만 링크(아이콘과 이름이 든 칩)로 바꾼다. 방문자가 적은 글은 그대로 둔다.
  const content = message.role === 'assistant' ? <LinkedText text={text} onSiteLink={onSiteLink} profilePages={profilePages} /> : message.content;
  const ratable = message.role === 'assistant' && message.state === 'done' && !!message.answerToken;
  const finished = message.role === 'assistant' && message.state === 'done' && !!onAsk;
  // 모델이 제안한 질문이 있으면 그것을, 하나도 없으면 대신 채워 둔 예시 질문을 보여 준다.
  const suggested = (finished && message.followUps) || [];
  const followUps = suggested.length > 0 ? suggested : (finished && message.exampleFollowUps) || [];
  const followUpSource: ChatQuestionSource = suggested.length > 0 ? 'followUp' : 'example';

  return (
    <div>
      <Bubble role={message.role}>
        {waiting ? <TypingDots /> : content}
        {message.state === 'failed' && (
          <span className={`block text-[13px] text-red-600 sm:text-[13.5px] ${message.content ? 'mt-2' : ''}`}>
            {t.failures[message.failure ?? 'network']}
          </span>
        )}
      </Bubble>
      {/* aria-live="off": 대화 목록은 새 글을 읽어 주는 영역이다. 버튼이 나타날 때마다 그 이름까지 읽지 않게 한다. */}
      {ratable && onRate && (
        <div className="mt-0.5 flex pl-1" aria-live="off">
          {RATINGS.map((rating) => {
            const chosen = message.rating === rating;
            const Icon = RATING_ICONS[rating];
            return (
              <button
                key={rating}
                type="button"
                onClick={() => onRate(chosen ? null : rating)}
                aria-pressed={chosen}
                aria-label={t.rate[rating]}
                title={t.rate[rating]}
                // 손가락으로 누르는 좁은 화면에서는 버튼을 조금 크게 둔다 (26x28px, 넓은 화면 22x24px). 아이콘 크기는 같다.
                // 두 버튼은 틈 없이 붙어 있다. 아이콘(14px) 사이는 좁은 화면 12px, 넓은 화면 8px이다.
                className={`flex h-7 w-[26px] items-center justify-center rounded-md transition sm:h-6 sm:w-[22px] ${
                  chosen ? 'text-brand-primary' : 'text-text-muted hover:text-text-secondary'
                }`}
              >
                {/* 선으로 된 아이콘이다. 누른 쪽은 안을 같은 색으로 채운다. */}
                <Icon size={14} aria-hidden="true" fill={chosen ? 'currentColor' : 'none'} />
              </button>
            );
          })}
        </div>
      )}
      {ratable && !onRate && message.rating && (
        <div className="mt-1 flex pl-2 text-text-muted" role="img" aria-label={t.rated[message.rating]} title={t.rated[message.rating]}>
          {message.rating === 'up' ? (
            <LuThumbsUp size={12} aria-hidden="true" fill="currentColor" />
          ) : (
            <LuThumbsDown size={12} aria-hidden="true" fill="currentColor" />
          )}
        </div>
      )}
      {/* aria-live="off": 평가 버튼과 같은 까닭이다. 답변을 읽어 준 뒤에 버튼의 글까지 이어 읽지 않게 한다. */}
      {/* 평가 줄이 없으면 말풍선 바로 밑에 온다. 그때는 버튼 사이와 같은 간격(6px)을 둔다. */}
      {followUps.length > 0 && onAsk && (
        <div role="group" aria-label={t.followUpsLabel} aria-live="off" className={`flex flex-wrap gap-1.5 ${ratable ? 'mt-1' : 'mt-1.5'}`}>
          {followUps.map((question) => (
            <button key={question} type="button" onClick={() => onAsk(question, followUpSource)} className={QUESTION_CHIP}>
              {question}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** 누르면 그 질문을 보내는 버튼의 모양. 입력 상자 옆의 예시 질문과 답변 아래의 후속 질문이 함께 쓴다. 글이 길면 버튼 안에서 줄을 바꾼다 */
const QUESTION_CHIP =
  'rounded-full border border-brand-primary/40 bg-white px-3 py-0.5 text-left text-[13px] font-medium leading-snug text-brand-primary shadow-sm transition sm:text-[13.5px] ' +
  'hover:border-brand-primary hover:bg-brand-primary hover:text-white disabled:pointer-events-none disabled:opacity-50';

const RATINGS: readonly ChatRating[] = ['up', 'down'];

/** 평가 버튼의 아이콘. 머리말의 크기 버튼과 같은 계열(lu)이다 */
const RATING_ICONS = { up: LuThumbsUp, down: LuThumbsDown } as const;

/**
 * 말풍선. 답변은 받은 글자를 그대로 보여 준다 (Markdown을 해석하지 않는다. 줄바꿈을 살리고, 주소만 LinkedText가 아이콘과 이름이 든 링크 칩으로 바꾼다).
 * 좁은 화면(폰)에서는 대화창 안의 글자가 0.5px씩 작다 (말풍선 14px, 제목 15px, 예시 질문과 오류 문구 13px).
 * 좁은 화면의 입력칸만은 16px이다: 그보다 작으면 iOS Safari가 입력칸을 누를 때 화면을 확대한다. 넓은 화면의 입력칸은 15px이다.
 */
function Bubble({ role, children }: { role: UiMessage['role']; children: React.ReactNode }) {
  const isUser = role === 'user';

  return (
    <div className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}>
      <div
        className={`max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-3.5 py-1.5 text-[14px] leading-snug sm:text-[14.5px] ${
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
  /** 이 문구들의 언어. 예시 질문 풀(chat-examples.yaml)은 한국어로만 적혀 있어서 ko일 때에만 쓴다 */
  lang: 'ko' | 'en';
  title: string;
  /** 캐릭터가 가끔 머리 위에 띄우는 말풍선 (대화창이 닫혀 있을 때) */
  greeting: string;
  intro: string;
  /**
   * 코드에 적어 둔 예시 질문들. 입력 상자 맨 앞의 전구 버튼을 누르면 펼쳐지고, 누르면 그대로 보낸다.
   *   - 영어 화면은 늘 이 질문들을 보여 준다.
   *   - 한국어 화면은 평소에 질문 풀(src/data/chat-examples.yaml)에서 골라 보여 주고, 풀을 읽지 못했을 때에만 이 질문들을 보여 준다.
   *     질문을 더하거나 바꾸려면 그 yaml을 고친다. 질문을 적는 규칙도 거기 머리말에 있다.
   * 세 종류가 섞여 있다: 챗봇이 정확히 답할 수 있는 정보 질문 (src/data/chat.yaml의 sections와 멤버 목록에 답이 있다),
   * 멤버의 좌우명을 빗댄 한마디 (프로필 yaml의 quote. 모든 벽은 문일까? = 백혜윤, 날뛰어볼까? = 오병국, 매일 서툴어..ㅠㅠ = 이동천),
   * 연구 생활에 대한 가벼운 질문 (정해진 답은 없고 챗봇이 연구실 정보와 엮어 답한다). 그 멤버가 좌우명을 바꾸거나 연구실을 떠나면 함께 바꾼다.
   */
  suggestions: string[];
  /** 전구 버튼과 질문 묶음의 이름. 버튼에 글자가 없어서, 마우스를 올리면 뜨는 설명과 화면 읽기 프로그램이 이 이름을 쓴다 */
  suggestionsLabel: string;
  /** 전구 버튼 오른쪽 새로고침 버튼의 이름 (글자 없는 버튼). 질문 풀에서 고르는 화면에서, 목록이 펼쳐져 있는 동안에만 나온다 */
  refreshExamples: string;
  placeholder: string;
  /** 대화창 머리말의 오늘 사용량 표시("Limit 3/50")에 마우스를 올리면 뜨는 설명. 화면 읽기 프로그램은 이 문장을 읽는다 */
  usageDetail: (used: number, limit: number) => string;
  send: string;
  stop: string;
  /** 머리말의 크기 버튼 (넓은 화면): 가장 큰 크기로 키우기, 키우기 전의 크기로 되돌리기 */
  enlarge: string;
  restoreSize: string;
  reset: string;
  close: string;
  /** 답변 아래 평가 버튼의 이름 */
  rate: Record<ChatRating, string>;
  /** 지난 답변에 남아 있는 평가 표시의 이름 */
  rated: Record<ChatRating, string>;
  /** 답변 아래 후속 질문 묶음의 이름 (화면 읽기 프로그램용. 화면에는 보이지 않는다) */
  followUpsLabel: string;
  failures: Record<ChatFailure, string>;
}

/** 화면 문구. 브라우저 언어가 한국어면 ko, 아니면 en. */
const STRINGS: Record<'ko' | 'en', Strings> = {
  ko: {
    lang: 'ko',
    title: 'GLI Lab 챗봇',
    greeting: '안녕하세요!\n궁금한 것을 물어보세요.',
    intro: '안녕하세요! 궁금한 것을 물어보세요.',
    suggestions: ['지원하려면 어떻게 하나요?', '어떤 연구를 하나요?', '연구실 주제의 미래 전망은?', '구성원은 몇 명인가요?', '모든 벽은 문일까?', '날뛰어볼까?', '매일 서툴어..ㅠㅠ', '논문 쓰기 싫을 때는?', 'GNN이랑 LLM 중에 누가 이겨?'],
    suggestionsLabel: '예시 질문',
    refreshExamples: '다른 질문 보기',
    placeholder: '메시지를 입력하세요',
    usageDetail: (used, limit) => `오늘 보낸 질문 ${used}건, 하루 한도 ${limit}건`,
    send: '보내기',
    stop: '답변 멈추기',
    enlarge: '크게 보기',
    restoreSize: '원래 크기로',
    reset: '대화 지우기',
    close: '닫기',
    rate: { up: '도움이 됐어요', down: '도움이 안 됐어요' },
    rated: { up: '도움이 됐다고 평가함', down: '도움이 안 됐다고 평가함' },
    followUpsLabel: '이어서 물어볼 만한 질문',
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
    lang: 'en',
    title: 'GLI Lab Assistant',
    greeting: 'Hello!\nAsk me anything.',
    intro: 'Hello! Ask me anything.',
    suggestions: ['How do I apply?', 'What does the lab research?', 'What is the future of this research?', 'How many members are there?', 'Is every wall a door?', 'Shall we run wild?', 'Still clumsy every day..', 'Tired of writing papers?', 'GNN vs. LLM: who wins?'],
    suggestionsLabel: 'Example questions',
    refreshExamples: 'Show other questions',
    placeholder: 'Type a message',
    usageDetail: (used, limit) => `${used} of ${limit} questions used today`,
    send: 'Send',
    stop: 'Stop',
    enlarge: 'Enlarge',
    restoreSize: 'Restore size',
    reset: 'Clear conversation',
    close: 'Close',
    rate: { up: 'Helpful', down: 'Not helpful' },
    rated: { up: 'Rated helpful', down: 'Rated not helpful' },
    followUpsLabel: 'Suggested follow-up questions',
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
