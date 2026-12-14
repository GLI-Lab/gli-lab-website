"use client"

import { useEffect, useRef, useState } from 'react';

import { koreaDay, type ChatQuestionSource, type ChatRating, type ChatRole, type ChatUsage } from '@/lib/chat/contract';
import { buildRequestMessages, ChatApiError, newConversationId, sendFeedback, streamChat, type ChatFailure } from './chatApi';

/**
 * 대화 상태. 메시지 목록을 들고, 질문을 보내고, 도착하는 답변을 목록에 이어 붙인다.
 * 화면에 보이는 대화는 브라우저에만 있다. 사이트 안에서 페이지를 옮길 때는 이 훅의 상태가 그대로 유지되고
 * (위젯이 layout에 있어서 다시 그려지지 않는다), 새로고침에 대비해 탭의 저장소(sessionStorage)에도 적어 둔다 (아래의 "대화 보관").
 * 서버는 질문과 답변을 기록으로 남기지만(`src/lib/chat/log.ts`), 그 기록을 위젯으로 되돌려 주지는 않는다.
 */

export interface UiMessage {
  id: number;
  role: ChatRole;
  content: string;
  /** streaming: 답변이 오는 중. failed: 답변을 받지 못함 (이유는 failure). */
  state: 'done' | 'streaming' | 'failed';
  failure?: ChatFailure;
  /**
   * 답변에만 있다. 이 답변을 평가할 때 서버에 돌려줄 표 (서버가 답변과 함께 보낸다).
   * 없으면 평가할 수 없는 답변이다: 서버가 기록을 남기지 못하는 동안의 답변, 그리고 방문자가 중간에 멈춘 답변.
   */
  answerToken?: string;
  /** 방문자가 이 답변에 남긴 평가. 남기지 않았으면 없다 */
  rating?: ChatRating;
  /**
   * 답변에만 있다. 이어서 물어볼 만한 질문 (서버가 답변 끝에 덧붙여 보낸다. 없을 수도 있다).
   * 화면에는 가장 최근 답변의 것만 버튼으로 보이고, 다음 질문을 보낼 때는 지난 답변의 것도 서버에 돌려준다
   * (같은 질문을 다시 제안받지 않기 위해서다). 방문자가 중간에 멈춘 답변에는 없다.
   */
  followUps?: string[];
  /**
   * 답변에만 있다. 후속 질문이 하나도 오지 않은 답변 아래에 대신 보여 주는 예시 질문 (exampleFollowUps.ts).
   * followUps와 함께 있는 일은 없다. 모델이 제안한 것이 아니므로 서버에는 돌려주지 않는다.
   * 방문자가 중간에 멈춘 답변과 실패한 답변에는 없다.
   */
  exampleFollowUps?: string[];
}

/**
 * 대화 보관. 새로고침해도 대화가 남도록 탭의 저장소(sessionStorage)에 적어 두고, 페이지가 다시 열리면 되살린다.
 *   - 서버를 부르지 않는다. 적는 것도 되살리는 것도 브라우저 안에서 끝난다.
 *   - 탭마다 따로다. 탭을 닫으면 지워지고, 다른 탭이나 다른 기기에서는 보이지 않는다. 그래서 여럿이 쓰는 컴퓨터에서도
 *     다음 사람이 새로 연 탭에는 앞사람의 대화가 나오지 않는다. (며칠 뒤에 와도 남게 하려면 localStorage로 바꾸고
 *     보관 기한을 둬야 한다. 그때는 같은 브라우저를 쓰는 다음 사람에게 대화가 보인다.)
 *   - 적는 때: 주고받기가 하나 끝날 때마다, 그리고 페이지를 떠날 때. 답변이 오는 중에는 글자가 올 때마다 적지 않는다.
 *   - 저장소를 쓸 수 없으면 (꺼 둠, 가득 참) 조용히 넘어간다. 그때는 전처럼 새로고침하면 대화가 사라진다.
 */

/** 저장소에서 쓰는 이름. 저장 형식을 바꾸면 끝의 숫자를 올린다 (예전 형식은 읽지 않는다) */
const STORAGE_KEY = 'gli-chat:conversation:v1';

/** 적어 두는 메시지 수의 상한. 넘으면 오래된 것부터 뺀다 (저장소의 용량은 수 MB다) */
const MAX_SAVED_MESSAGES = 100;

interface SavedChat {
  messages: UiMessage[];
  /** 대화를 가리키는 값 (useChat의 conversationRef). 새로고침한 뒤의 질문도 서버 기록에서 같은 대화로 묶인다 */
  conversation: string;
  usage: ChatUsage | null;
  /** 적은 시각 (ms) */
  savedAt: number;
}

function saveChat(chat: SavedChat): void {
  try {
    // 남길 것이 없으면 (챗봇을 쓰지 않은 방문자, 대화를 지운 뒤) 아무것도 적어 두지 않는다.
    if (chat.messages.length === 0 && !chat.usage) {
      window.sessionStorage.removeItem(STORAGE_KEY);
      return;
    }
    const messages = chat.messages.slice(-MAX_SAVED_MESSAGES);
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ ...chat, messages }));
  } catch {
    // 저장소를 쓸 수 없다. 대화는 화면에 그대로 있고, 새로고침에만 남지 않는다.
  }
}

/** 적어 둔 대화를 읽는다. 없거나 형식이 맞지 않으면 null */
function loadChat(now: number): SavedChat | null {
  try {
    const saved = JSON.parse(window.sessionStorage.getItem(STORAGE_KEY) ?? 'null') as Partial<SavedChat> | null;
    if (!saved || !Array.isArray(saved.messages)) return null;

    const messages = saved.messages
      .map(readSavedMessage)
      .filter((message): message is UiMessage => message !== null)
      // id는 다시 매긴다. 목록에서 겹치지 않기만 하면 된다.
      .map((message, index) => ({ ...message, id: index + 1 }));

    // 사용량은 한국 날짜가 바뀌면(한국 시간 0시) 서버에서 새로 센다. 어제 적어 둔 값은 버린다 (다음 응답에서 새 값을 받는다).
    const sameDay = typeof saved.savedAt === 'number' && koreaDay(saved.savedAt) === koreaDay(now);
    const usage = sameDay && isUsage(saved.usage) ? saved.usage : null;
    return { messages, conversation: typeof saved.conversation === 'string' ? saved.conversation : '', usage, savedAt: now };
  } catch {
    return null;
  }
}

function isUsage(value: unknown): value is ChatUsage {
  const usage = value as Partial<ChatUsage> | null;
  return !!usage && Number.isInteger(usage.limit) && Number.isInteger(usage.remaining);
}

/**
 * 적어 둔 메시지 하나를 읽는다. 형식이 맞지 않는 것은 버린다 (null): 저장소의 값이 깨져 있어도 화면이 죽지 않게 한다.
 * 답변이 오는 중에 페이지를 떠났으면 그 답변은 "방문자가 멈춘 답변"과 같이 다룬다: 받은 데까지 남기고 (평가와 후속 질문은
 * 붙이지 않는다), 한 글자도 못 받았으면 버린다.
 */
function readSavedMessage(value: unknown): UiMessage | null {
  const saved = value as Partial<UiMessage> | null;
  if (!saved || typeof saved !== 'object') return null;
  const { role, content, state, failure, answerToken, rating, followUps, exampleFollowUps } = saved;
  if ((role !== 'user' && role !== 'assistant') || typeof content !== 'string') return null;
  if (state !== 'done' && state !== 'failed' && state !== 'streaming') return null;

  if (state === 'streaming') return content.trim() ? { id: 0, role, content, state: 'done' } : null;
  const isQuestions = (value: unknown): value is string[] => Array.isArray(value) && value.every((question) => typeof question === 'string');
  return {
    id: 0,
    role,
    content,
    state,
    ...(typeof failure === 'string' ? { failure } : {}),
    ...(typeof answerToken === 'string' ? { answerToken } : {}),
    ...(rating === 'up' || rating === 'down' ? { rating } : {}),
    ...(isQuestions(followUps) ? { followUps } : {}),
    ...(isQuestions(exampleFollowUps) ? { exampleFollowUps } : {}),
  };
}

/**
 * 후속 질문이 없는 답변 아래에 보여 줄 예시 질문을 받아 온다. 고르다가 오류가 나도 답변은 끝까지 받은 것이므로 빈 목록으로 넘어간다
 * (그대로 두면 다 받은 답변이 실패한 것으로 표시된다).
 * @param history 이번 질문까지의 대화
 */
function pickUnraised(history: readonly UiMessage[], pick: ((raised: string[]) => string[]) | undefined): string[] {
  if (!pick) return [];
  const raised = history.flatMap((message) =>
    message.role === 'user' ? [message.content] : [...(message.followUps ?? []), ...(message.exampleFollowUps ?? [])]
  );
  try {
    return pick(raised);
  } catch {
    return [];
  }
}

/**
 * @param endpoint 챗봇 API 주소
 * @param pickExampleFollowUps 답변에 후속 질문이 하나도 붙어 오지 않았을 때, 그 자리에 보여 줄 예시 질문을 고르는 함수 (ChatWidget이 넘긴다).
 *   이 대화에서 이미 나온 질문(방문자가 보낸 질문과 답변 아래에 보여 주었던 질문)을 받아, 그것과 겹치지 않는 질문을 돌려준다.
 *   넘기지 않으면 그런 답변 아래는 비어 있다
 */
export function useChat(endpoint: string, pickExampleFollowUps?: (raised: string[]) => string[]) {
  const [messages, setMessages] = useState<UiMessage[]>([]);
  const [busy, setBusy] = useState(false);
  /** 방문자의 오늘 사용량. 서버가 응답마다 알려 준다. 첫 응답을 받기 전에는 모른다 (null). 대화를 지워도 남는다. */
  const [usage, setUsage] = useState<ChatUsage | null>(null);

  const nextId = useRef(1);
  const abortRef = useRef<AbortController | null>(null);
  /** 지금 대화를 가리키는 값. 첫 질문을 보낼 때 만들고, 대화를 지우면 버린다. */
  const conversationRef = useRef('');
  /** 평가 요청을 보낸 순서대로 하나씩 처리하기 위한 줄. 연달아 눌러도 마지막에 누른 것이 서버에 남는다. */
  const feedbackQueue = useRef<Promise<unknown>>(Promise.resolve());

  // 위젯이 화면에서 사라지면 진행 중인 요청을 끊는다.
  useEffect(() => () => abortRef.current?.abort(), []);

  // ---- 대화 보관 (파일 위쪽의 설명 참고)
  /** 적어 둔 대화를 되살렸는지. 되살리기 전에는 저장소에 적지 않는다 (빈 대화로 덮어쓰지 않게) */
  const [restored, setRestored] = useState(false);
  /** 지금의 상태. 페이지를 떠날 때 적는 함수가 여기서 읽는다 */
  const latest = useRef({ messages, usage, restored });
  /** 지금의 pickExampleFollowUps. 답변은 질문을 보낸 한참 뒤에 끝나므로, 끝날 때 여기서 읽는다 */
  const pickExamples = useRef(pickExampleFollowUps);
  useEffect(() => {
    latest.current = { messages, usage, restored };
    pickExamples.current = pickExampleFollowUps;
  });

  // 페이지가 열리면 적어 둔 대화를 되살린다. 서버에서 그린 화면과 어긋나지 않게, 처음 그린 뒤에 한다.
  useEffect(() => {
    const saved = loadChat(Date.now());
    if (saved) {
      setMessages(saved.messages);
      setUsage(saved.usage);
      nextId.current = saved.messages.length + 1;
      conversationRef.current = saved.conversation;
    }
    setRestored(true);
  }, []);

  // 주고받기가 끝날 때마다 적는다 (평가를 누르거나 대화를 지웠을 때도). 답변이 오는 중에는 적지 않는다.
  useEffect(() => {
    if (!restored || busy) return;
    saveChat({ messages, usage, conversation: conversationRef.current, savedAt: Date.now() });
  }, [messages, usage, busy, restored]);

  // 페이지를 떠날 때도 적는다. 답변이 오는 중에 새로고침해도 보낸 질문과 받은 데까지의 답변이 남는다.
  // pagehide는 새로고침·이동·탭 닫기에서, visibilitychange는 폰에서 앱을 바꿔 탭이 뒤로 갈 때 온다 (그 뒤 탭이 소리 없이 닫힐 수 있다).
  useEffect(() => {
    const persist = () => {
      const { messages, usage, restored } = latest.current;
      if (restored) saveChat({ messages, usage, conversation: conversationRef.current, savedAt: Date.now() });
    };
    const persistWhenHidden = () => {
      if (document.visibilityState === 'hidden') persist();
    };
    window.addEventListener('pagehide', persist);
    document.addEventListener('visibilitychange', persistWhenHidden);
    return () => {
      window.removeEventListener('pagehide', persist);
      document.removeEventListener('visibilitychange', persistWhenHidden);
    };
  }, []);

  const patch = (id: number, change: (message: UiMessage) => UiMessage) =>
    setMessages((list) => list.map((message) => (message.id === id ? change(message) : message)));

  /**
   * 질문을 보낸다. 답변이 오는 중에는 무시한다.
   * @param source 방문자가 이 질문을 어떻게 보냈는지 (직접 입력, 예시 질문, 후속 질문). 서버가 기록에 남기고, 화면에는 쓰지 않는다
   */
  const send = async (text: string, source: ChatQuestionSource) => {
    const content = text.trim();
    // busy는 다음 렌더에야 바뀌므로, 같은 순간에 두 번 불리는 경우(Enter 연타)는 abortRef로 막는다.
    if (!content || busy || abortRef.current) return;

    const question: UiMessage = { id: nextId.current++, role: 'user', content, state: 'done' };
    const answerId = nextId.current++;

    // 받지 못한 답변(빈 말풍선)은 이전 대화로 보내지 않는다.
    const history = [...messages.filter((message) => message.state === 'done'), question];
    setMessages((list) => [...list, question, { id: answerId, role: 'assistant', content: '', state: 'streaming' }]);
    setBusy(true);

    const controller = new AbortController();
    abortRef.current = controller;

    // 답변이 오는 중에 페이지를 떠나면 (새로고침, 다른 주소로 이동) 브라우저가 요청을 끊는다. 그것을 연결 실패로 적어 두면
    // 새로고침한 뒤 되살린 대화에 "서버에 연결하지 못했습니다"가 남으므로, 떠나는 중이었는지를 기억해 둔다.
    // beforeunload는 요청이 끊기기 전에 온다. 답변이 오는 동안에만 듣는다 (늘 듣고 있으면 뒤로 가기 캐시를 못 쓰는 브라우저가 있다).
    let leaving = false;
    const noteLeaving = () => {
      leaving = true;
    };
    window.addEventListener('beforeunload', noteLeaving);

    let received = '';
    /** 이 답변에 후속 질문이 붙어 왔는지 */
    let suggested = false;
    try {
      // 지난 답변의 followUps(모델이 제안했던 질문)만 돌려준다. 대신 채웠던 예시 질문(exampleFollowUps)은 보내지 않는다.
      const request = buildRequestMessages(history.map(({ role, content, followUps }) => ({ role, content, followUps })));
      conversationRef.current ||= newConversationId();
      // followUps: true — 답변 뒤에 후속 질문을 덧붙여 달라고 청한다.
      const body = { messages: request, conversation: conversationRef.current, followUps: true, source };
      const listeners = {
        usage: setUsage,
        answer: (answerToken: string) => patch(answerId, (message) => ({ ...message, answerToken })),
        followUps: (followUps: string[]) => {
          suggested = true;
          patch(answerId, (message) => ({ ...message, followUps }));
        },
      };
      for await (const piece of streamChat(endpoint, body, controller.signal, listeners)) {
        received += piece;
        patch(answerId, (message) => ({ ...message, content: message.content + piece }));
      }
      if (!received.trim()) throw new ChatApiError('empty');
      // 끝까지 받았는데 후속 질문이 하나도 없으면, 그 자리를 예시 질문으로 채운다 (exampleFollowUps.ts).
      // 이 대화에서 이미 나온 질문(방문자가 보낸 질문과 답변 아래에 보여 주었던 질문)은 피한다.
      const exampleFollowUps = suggested ? [] : pickUnraised(history, pickExamples.current);
      patch(answerId, (message) => ({ ...message, state: 'done', ...(exampleFollowUps.length > 0 ? { exampleFollowUps } : {}) }));
    } catch (error) {
      if (controller.signal.aborted || leaving) {
        // 사용자가 멈췄거나 페이지를 떠나는 중: 받은 데까지 남긴다. 아무것도 못 받았으면 빈 말풍선을 지운다.
        // 끝까지 받지 못한 답변은 평가하지 않으므로 표를 버린다. 후속 질문도 붙이지 않는다.
        if (received.trim()) {
          patch(answerId, (message) => ({ ...message, state: 'done', answerToken: undefined, followUps: undefined }));
        }
        else setMessages((list) => list.filter((message) => message.id !== answerId));
      } else {
        const failure: ChatFailure = error instanceof ChatApiError ? error.failure : 'network';
        patch(answerId, (message) => ({ ...message, state: 'failed', failure }));
      }
    } finally {
      window.removeEventListener('beforeunload', noteLeaving);
      if (abortRef.current === controller) abortRef.current = null;
      setBusy(false);
    }
  };

  /** 오는 중인 답변을 멈춘다. */
  const stop = () => abortRef.current?.abort();

  /**
   * 답변 하나를 평가한다. rating이 null이면 남겼던 평가를 지운다.
   * 화면에는 바로 반영하고, 서버가 받지 못하면 누르기 전으로 되돌린다.
   */
  const rate = (id: number, rating: ChatRating | null) => {
    const target = messages.find((message) => message.id === id);
    if (!target?.answerToken || target.state !== 'done') return;
    const { answerToken, rating: before } = target;
    const next = rating ?? undefined;
    if (before === next) return;

    patch(id, (message) => ({ ...message, rating: next }));
    feedbackQueue.current = feedbackQueue.current.then(async () => {
      const received = await sendFeedback(endpoint, answerToken, rating);
      // 그 사이에 다시 눌러 값이 바뀌었으면 그대로 둔다 (그 요청이 뒤이어 간다).
      if (!received) patch(id, (message) => (message.rating === next ? { ...message, rating: before } : message));
    });
  };

  /** 대화를 지우고 처음 상태로 돌린다. */
  const reset = () => {
    abortRef.current?.abort();
    conversationRef.current = '';
    setMessages([]);
  };

  return { messages, busy, usage, send, stop, rate, reset };
}
