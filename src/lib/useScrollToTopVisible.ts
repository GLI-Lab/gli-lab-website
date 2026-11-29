"use client"

import { useEffect, useState } from 'react';

/** 페이지를 이만큼(px) 넘게 내리면 ScrollToTop 버튼이 보인다. */
const SHOW_AFTER_PX = 300;

/**
 * ScrollToTop 버튼이 지금 보이는지.
 * 그 버튼(`src/components/ScrollToTop.tsx`)과, 버튼이 있을 때만 구석 자리를 비켜 서는 챗봇 캐릭터(`src/components/Chat`)가 함께 쓴다.
 * 둘이 같은 기준을 써야 캐릭터가 버튼과 겹치지 않는다.
 */
export function useScrollToTopVisible(): boolean {
    const [visible, setVisible] = useState(false);

    useEffect(() => {
        const update = () => setVisible(window.scrollY > SHOW_AFTER_PX);
        window.addEventListener('scroll', update);
        return () => {
            window.removeEventListener('scroll', update);
        };
    }, []);

    return visible;
}
