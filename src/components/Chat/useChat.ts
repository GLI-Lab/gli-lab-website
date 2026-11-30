"use client"

import { useEffect, useRef, useState } from 'react';

import type { ChatRole, ChatUsage } from '@/lib/chat/contract';
import { buildRequestMessages, ChatApiError, newConversationId, streamChat, type ChatFailure } from './chatApi';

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
      const request = buildRequestMessages(history.map(({ role, content }) => ({ role, content })));
      conversationRef.current ||= newConversationId();
      const body = { messages: request, conversation: conversationRef.current };
      for await (const piece of streamChat(endpoint, body, controller.signal, setUsage)) {
        received += piece;
        patch(answerId, (message) => ({ ...message, content: message.content + piece }));
      }
      if (!received.trim()) throw new ChatApiError('empty');
      patch(answerId, (message) => ({ ...message, state: 'done' }));
    } catch (error) {
      if (controller.signal.aborted) {
        // 사용자가 멈춤: 받은 데까지 남긴다. 아무것도 못 받았으면 빈 말풍선을 지운다.
        if (received.trim()) patch(answerId, (message) => ({ ...message, state: 'done' }));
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

  /** 대화를 지우고 처음 상태로 돌린다. */
  const reset = () => {
    abortRef.current?.abort();
    conversationRef.current = '';
    setMessages([]);
  };

  return { messages, busy, usage, send, stop, reset };
}
