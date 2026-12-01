import Link from 'next/link';

/**
 * 답변 글 속의 주소를 누를 수 있는 링크로 바꾼다. 그 밖의 글자는 받은 그대로 둔다 (Markdown은 해석하지 않는다).
 *
 * 링크가 되는 것은 두 가지다.
 *   - http://, https://로 시작하는 주소 (GitHub, Scholar 등): 새 탭에서 연다.
 *   - 이 사이트의 페이지 경로 (/people/members/… 등): 같은 탭에서 페이지만 바꾼다. 대화창과 대화는 그대로 남는다.
 *
 * 사이트 경로는 SITE_SECTIONS의 이름으로 시작하는 것만 링크로 만든다. 챗봇은 일반 질문에도 답하므로,
 * "/"로 시작하는 글을 모두 링크로 만들면 /etc/hosts 같은 글이 없는 페이지로 가는 링크가 된다.
 *
 * 이메일 주소는 링크로 만들지 않는다.
 */

/**
 * 방문자가 열 수 있는 페이지의 첫 구간. `src/app` 바로 아래의 폴더 이름과 같아야 한다 (admin, api는 뺀다).
 * 폴더를 더하거나 이름을 바꾸면 여기도 고친다. 빠져 있으면 그 경로는 링크가 되지 않고 글자로만 보인다.
 */
const SITE_SECTIONS = ['people', 'publications', 'research', 'board', 'contact'];

// 주소에 쓰이는 글자만 받는다. 한글은 들어 있지 않아서, "…/에서 볼 수 있어요"처럼 조사가 바로 붙어도 주소가 거기서 끝난다.
const URL_CHARS = "A-Za-z0-9\\-._~:/?#\\[\\]@!$&'()*+,;=%";
const PATH_CHARS = 'A-Za-z0-9._~%-';

const LINK_PATTERN = new RegExp(
  `https?://[${URL_CHARS}]+` +
    // 구간 이름 바로 뒤에 글자가 더 붙으면 다른 낱말이다 (/peoples). 그때는 링크로 만들지 않는다.
    `|/(?:${SITE_SECTIONS.join('|')})(?![A-Za-z0-9_-])(?:/[${PATH_CHARS}]+)*/?(?:#[${PATH_CHARS}]+)?`,
  'g',
);

/** 사이트 경로 바로 앞에 이런 글자가 있으면 다른 주소나 낱말의 일부다 (example.com/people/, a/b/contact). 링크로 만들지 않는다. */
const GLUED_BEFORE = /[A-Za-z0-9_.\-~/:@%#?=&]/;

export type TextPart = { kind: 'text' | 'url' | 'path'; text: string };

/** 주소 끝에 붙은 문장 부호를 뗀다. 닫는 괄호는 주소 안에서 여는 괄호보다 많을 때만 뗀다 ("(https://a.b/c)"의 마지막 괄호). */
function trimTrailing(link: string): string {
  const count = (text: string, char: string) => text.split(char).length - 1;
  let end = link.length;
  while (end > 0) {
    const last = link[end - 1];
    const kept = link.slice(0, end);
    if ('.,;:!?\'"'.includes(last)) end -= 1;
    else if (last === ')' && count(kept, ')') > count(kept, '(')) end -= 1;
    else if (last === ']' && count(kept, ']') > count(kept, '[')) end -= 1;
    else break;
  }
  return link.slice(0, end);
}

/** 글을 "그냥 글자"와 "주소" 조각으로 나눈다. 조각을 이어 붙이면 원래 글과 같다 */
export function splitLinks(text: string): TextPart[] {
  const parts: TextPart[] = [];
  let from = 0;

  for (const match of text.matchAll(LINK_PATTERN)) {
    const start = match.index ?? 0;
    const isPath = match[0].startsWith('/');
    if (isPath && start > 0 && GLUED_BEFORE.test(text[start - 1])) continue;

    const link = trimTrailing(match[0]);
    // "https://"만 있고 뒤가 없는 것은 주소가 아니다.
    if (!isPath && !/^https?:\/\/[A-Za-z0-9]/.test(link)) continue;

    if (start > from) parts.push({ kind: 'text', text: text.slice(from, start) });
    parts.push({ kind: isPath ? 'path' : 'url', text: link });
    from = start + link.length;
  }

  if (from < text.length) parts.push({ kind: 'text', text: text.slice(from) });
  return parts;
}

const LINK_CLASS = 'font-medium text-brand-primary underline underline-offset-2 hover:opacity-75';

/**
 * @param onSiteLink 사이트 안의 링크를 눌러 페이지가 바뀔 때 부른다 (새 탭으로 여는 경우에는 부르지 않는다)
 */
export default function LinkedText({ text, onSiteLink }: { text: string; onSiteLink?: () => void }) {
  return (
    <>
      {splitLinks(text).map((part, index) => {
        if (part.kind === 'text') return part.text;
        if (part.kind === 'path') {
          return (
            // prefetch={false}: 답변이 흘러나오는 동안 주소가 덜 적힌 채로 여러 번 그려진다. 그때마다 페이지를 미리 받지 않는다.
            <Link key={index} href={part.text} prefetch={false} onNavigate={onSiteLink} className={LINK_CLASS}>
              {part.text}
            </Link>
          );
        }
        return (
          <a key={index} href={part.text} target="_blank" rel="noopener noreferrer" className={LINK_CLASS}>
            {part.text}
          </a>
        );
      })}
    </>
  );
}
