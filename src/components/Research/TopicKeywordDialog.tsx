'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { TOPIC_KEYWORDS, type TopicKeywordFigure } from './topicKeywords';

/**
 * 연구 키워드 설명 창. Topics 페이지와 메인 페이지에 하나씩 둔다 (한 페이지에 둘을 두지 않는다).
 * 아래 설명의 주소는 Topics 페이지를 예로 든 것이고, 메인 페이지에서는 /#jepa 가 된다. 움직임은 같다.
 *
 * 여닫는 방법: 주소의 # 뒤를 본다.
 *   - 페이지의 키워드는 보통의 링크다 (<a href="#jepa">). 누르면 주소가 /research/topics/#jepa 가 되고, 이 창이 그것을 보고 열린다.
 *     그래서 그 주소를 그대로 열어도(다른 곳에서 건 링크, 새로고침) 같은 키워드가 열리고, 브라우저의 뒤로 가기로 닫힌다.
 *   - 닫으면 주소에서 #jepa 를 뺀다. 이 페이지 안에서 눌러 연 경우에는 방문 기록에 한 칸이 쌓였으므로 그 칸을 되돌리고(history.back),
 *     # 가 붙은 주소로 바로 들어온 경우에는 되돌릴 칸이 없으므로 주소만 고친다(replaceState). 그래야 뒤로 가기가 엉뚱한 곳으로 가지 않는다.
 *   - 창 안의 이전·다음(아래의 화살표 버튼, 키보드의 ←/→)은 방문 기록을 쌓지 않고 주소만 바꾼다.
 * 창 자체는 브라우저의 <dialog>다: 열려 있는 동안 뒤쪽 페이지는 눌리지 않고, Esc와 바깥(어두운 곳) 누르기로 닫힌다.
 * 열두 키워드의 글은 창이 닫혀 있을 때도 모두 페이지에 들어 있다 (보이는 것만 바꾼다). 그림은 보일 때 받아 온다.
 * 키워드마다 위에서부터 핵심(그 키워드로 얻으려는 능력 한 줄, 옅은 초록 칸), 개념(일반적인 뜻)과 개념 그림, 가로줄,
 * GLI 연구(연구실에서의 활용)와 GLI 연구 그림을 보여 준다.
 * 이 순서와 모양은 교수님이 만든 "핵심 주제 그림" 모음의 통합 페이지(핵심 주제.html)를 따른 것이다 (2026-12-14):
 * 글 한 토막 아래에 그 글을 그린 그림이 온다. 개념의 세로줄은 회색, GLI 연구의 세로줄과 이름표는 초록이다.
 * 그림의 옅은 바탕과 둥근 테두리는 그림 파일 안에 그려져 있어서 여기서는 테두리를 두르지 않는다.
 * 창의 폭: 보통 768px까지, 화면이 넓으면(1024px 이상) 그 1.25배인 960px까지 넓어진다 (2026-12-14, 교수님 결정. 그림이 912px로 보인다).
 * 그림은 늘 창 폭에 맞춘다. 폰에서는 원본의 절반쯤으로 줄어 그림 속 글자가 6~7px가 되지만, 옆으로 밀어 보게 하지 않는다 (2026-12-14, 교수님 결정:
 * 안 보이면 방문자가 확대해서 본다). 통합 페이지는 640px보다 줄이지 않고 옆으로 밀게 되어 있는데, 그것은 따르지 않았다.
 * 그림은 눌리지 않는다. 전에는 누르면 새 탭에서 그림 파일이 열렸는데, SVG 파일에 폭 760px가 적혀 있어서 창 안의 그림과 비슷하거나 더 작게,
 * 그것도 화면 왼쪽 위에 붙어서 떴다. 그래서 뺐다 (2026-12-14, 교수님 결정).
 * 제목과 내용 사이에는 가로줄을 두지 않는다 (2026-12-14, 교수님 결정). 그래서 제목 아래의 여백을 내용 쪽에서 줄였다 (pt-1).
 * 이름표는 교수님이 준 글의 이름표 그대로다 (topicKeywords.ts의 core, general, lab).
 * 챗봇도 이 창을 연다: 답변에 /research/topics/#jepa 같은 주소를 적으면 대화창이 그것을 칩으로 그리고 (src/components/Chat/LinkedText.tsx),
 * 누르면 Topics 페이지로 가서 (이미 그 페이지면 그 자리에서) 이 창이 열린다. 주소는 src/data/chat.yaml의 키워드마다 있는 page 줄이다.
 */

/** 주소의 # 뒤가 키워드 id이면 그 id, 아니면 null */
function keywordIdIn(hash: string): string | null {
    let id = hash.replace(/^#/, '');
    try {
        id = decodeURIComponent(id);
    } catch {
        return null;
    }
    return TOPIC_KEYWORDS.some((keyword) => keyword.id === id) ? id : null;
}

// 이전·다음 버튼: 화살표만 있는 네모 버튼 (40px. 손가락으로 누르기에 모자라지 않은 크기).
// 어느 키워드로 가는지는 버튼에 적지 않고, 마우스를 올리면 뜨는 말(title)과 화면 낭독기용 이름(aria-label)에 둔다.
const NAV_BUTTON =
    'inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-gray-200 bg-white text-gray-600 shadow-sm transition duration-200 hover:border-gray-300 hover:bg-gray-50 hover:text-gray-800 hover:shadow-md';

/** 그림 한 장. 창 폭에 맞춰 줄어든다. 눌러서 여는 기능은 없다 (머리말 참고). */
function KeywordFigure({ figure, alt }: { figure: TopicKeywordFigure; alt: string }) {
    return <Image src={figure.src} alt={alt} width={figure.width} height={figure.height} className="mt-3 md:mt-4 block h-auto w-full" />;
}

export function TopicKeywordDialog() {
    const dialogRef = useRef<HTMLDialogElement>(null);
    const bodyRef = useRef<HTMLDivElement>(null);
    const [activeId, setActiveId] = useState<string | null>(null);
    // 이 페이지 안에서 키워드를 눌러 열었는지 (그러면 닫을 때 방문 기록을 한 칸 되돌린다)
    const openedHereRef = useRef(false);
    // 바깥을 "누르기 시작한" 경우에만 닫는다 (창 안에서 글을 끌다가 바깥에서 놓았을 때 닫히지 않게)
    const pressedOutsideRef = useRef(false);

    // 주소의 # 를 따라 연다. 처음 들어왔을 때 한 번, 그 뒤로는 # 가 바뀔 때마다.
    useEffect(() => {
        setActiveId(keywordIdIn(window.location.hash));
        const onHashChange = (event: HashChangeEvent) => {
            const id = keywordIdIn(window.location.hash);
            const before = keywordIdIn(new URL(event.oldURL).hash);
            if (id && !before) openedHereRef.current = true;
            if (!id) openedHereRef.current = false;
            setActiveId(id);
        };
        window.addEventListener('hashchange', onHashChange);
        return () => window.removeEventListener('hashchange', onHashChange);
    }, []);

    // 창을 실제로 여닫고, 열려 있는 동안 뒤쪽 페이지가 스크롤되지 않게 한다 (갤러리 창과 같은 방법).
    useEffect(() => {
        const dialog = dialogRef.current;
        if (!dialog) return;
        if (activeId && !dialog.open) dialog.showModal();
        if (!activeId && dialog.open) dialog.close();
        document.body.style.overflow = activeId ? 'hidden' : '';
        if (activeId) bodyRef.current?.scrollTo({ top: 0 });
    }, [activeId]);
    useEffect(() => () => {
        document.body.style.overflow = '';
    }, []);

    const requestClose = useCallback(() => {
        if (openedHereRef.current) {
            openedHereRef.current = false;
            window.history.back(); // 주소에서 # 가 빠지고, 위의 hashchange가 창을 닫는다
            return;
        }
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
        setActiveId(null);
    }, []);

    const show = useCallback((id: string) => {
        window.history.replaceState(null, '', `#${id}`);
        setActiveId(id);
    }, []);

    const total = TOPIC_KEYWORDS.length;
    const index = TOPIC_KEYWORDS.findIndex((keyword) => keyword.id === activeId);
    const active = index >= 0 ? TOPIC_KEYWORDS[index] : null;
    const previous = TOPIC_KEYWORDS[(Math.max(index, 0) - 1 + total) % total];
    const next = TOPIC_KEYWORDS[(Math.max(index, 0) + 1) % total];

    return (
        <dialog
            ref={dialogRef}
            aria-labelledby="topic-keyword-title"
            className="m-auto w-[calc(100vw-1rem)] max-w-3xl lg:max-w-[60rem] max-h-[calc(100dvh-1rem)] overflow-hidden rounded-lg bg-white p-0 text-left text-gray-800 shadow-2xl backdrop:bg-black/75 open:flex open:flex-col"
            // Esc: 브라우저가 바로 닫게 두지 않고, 주소도 함께 고치는 requestClose로 닫는다
            onCancel={(event) => {
                event.preventDefault();
                requestClose();
            }}
            // 그래도 브라우저가 직접 닫은 경우(Esc를 연달아 누름 등)에는 주소를 뒤따라 맞춘다
            onClose={() => {
                if (keywordIdIn(window.location.hash)) requestClose();
            }}
            onMouseDown={(event) => {
                pressedOutsideRef.current = event.target === event.currentTarget;
            }}
            onClick={(event) => {
                if (event.target === event.currentTarget && pressedOutsideRef.current) requestClose();
                pressedOutsideRef.current = false;
            }}
            onKeyDown={(event) => {
                if (!active || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
                if (event.key === 'ArrowLeft') {
                    event.preventDefault();
                    show(previous.id);
                } else if (event.key === 'ArrowRight') {
                    event.preventDefault();
                    show(next.id);
                }
            }}
        >
            <div className="flex shrink-0 items-start justify-between gap-3 px-4 py-3 md:px-6 md:py-4">
                <div id="topic-keyword-title" className="min-w-0 text-lg md:text-xl font-semibold leading-snug text-brand-primary">
                    {active?.name}
                </div>
                <button
                    type="button"
                    onClick={requestClose}
                    aria-label="Close"
                    className="-mr-1.5 -mt-0.5 shrink-0 rounded-md p-1 text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-800"
                >
                    <svg className="h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                    </svg>
                </button>
            </div>

            <div ref={bodyRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-4 pt-1 md:px-6 md:pb-5">
                {TOPIC_KEYWORDS.map((keyword) => (
                    <article key={keyword.id} hidden={keyword.id !== activeId} data-keyword={keyword.id}>
                        {/* 핵심: 제목 바로 아래의 옅은 초록 칸. 이름표 없이 한 줄만 적는다 (화면 낭독기에는 "핵심:"을 읽어 준다) */}
                        <p className="rounded-lg bg-brand-primary/[0.07] px-3.5 py-2.5 md:px-4 md:py-3 text-[15px] md:text-[17px] font-medium leading-normal text-brand-primary">
                            <span className="sr-only">핵심: </span>
                            {keyword.core}
                        </p>
                        {/* 개념: 왼쪽에 회색 세로줄을 둔 글과 그 아래의 개념 그림. 이름표는 글의 첫머리에 굵게 적는다 */}
                        <div className="mt-4 md:mt-5">
                            <p className="border-l-[3px] border-gray-300 pl-3 md:pl-4 text-[14.5px] md:text-[16.5px] leading-relaxed text-gray-700">
                                <strong className="font-semibold text-gray-900">개념:</strong> {keyword.general}
                            </p>
                            <KeywordFigure figure={keyword.conceptFigure} alt={`${keyword.name} 개념 그림`} />
                        </div>
                        {/* GLI 연구: 가로줄로 가르고, 개념과 같은 모양에 세로줄과 이름표만 초록 (연구실의 것임을 색으로 가른다) */}
                        <div className="mt-5 md:mt-6 border-t border-gray-200 pt-5 md:pt-6">
                            <p className="border-l-[3px] border-brand-primary/60 pl-3 md:pl-4 text-[14.5px] md:text-[16.5px] leading-relaxed text-gray-700">
                                <strong className="font-semibold text-brand-primary">GLI 연구:</strong> {keyword.lab}
                            </p>
                            <KeywordFigure figure={keyword.labFigure} alt={`${keyword.name} GLI 연구 그림`} />
                        </div>
                    </article>
                ))}
            </div>

            <div className="flex shrink-0 items-center justify-between gap-2 border-t border-gray-200 px-4 py-2.5 md:px-6 md:py-3">
                <button
                    type="button"
                    onClick={() => show(previous.id)}
                    className={NAV_BUTTON}
                    aria-label={`이전: ${previous.name}`}
                    title={`이전: ${previous.name}`}
                >
                    <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                    </svg>
                </button>
                <span className="shrink-0 text-sm tabular-nums text-gray-500">
                    {index + 1} / {total}
                </span>
                <button
                    type="button"
                    onClick={() => show(next.id)}
                    className={NAV_BUTTON}
                    aria-label={`다음: ${next.name}`}
                    title={`다음: ${next.name}`}
                >
                    <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                    </svg>
                </button>
            </div>
        </dialog>
    );
}
