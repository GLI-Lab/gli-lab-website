/**
 * 눌러서 설명 창을 여는 연구 키워드의 끝에 붙는 (i) 아이콘. "이 낱말은 눌러서 설명을 볼 수 있다"는 표시다.
 * Topics 페이지(src/app/research/topics/page.tsx)와 메인 페이지(src/app/page.tsx)의 키워드 링크가 같이 쓴다. 모양을 고치면 두 페이지에 함께 적용된다.
 *
 * 속을 채우지 않은 동그라미 안에 i를 테두리보다 조금만 굵게 그린다: 둘이 어울리면서도 i가 먼저 읽힌다.
 * 크기와 세로 위치는 둘레 글자의 크기를 따른다 (em). 글자의 1.1배 크기이고, 글자 줄의 가운데에 오도록 조금 내려 놓았다. 색은 사이트의 초록이다.
 * 낱말과의 사이는 3px이다. 넓은 화면(아이콘 약 18px)에서 테두리는 약 1.6px, i의 기둥은 약 2.1px, i의 점은 지름 약 2.35px로 그려진다.
 * 장식이므로 화면 낭독기에는 읽히지 않는다 (누를 수 있다는 것은 링크라는 사실이 알려 준다).
 *
 * 2026-12-13에 다른 모양(돋보기, 더하기, 화살표, 책 등)과 견주어 보고 (i)로 정했다: 돋보기는 더 눈에 띄지만 웹에서 "검색"으로 먼저 읽혀서,
 * 누르면 설명이 뜨는 이 동작에는 "정보"를 뜻하는 (i)가 더 정확하다.
 */
export function TopicKeywordIcon() {
    return (
        <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            className="ml-[3px] inline-block h-[1.1em] w-[1.1em] align-[-0.23em] text-brand-primary"
        >
            <circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" strokeWidth={2.1} />
            <circle cx="12" cy="7.4" r="1.56" fill="currentColor" />
            <rect x="10.625" y="10.6" width="2.75" height="7.8" rx="1" fill="currentColor" />
        </svg>
    );
}
