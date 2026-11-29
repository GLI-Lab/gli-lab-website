"use client"

import { IoChevronUp } from "react-icons/io5";

import { CORNER_INSET } from "@/lib/cornerInset";
import { useScrollToTopVisible } from "@/lib/useScrollToTopVisible";

const ScrollToTop = () => {
    // 페이지를 300px 넘게 내렸을 때 보인다. 챗봇 캐릭터도 이것을 보고 자리를 비켜 선다.
    const isVisible = useScrollToTopVisible();

    const scrollToTop = () => {
        window.scrollTo({
            top: 0,
            behavior: 'smooth'
        });
    };

    return (
        <>
            {/* z-[60]: 본문(갤러리 카드 등)보다 위, 헤더(65)·모바일 메뉴(70)·모달(80)보다 아래.
                좁은 화면에서는 조금 더 아래(bottom-4)에, 조금 작게(34px. 넓은 화면은 38px) 둔다.
                오른쪽 여백은 24px. 화면이 메인 커버(1600px)보다 넉넉히 넓으면 커버 오른쪽에 붙어 선다 (CORNER_INSET. 챗봇 캐릭터도 같다). */}
            <div className="fixed bottom-4 z-[60] sm:bottom-6" style={{ right: `calc(${CORNER_INSET} + 1.5rem)` }}>
                {isVisible &&
                    (<button onClick={scrollToTop} className="p-1.5 sm:p-2 border border-[#CCC] active:text-white rounded-md shadow-xl
                        bg-white hover:bg-[#f4f4f4] active:bg-[#888] transition duration-300"><IoChevronUp size={20} /></button>)
                }
            </div>
        </>
    );
};

export default ScrollToTop;
