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
 *     창이 떠 있는 동안 챗봇 대화창의 다른 키워드 칩을 눌러 바꿀 때도 그렇다 (src/components/Chat/LinkedText.tsx의 jumpWithinPage).
 * 겹치는 순서 (2026-12-14, 교수님 결정): 넓은 화면(640px 이상)에서는 챗봇 대화창과 캐릭터가 이 창보다 앞에 온다.
 *   - 이 창은 갤러리·프로필 창과 같은 층(z-modal, 80)에 있고 대화창은 130이다. 창이 떠 있어도 대화창에서 이어 묻거나 다른 키워드 칩을 누를 수 있다.
 *     대신 대화창이 열려 있으면 창의 오른쪽을 가린다 (1280px에서 260px, 1440px에서 180px, 1920px에서는 가리지 않는다). 가리면 방문자가 대화창을 닫는다.
 *   - 그래서 브라우저의 모달(<dialog>의 showModal)을 쓰지 않는다. 그것은 페이지의 모든 것 위에 뜨고 그 밖을 눌리지 않게 해서 대화창도 막는다.
 *     <dialog>는 모달이 아닌 채로 열고(show), 모달이 해 주던 것은 여기서 한다: 어두운 바탕(창을 감싼 div), Esc, 닫을 때 포커스를 연 곳으로 되돌리기.
 *     뒤쪽 페이지는 어두운 바탕이 가려서 마우스로는 눌리지 않지만 Tab으로는 갈 수 있다 (갤러리 창과 같다).
 *   - 좁은 화면(640px 미만)에서는 이 창이 캐릭터보다도 앞이다 (z 140). 거기서는 대화창이 화면을 거의 다 덮어서 칩을 누르는 순간 닫히고
 *     (ChatWidget의 leaveForPage), 창을 닫아도 대화창은 닫힌 채로 있다. 캐릭터가 앞에 오면 창 오른쪽 아래의 "다음" 버튼을 가리므로 창을 앞에 둔다.
 *   - 넓은 화면에서 이전·다음 버튼을 아래 가운데로 모은 것도 캐릭터 때문이다: 양 끝에 두면 창의 오른쪽 아래 구석이 캐릭터 자리와 겹치는 폭에서
 *     캐릭터가 "다음" 버튼을 가린다 (화면 높이 800px에서 재면 폭 820~1180px). 좁은 화면에서는 전처럼 양 끝에 둔다.
 *   - 대화창이 창의 X 버튼을 가리는 화면도 있다 (높이가 낮은 노트북. 1366×650에서 그렇다). 그때는 Esc, 바깥 누르기, 뒤로 가기로 닫거나 대화창을 먼저 닫는다.
 * Esc와 바깥(어두운 곳) 누르기로 닫힌다. Esc를 대화창 안에서 누르면 대화창만 닫히고 이 창은 남는다 (앞에 있는 것부터 닫힌다).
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

    const isOpen = activeId !== null;

    // 창을 실제로 여닫고, 열려 있는 동안 뒤쪽 페이지가 스크롤되지 않게 한다 (갤러리 창과 같은 방법).
    // show()는 모달이 아닌 채로 연다 (머리말의 "겹치는 순서"). 열면 포커스가 창 안으로 들어와 ←/→ 와 Esc가 이 창에 닿는다.
    // 닫을 때는 포커스를 연 곳(누른 키워드나 대화창의 칩)으로 되돌린다. 다만 그사이 방문자가 대화창으로 옮겨 가 있으면 건드리지 않는다.
    useEffect(() => {
        const dialog = dialogRef.current;
        if (!isOpen || !dialog) return;
        const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        dialog.show();
        document.body.style.overflow = 'hidden';
        return () => {
            const focusWasHere = dialog.contains(document.activeElement) || document.activeElement === document.body;
            dialog.close();
            document.body.style.overflow = '';
            if (focusWasHere && opener?.isConnected) opener.focus({ preventScroll: true });
        };
    }, [isOpen]);

    // 다른 키워드로 바뀌면 그 글의 맨 위부터 보여 준다.
    useEffect(() => {
        if (activeId) bodyRef.current?.scrollTo({ top: 0 });
    }, [activeId]);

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

    // Esc로 닫는다. 모달이 아닌 <dialog>는 브라우저가 Esc로 닫아 주지 않아서 직접 듣는다. 포커스가 창 밖(페이지)에 있어도 닫힌다.
    // 다른 창 안에서 누른 Esc는 그 창의 것이다: 챗봇 대화창(role="dialog")에서 누르면 대화창만 닫히고 이 창은 남는다.
    useEffect(() => {
        if (!isOpen) return;
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key !== 'Escape' || event.defaultPrevented) return;
            const from = event.target instanceof Element ? event.target.closest('[role="dialog"], dialog') : null;
            if (from && from !== dialogRef.current) return;
            requestClose();
        };
        document.addEventListener('keydown', onKeyDown);
        return () => document.removeEventListener('keydown', onKeyDown);
    }, [isOpen, requestClose]);

    const total = TOPIC_KEYWORDS.length;
    const index = TOPIC_KEYWORDS.findIndex((keyword) => keyword.id === activeId);
    const active = index >= 0 ? TOPIC_KEYWORDS[index] : null;
    const previous = TOPIC_KEYWORDS[(Math.max(index, 0) - 1 + total) % total];
    const next = TOPIC_KEYWORDS[(Math.max(index, 0) + 1) % total];

    return (
        // 어두운 바탕. 화면을 덮고 창을 가운데에 둔다 (갤러리 창과 같은 색). 누르면 닫힌다.
        // 층은 좁은 화면에서 140, 넓은 화면에서 z-modal(80)이다: 챗봇 대화창과 캐릭터(130)가 넓은 화면에서만 이 위에 온다 (머리말의 "겹치는 순서").
        // 닫혀 있을 때는 hidden 클래스로 감춘다 (hidden 속성은 flex 클래스에 밀려 듣지 않는다).
        <div
            className={`fixed inset-0 z-[140] items-center justify-center bg-black/75 p-2 sm:z-modal ${isOpen ? 'flex' : 'hidden'}`}
            onMouseDown={(event) => {
                pressedOutsideRef.current = event.target === event.currentTarget;
            }}
            onClick={(event) => {
                if (event.target === event.currentTarget && pressedOutsideRef.current) requestClose();
                pressedOutsideRef.current = false;
            }}
        >
        <dialog
            ref={dialogRef}
            // tabIndex={-1}: 글이나 그림처럼 포커스를 받지 않는 곳을 눌러도 포커스가 창에 남아 ←/→ 가 계속 듣는다
            tabIndex={-1}
            aria-labelledby="topic-keyword-title"
            // relative m-0: 모달이 아닌 <dialog>의 기본 자리 잡기(absolute, margin auto)를 끄고 바탕 div가 가운데에 두게 한다
            className="relative m-0 w-full max-w-3xl lg:max-w-[60rem] max-h-[calc(100dvh-1rem)] overflow-hidden rounded-lg bg-white p-0 text-left text-gray-800 shadow-2xl outline-none open:flex open:flex-col"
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

            {/* 이전·다음: 좁은 화면에서는 양 끝, 넓은 화면에서는 가운데로 모은다 (오른쪽 아래의 챗봇 캐릭터가 "다음"을 가리지 않게. 머리말 참고) */}
            <div className="flex shrink-0 items-center justify-between gap-2 border-t border-gray-200 px-4 py-2.5 sm:justify-center sm:gap-6 md:px-6 md:py-3">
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
        </div>
    );
}
