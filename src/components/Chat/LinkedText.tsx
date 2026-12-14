import Link from 'next/link';
import type { IconType } from 'react-icons';
import {
  LuAward,
  LuBookOpen,
  LuBookUser,
  LuFileText,
  LuFolderKanban,
  LuGithub,
  LuGlobe,
  LuGraduationCap,
  LuImages,
  LuInfo,
  LuLibrary,
  LuLink,
  LuLinkedin,
  LuMapPin,
  LuNewspaper,
  LuPresentation,
  LuSchool,
  LuTelescope,
  LuUserCheck,
  LuUserPlus,
  LuUserRound,
  LuUsersRound,
} from 'react-icons/lu';

import { isTopicKeywordId, shortTopicKeywordName } from '@/components/Research/topicKeywordNames';
import type { ChatProfilePages } from '@/data/loaders/types';

/**
 * 답변 글 속의 주소를 누를 수 있는 링크로 바꾼다. 그 밖의 글자는 받은 그대로 둔다 (Markdown은 해석하지 않는다).
 *
 * 링크가 되는 것은 두 가지다.
 *   - http://, https://로 시작하는 주소 (GitHub, Scholar 등): 새 탭에서 연다.
 *   - 이 사이트의 페이지 경로 (/people/members/… 등): 같은 탭에서 페이지만 바꾼다. 대화창과 대화는 그대로 남는다.
 *
 * 링크는 주소 글자에 밑줄을 긋는 대신 "아이콘 + 이름"이 든 작은 칩으로 그린다 (LinkChip). 주소는 화면에 적지 않고,
 * 마우스를 올리면 뜬다 (title). 아이콘과 이름은 주소만 보고 정한다 (describeLink). 모델이 적는 글은 전과 같이 주소뿐이다.
 *   - 사이트 페이지: 메뉴에 적힌 페이지 이름과 그 페이지의 아이콘 (SITE_PAGES). 멤버의 프로필 페이지는 그 멤버의 이름이다.
 *     연구 키워드의 설명 창(/research/topics/#jepa)은 (i) 아이콘과 그 키워드의 짧은 이름(JEPA)이다. 누르면 Topics 페이지에서 그 창이 열린다.
 *   - 바깥 주소: GitHub, LinkedIn, Google Scholar는 그 서비스의 아이콘과 계정 이름, 그 밖에는 지구본 아이콘과 "호스트/경로"다.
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

/**
 * 사이트 페이지의 이름과 아이콘. 키는 끝의 "/"가 없는 경로다. 이름은 머리말 메뉴(`src/components/Header.tsx`의 menus)에 적힌 것과 같게 둔다
 * (꾸밈 글자와 괄호 속 설명 "(All)"은 뺀다). 방문자가 칩에서 본 이름을 메뉴에서 그대로 찾을 수 있다.
 * 페이지를 더하거나 메뉴의 이름을 바꾸면 여기도 고친다. 빠져 있어도 링크는 되고, 이름 자리에 경로가 그대로 나온다.
 * 챗봇이 답변에 적을 수 있는 페이지 주소는 `src/data/chat.yaml`의 "Website pages" 구역에 있다. 페이지를 더하면 거기에도 적는다.
 * 그 아래의 경로(/publications/papers/… 등)는 가장 가까운 위 페이지의 이름과 아이콘을 쓴다.
 */
const SITE_PAGES: Record<string, { title: string; Icon: IconType }> = {
  '/people/professor': { title: 'Professor', Icon: LuUserRound },
  '/people/members': { title: 'Members', Icon: LuUsersRound },
  '/people/alumni': { title: 'Alumni', Icon: LuUserCheck },
  '/people/directory': { title: 'Directory', Icon: LuBookUser },
  '/research/topics': { title: 'Vision and Topics', Icon: LuTelescope },
  '/research/projects': { title: 'Projects', Icon: LuFolderKanban },
  '/publications/papers': { title: 'Papers', Icon: LuFileText },
  '/publications/patents': { title: 'Patents', Icon: LuAward },
  '/board/news': { title: 'News', Icon: LuNewspaper },
  '/board/seminar': { title: 'Seminar', Icon: LuPresentation },
  '/board/gallery': { title: 'Gallery', Icon: LuImages },
  '/board/study': { title: 'Study', Icon: LuBookOpen },
  '/board/lectures': { title: 'Lectures', Icon: LuSchool },
  '/board/resources': { title: 'Resources', Icon: LuLibrary },
  '/contact/hiring': { title: 'Hiring (Q&A)', Icon: LuUserPlus },
  '/contact/information': { title: 'Email & Location', Icon: LuMapPin },
};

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

// 글 끝에 놓인, 주소가 되는 중일 수 있는 꼬리. 바깥 주소는 첫 글자 "h"부터, 사이트 경로는 "/"부터 본다.
// 바깥 주소는 splitLinks처럼 앞 글자를 가리지 않는다. 그래서 "with"의 끝 글자 h도 꼬리로 잡히는데, 다음 조각이 오면 바로 보인다.
const PENDING_URL = new RegExp(`h(?:t(?:t(?:ps?(?::(?:/(?:/[${URL_CHARS}]*)?)?)?)?)?)?$`);
const PENDING_PATH = new RegExp(`/[${PATH_CHARS}/#]*$`);

/**
 * 답변이 오는 중일 때, 글 끝에서 아직 다 오지 않았을 수 있는 주소가 시작하는 자리. 그런 꼬리가 없으면 글의 길이다.
 * 오는 중인 답변은 이 자리 앞까지만 보여 준다 (ChatWidget의 MessageBubble). 주소는 몇 조각으로 나뉘어 오는데, 온 만큼 바로 그리면
 * 덜 적힌 주소가 글자로 보였다가 칩으로 바뀌고 칩의 이름도 조각이 올 때마다 달라진다. 끝까지 온 뒤에 칩 하나로 한 번에 나타나게 한다.
 * 주소 다음 글자가 오거나 답변이 끝나면 (그때는 이 함수를 쓰지 않는다) 보인다. 숨기는 것은 꼬리뿐이라 한번 보인 글자가 사라지는 일은 없다.
 */
export function pendingLinkStart(text: string): number {
  // 사이트 경로를 먼저 본다: "/contact/h"의 끝 글자 h를 바깥 주소의 첫 글자로 잡으면 "/contact/"만 먼저 보이게 된다.
  const path = PENDING_PATH.exec(text);
  if (path && !(path.index > 0 && GLUED_BEFORE.test(text[path.index - 1]))) {
    // 첫 구간이 SITE_SECTIONS의 이름이거나, 아직 적히는 중이면 그 이름의 앞부분이어야 한다 ("/", "/con", "/contact/hi").
    const [section, ...rest] = path[0].slice(1).split(/[/#]/);
    const mayBecomeLink = rest.length > 0 ? SITE_SECTIONS.includes(section) : SITE_SECTIONS.some((name) => name.startsWith(section));
    if (mayBecomeLink) return path.index;
  }

  const url = PENDING_URL.exec(text);
  return url ? url.index : text.length;
}

type LinkLook = { Icon: IconType; label: string };

/** 주소에 %로 적힌 글자를 되돌린다 (한글 계정 이름 등). 되돌릴 수 없으면 그대로 둔다 */
function decode(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

/** 연구 키워드의 설명 창이 있는 페이지 (끝의 "/" 없이). 창을 여는 주소는 이 경로에 #id를 붙인 것이다 (src/components/Research/TopicKeywordDialog.tsx) */
const TOPIC_KEYWORD_PAGE = '/research/topics';

/**
 * 사이트 경로의 아이콘과 이름.
 *   - 멤버의 프로필 페이지 (profilePages에 있는 경로): 사람 아이콘과 그 멤버의 이름. 한글이 든 답변에는 한국어 이름, 아니면 영어 이름이다.
 *   - 연구 키워드의 설명 창 (/research/topics/#jepa): (i) 아이콘과 그 키워드의 짧은 이름. Topics 페이지와 메인 페이지의 카드에서 키워드 옆에 붙는 (i)와 같은 표시다.
 *     # 뒤가 키워드 id가 아니면 (모델이 없는 id를 적은 경우) 아래의 페이지 칩이 된다: 누르면 Topics 페이지만 열린다.
 *   - SITE_PAGES에 있는 페이지와 그 아래의 경로: 그 페이지의 아이콘과 이름.
 *   - 그 밖 (/people/ 처럼 페이지가 아닌 경로): 링크 아이콘과 경로 그대로.
 */
function describePath(path: string, korean: boolean, profilePages: ChatProfilePages): LinkLook {
  const page = path.replace(/[#?].*$/, '').replace(/\/+$/, '');
  const person = profilePages[page];
  if (person) return { Icon: LuUserRound, label: (korean && person.ko) || person.en || person.ko };

  const anchor = path.includes('#') ? decode(path.slice(path.indexOf('#') + 1)) : '';
  if (page === TOPIC_KEYWORD_PAGE && isTopicKeywordId(anchor)) return { Icon: LuInfo, label: shortTopicKeywordName(anchor) };

  for (let at = page; at; at = at.slice(0, at.lastIndexOf('/'))) {
    const known = SITE_PAGES[at];
    if (known) return { Icon: known.Icon, label: known.title };
  }
  return { Icon: LuLink, label: path };
}

/**
 * 바깥 주소의 아이콘과 이름. 이름은 짧게 줄인다 (칩이 말풍선의 한 줄을 다 차지하지 않게). 전체 주소는 마우스를 올리면 뜬다.
 *   - GitHub: 계정 또는 "계정/저장소". LinkedIn: 계정. 앞에 그 서비스의 아이콘이 붙으므로 서비스 이름은 적지 않는다.
 *   - Google Scholar: "Google Scholar" (주소에 사람이 읽을 이름이 없다).
 *   - 그 밖: "호스트/경로" (https://, www., 끝의 "/", ? 뒤는 뺀다).
 */
function describeUrl(url: string): LinkLook {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return { Icon: LuGlobe, label: url };
  }
  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  const segments = parsed.pathname.split('/').filter(Boolean).map(decode);

  if (host === 'github.com') return { Icon: LuGithub, label: segments.slice(0, 2).join('/') || 'GitHub' };
  if (host === 'linkedin.com' || host.endsWith('.linkedin.com')) {
    return { Icon: LuLinkedin, label: (segments[0] === 'in' && segments[1]) || 'LinkedIn' };
  }
  if (/^scholar\.google\./.test(host)) return { Icon: LuGraduationCap, label: 'Google Scholar' };
  return { Icon: LuGlobe, label: [host, ...segments].join('/') };
}

/**
 * 링크 칩의 모양. 말풍선의 글 사이에 놓이는 작은 상자다: 옅은 brand 색 바탕, brand 색 아이콘과 글자, 밑줄 없음.
 *   - 줄 높이를 글보다 낮게 잡는다 (leading-[1.25], 글은 leading-snug 1.375). 상자가 글의 줄 안에 들어가서 칩이 있는 줄도 줄 간격이 같고,
 *     칩이 위아래 줄에 나란히 놓여도 바탕이 맞닿지 않는다.
 *   - items-baseline + 아이콘의 self-center: 칩 안의 이름을 둘레 글자와 같은 기준선에 놓는다. inline-flex의 기준선은 기준선에 맞춰 놓인 항목에서
 *     오므로, 이름만 기준선에 맞추고 아이콘은 상자의 가운데에 둔다. 모두 items-center로 두면 첫 항목인 아이콘의 아랫변이 칩의 기준선이 되어,
 *     칩이 둘레 글자보다 1px쯤 위로 올라가 보인다 (14.5px 글자에서 잰 값).
 *   - mx-px: 앞뒤 글자와 1px씩 띄운다. 답변에 주소 앞뒤로 빈칸이 있으면 그 빈칸에 더해지고, "…/에서"처럼 조사가 바로 붙어 있어도 칩과 글자가 맞닿지 않는다.
 *     줄의 맨 앞에 놓인 칩도 그만큼 들어가서 시작한다 (줄이 바뀌는 자리에서만 여백을 없앨 방법이 없다).
 *   - max-w-[calc(100%-2px)] + 안쪽의 truncate: 이름이 길어도 말풍선 밖으로 나가지 않고 끝을 …로 줄인다 (2px는 양옆의 여백을 더한 값이다).
 *   - 마우스를 올리면 색이 뒤집힌다 (대화창의 질문 버튼 QUESTION_CHIP과 같다).
 */
const LINK_CHIP =
  'mx-px inline-flex max-w-[calc(100%-2px)] items-baseline gap-1 rounded-md bg-brand-primary/10 px-1.5 align-baseline font-medium leading-[1.25] text-brand-primary transition-colors ' +
  'hover:bg-brand-primary hover:text-white';

function LinkChipContent({ Icon, label }: LinkLook) {
  return (
    <>
      <Icon aria-hidden="true" className="h-[0.9em] w-[0.9em] shrink-0 self-center" />
      <span className="min-w-0 truncate">{label}</span>
    </>
  );
}

/**
 * 지금 보고 있는 페이지 안의 # 주소(/research/topics/ 에서 누른 /research/topics/#jepa)이면 브라우저가 하는 방식으로 옮기고 true를 돌려준다.
 * Next의 Link는 같은 페이지 안의 # 이동에서 주소만 바꾸고(history.pushState) hashchange를 알리지 않는다. 연구 키워드 설명 창은
 * hashchange를 듣고 열리므로, 그대로 두면 Topics 페이지에서 키워드 칩을 눌러도 창이 열리지 않는다 (다른 페이지에서 누르면 페이지가 새로 그려지면서 열린다).
 * 그래서 이 경우에는 Link의 이동을 막고 location.hash를 고친다: 보통의 <a href="#jepa">를 누른 것과 같아져 hashchange가 나고 방문 기록도 한 칸 쌓인다.
 * 다만 키워드 설명 창이 이미 떠 있으면 (지금 주소의 # 뒤가 키워드) 방문 기록을 쌓지 않고 주소를 바꿔치기만 한다 (location.replace. hashchange는 난다).
 * 넓은 화면에서는 대화창이 설명 창보다 앞에 있어서, 창을 띄워 둔 채 다른 키워드 칩을 누를 수 있다. 그때마다 기록이 쌓이면 창을 닫을 때
 * (기록을 한 칸 되돌린다) 닫히지 않고 앞서 본 키워드로 돌아간다. 창 안의 이전·다음 버튼이 기록을 쌓지 않는 것과 같은 까닭이다.
 */
function jumpWithinPage(path: string): boolean {
  const target = new URL(path, window.location.href);
  const sameFolder = (a: string, b: string) => a.replace(/\/+$/, '') === b.replace(/\/+$/, '');
  if (!target.hash || !sameFolder(target.pathname, window.location.pathname)) return false;
  const keywordWindowOpen = isTopicKeywordId(decode(window.location.hash.slice(1)));
  if (keywordWindowOpen) window.location.replace(target.hash);
  else window.location.hash = target.hash;
  return true;
}

/** 프로필 페이지의 이름을 받지 못했을 때 쓰는 빈 목록 */
const NO_PROFILE_PAGES: ChatProfilePages = {};

/**
 * @param onSiteLink 사이트 안의 링크를 눌러 페이지가 바뀔 때 부른다 (새 탭으로 여는 경우에는 부르지 않는다)
 * @param profilePages 멤버 프로필 페이지의 경로와 그 멤버의 이름. 프로필 링크의 칩에 이름을 적는 데 쓴다. 없으면 그 칩에는 "Members"가 적힌다
 */
export default function LinkedText({
  text,
  onSiteLink,
  profilePages = NO_PROFILE_PAGES,
}: {
  text: string;
  onSiteLink?: () => void;
  profilePages?: ChatProfilePages;
}) {
  // 프로필 칩에 적을 이름의 언어는 답변의 언어를 따른다: 한글이 든 답변이면 한국어 이름이다 (화면 언어가 아니다. 영어 화면에서 한국어로 묻는 방문자도 있다).
  const korean = /[가-힣]/.test(text);
  return (
    <>
      {splitLinks(text).map((part, index) => {
        if (part.kind === 'text') return part.text;
        if (part.kind === 'path') {
          return (
            // prefetch={false}: 칩이 화면에 보일 때마다 그 페이지를 미리 받지 않는다 (마우스를 올리면 받는다).
            <Link
              key={index}
              href={part.text}
              prefetch={false}
              onNavigate={(event) => {
                if (jumpWithinPage(part.text)) event.preventDefault();
                onSiteLink?.();
              }}
              title={part.text}
              className={LINK_CHIP}
            >
              <LinkChipContent {...describePath(part.text, korean, profilePages)} />
            </Link>
          );
        }
        return (
          <a key={index} href={part.text} target="_blank" rel="noopener noreferrer" title={part.text} className={LINK_CHIP}>
            <LinkChipContent {...describeUrl(part.text)} />
          </a>
        );
      })}
    </>
  );
}
