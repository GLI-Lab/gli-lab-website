"use client"

import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useRef } from "react";

/**
 * 다른 페이지로 이동하면 그 페이지의 맨 위에서 시작하게 한다. `src/app/layout.tsx`에 한 번 넣는다.
 *
 * Next.js의 <Link>는 이동한 뒤에도 스크롤 위치를 그대로 둔다. 그래서 메인 페이지를 중간쯤 내린 채 다른 페이지로 가면
 * 그 페이지도 중간에서 시작한다. 여기서는 주소의 경로가 바뀔 때마다 맨 위로 올린다.
 *
 * 올리지 않는 경우
 *   - 뒤로·앞으로 가기: 보던 위치로 돌아가야 한다 (브라우저와 Next.js가 되돌려 놓는다).
 *   - 주소에 #id가 있을 때: 그 요소로 가야 한다.
 *   - 경로는 그대로이고 ?뒤만 바뀔 때 (목록의 필터 등): 보던 자리에 그대로 있는다.
 * 논문 상세처럼 페이지가 스스로 특정 항목으로 스크롤하는 경우는, 그 동작이 이 뒤에 일어나므로 그대로 된다.
 */
export default function ScrollResetOnNavigate() {
    const pathname = usePathname();
    const firstRender = useRef(true);
    /** 뒤로·앞으로 가기로 도착한 경로. 그 경로로 바뀐 것은 맨 위로 올리지 않는다. */
    const traversedTo = useRef<string | null>(null);

    useEffect(() => {
        const onPopState = () => {
            traversedTo.current = window.location.pathname;
        };
        window.addEventListener("popstate", onPopState);
        return () => window.removeEventListener("popstate", onPopState);
    }, []);

    // 화면에 그려지기 전에 올린다. 그래야 새 페이지가 중간 위치에서 잠깐 보였다가 올라가지 않는다.
    useLayoutEffect(() => {
        if (firstRender.current) {
            // 처음 열었을 때는 건드리지 않는다 (새로고침하면 브라우저가 보던 위치로 되돌린다).
            firstRender.current = false;
            return;
        }
        const traversed = traversedTo.current === window.location.pathname;
        traversedTo.current = null;
        if (traversed || window.location.hash) return;
        // behavior: "instant" — 부드럽게 스크롤하도록 해 둔 경우에도 바로 올린다.
        window.scrollTo({ top: 0, left: 0, behavior: "instant" });
    }, [pathname]);

    return null;
}
