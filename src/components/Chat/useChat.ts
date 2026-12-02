"use client"

import { useEffect, useRef, useState } from 'react';

import type { ChatRating, ChatRole, ChatUsage } from '@/lib/chat/contract';
import { buildRequestMessages, ChatApiError, newConversationId, sendFeedback, streamChat, type ChatFailure } from './chatApi';

/**
 * 대화 상태. 메시지 목록을 들고, 질문을 보내고, 도착하는 답변을 목록에 이어 붙인다.
 * 화면에 보이는 대화는 이 훅(브라우저 메모리)에만 있다. 페이지를 새로고침하면 사라지고, 사이트 안에서 페이지를 옮길 때는
 * 유지된다 (위젯이 layout에 있어서 다시 그려지지 않는다).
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
}

export function useChat(endpoint: string) {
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

  const patch = (id: number, change: (message: UiMessage) => UiMessage) =>
    setMessages((list) => list.map((message) => (message.id === id ? change(message) : message)));

  /** 질문을 보낸다. 답변이 오는 중에는 무시한다. */
  const send = async (text: string) => {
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

    let received = '';
    try {
      const request = buildRequestMessages(history.map(({ role, content, followUps }) => ({ role, content, followUps })));
      conversationRef.current ||= newConversationId();
      // followUps: true — 답변 뒤에 후속 질문을 덧붙여 달라고 청한다.
      const body = { messages: request, conversation: conversationRef.current, followUps: true };
      const listeners = {
        usage: setUsage,
        answer: (answerToken: string) => patch(answerId, (message) => ({ ...message, answerToken })),
        followUps: (followUps: string[]) => patch(answerId, (message) => ({ ...message, followUps })),
      };
      for await (const piece of streamChat(endpoint, body, controller.signal, listeners)) {
        received += piece;
        patch(answerId, (message) => ({ ...message, content: message.content + piece }));
      }
      if (!received.trim()) throw new ChatApiError('empty');
      patch(answerId, (message) => ({ ...message, state: 'done' }));
    } catch (error) {
      if (controller.signal.aborted) {
        // 사용자가 멈춤: 받은 데까지 남긴다. 아무것도 못 받았으면 빈 말풍선을 지운다.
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
