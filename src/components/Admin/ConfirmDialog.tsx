'use client';

import { useEffect, useRef, useState } from 'react';

import { matchesConfirmText } from '@/lib/viewAdminShared';

/**
 * 관리자 화면들(/admin/views, /admin/chatbot)이 함께 쓰는 확인 창과 버튼 모양.
 *
 * 되돌릴 수 없는 일은 두 단계로 확인한다: 확인 창을 띄워 무엇이 지워지는지 보여 주고,
 * 큰 일(전체 초기화, 하루치 삭제 등)은 확인 문구를 직접 입력해야 실행 버튼이 켜진다. 같은 문구를 서버에서도 다시 확인한다.
 */

const BUTTON = 'px-2.5 py-1 rounded-md border text-[14px] md:text-[15px] transition-colors disabled:opacity-40 disabled:cursor-not-allowed';
export const BUTTON_PLAIN = `${BUTTON} border-gray-300 text-gray-700 hover:bg-gray-100`;
export const BUTTON_PRIMARY = `${BUTTON} border-interactive-primary bg-interactive-primary text-white hover:opacity-90`;
export const BUTTON_DANGER = `${BUTTON} border-red-300 text-red-700 hover:bg-red-50`;
export const BUTTON_DANGER_SOLID = `${BUTTON} border-red-600 bg-red-600 text-white hover:bg-red-700`;

/** 작은 버튼. 목록의 행이나 설명 줄 안에 두는 것이라 위의 버튼보다 낮다 (22px). 대화 목록의 "추출", "삭제"와 검토 창의 "검토 삭제"가 쓴다 */
const BUTTON_SMALL =
  'px-2 py-0.5 rounded-md border text-[13px] md:text-[14px] leading-4 transition-colors disabled:opacity-40 disabled:cursor-not-allowed';
export const BUTTON_SMALL_PLAIN = `${BUTTON_SMALL} border-gray-300 text-gray-700 hover:bg-gray-100`;
export const BUTTON_SMALL_DANGER = `${BUTTON_SMALL} border-red-300 text-red-700 hover:bg-red-50`;

interface ConfirmDialogProps {
  title: string;
  confirmLabel: string;
  danger?: boolean;
  pending: boolean;
  /** 주어지면, 이 중 하나를 직접 입력해야 실행 버튼이 켜진다 */
  acceptedTexts?: string[];
  /** 입력하라고 보여 줄 문구 */
  promptText?: string;
  onClose: () => void;
  onConfirm: (typed: string) => void;
  children: React.ReactNode;
}

export function ConfirmDialog({
  title,
  confirmLabel,
  danger = false,
  pending,
  acceptedTexts,
  promptText,
  onClose,
  onConfirm,
  children,
}: ConfirmDialogProps) {
  const [typed, setTyped] = useState('');
  const cancelRef = useRef<HTMLButtonElement>(null);
  const needsText = acceptedTexts != null;
  const canConfirm = !pending && (!needsText || matchesConfirmText(typed, acceptedTexts));

  useEffect(() => {
    // 문구를 입력하지 않는 창은 "취소"에 초점을 둔다 (Enter를 눌러도 실행되지 않게)
    if (!needsText) cancelRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [needsText, onClose]);

  return (
    <div
      className="fixed inset-0 z-modal flex items-center justify-center bg-black/50 px-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div role="dialog" aria-modal="true" aria-label={title} className="w-full max-w-md bg-white rounded-xl shadow-xl p-5 text-[15px]">
        <h2 className="text-[17px] font-medium mb-3 md:text-[19px]">{title}</h2>
        <div className="leading-relaxed">{children}</div>
        <form
          className="mt-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (canConfirm) onConfirm(typed);
          }}
        >
          {needsText && (
            <label className="block mb-4">
              <span className="block mb-1 text-gray-700">
                계속하려면 <strong className="select-all">{promptText}</strong>을(를) 입력하세요.
              </span>
              <input
                type="text"
                autoFocus
                autoComplete="off"
                value={typed}
                onChange={(event) => setTyped(event.target.value)}
                className="w-full px-3 py-2 border border-gray-400 rounded-md focus:outline-none focus:border-interactive-primary"
              />
            </label>
          )}
          <div className="flex justify-end gap-2">
            <button ref={cancelRef} type="button" className={BUTTON_PLAIN} disabled={pending} onClick={onClose}>
              취소
            </button>
            <button type="submit" className={danger ? BUTTON_DANGER_SOLID : BUTTON_PRIMARY} disabled={!canConfirm}>
              {pending ? '처리 중…' : confirmLabel}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
