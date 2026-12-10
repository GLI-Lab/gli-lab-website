import yaml from 'js-yaml';
import path from 'path';
import fs from 'fs/promises';

import { getProfileSectionBasePath } from '@/lib/profileSlug';
import { getProfilesUncached } from './profileLoader';
import type { ChatContext, ChatContextSection, ChatProfilePages, ProfileData } from './types';

/**
 * 챗봇 지시문의 재료를 만든다: 챗봇이 따르는 규칙과, 챗봇에 알려 주는 연구실 정보. 서버 전용.
 *
 * 만든 것은 `src/app/api/chat/route.ts`가 챗봇 API에 넘기고, API가 "규칙, # Lab information, 후속 질문 규칙, 오늘 날짜" 순서로 이어 붙여
 * 모델에 보낸다 (`src/lib/chat/config.ts`의 buildSystemPrompt). 챗봇은 연구실 정보에 들어간 것만 확인된 사실로 쓴다.
 * 무엇이 들어가는지와 분량은 `src/data/README.md`의 6)에 표로 정리해 둔다. 구역을 더하거나 빼면 그 표도 고친다.
 *
 * 규칙은 `src/data/chat.yaml`의 instructions를 그대로 쓴다.
 *
 * 연구실 정보의 구역은 두 종류다. 글에는 이 순서로 들어간다.
 *   1. 직접 적은 구역: `src/data/chat.yaml`의 sections. 다른 yaml에 없는 내용(지원 안내, 연구 주제, 연락처 등)을 적는다.
 *   2. 자동으로 만드는 구역: 사이트의 다른 yaml에서 뽑는다. 지금은 현재 멤버 하나다 (membersSection).
 *      yaml을 고쳐 배포하면 챗봇이 아는 내용도 함께 바뀐다.
 *
 * 자동 구역을 늘리려면 아래에 구역을 만드는 함수를 더하고 getChatContextUncached에서 이어 붙인다
 * (논문은 getPapersUncached, 졸업생은 getAlumniProfilesUncached 등 각 로더의 Uncached 함수를 쓴다).
 *
 * 멤버는 프로필 yaml의 글로 된 항목을 모두 넣는다 (이메일과 링크 포함). 파일인 사진과 CV만 뺀다.
 * 지시문에 넣은 것은 방문자가 물으면 챗봇이 그대로 말할 수 있다. 사이트의 프로필 페이지에 이미 공개된 내용이라 넣었고,
 * 공개하지 않을 내용을 yaml에 더하게 되면 여기서 빼야 한다.
 */

/** `chat.yaml`을 읽는다: 규칙(instructions)과 직접 적은 구역들(sections). 파일이 없거나 읽지 못하면 둘 다 비어 있다 */
async function loadChatYaml(): Promise<{ instructions: string | null; sections: ChatContextSection[] }> {
  try {
    const filePath = path.join(process.cwd(), 'src', 'data', 'chat.yaml');
    const yamlText = await fs.readFile(filePath, 'utf8');
    const rawData = yaml.load(yamlText) as { instructions?: unknown; sections?: unknown } | null;

    const instructions =
      typeof rawData?.instructions === 'string' && rawData.instructions.trim() ? rawData.instructions.trim() : null;

    // 형식이 맞는 구역만 쓴다 (제목과 내용이 모두 글자여야 한다). 틀린 구역 하나 때문에 나머지까지 빠지지 않게 한다.
    const sections = (Array.isArray(rawData?.sections) ? rawData.sections : []).flatMap((section) => {
      const { title, content } = (section ?? {}) as { title?: unknown; content?: unknown };
      if (typeof title !== 'string' || typeof content !== 'string' || !title.trim() || !content.trim()) return [];
      return [{ title: title.trim(), content: content.trim() }];
    });
    return { instructions, sections };
  } catch (error) {
    console.error('Error loading chat.yaml:', error);
    return { instructions: null, sections: [] };
  }
}

/**
 * 한국어 답변에서 이 멤버를 부르는 말: 한국어 성명 뒤에 호칭을 붙인다.
 *   교수        "오병국 교수님"
 *   대학원생    과정 이름을 붙인다: "구본유 박사과정", "백혜윤 석박사통합과정", "서지명 석사과정"
 *   학부생      "사예원 학부생" (대학원 입학 예정이어도 직위가 아직 학부생이면 학부생이다)
 *   연구원      "… 연구원"
 *   그 밖       "… 학생" (직위가 아래 어느 것에도 맞지 않을 때. 예: 입학 예정자의 Pre-M.S. Student)
 * 지금 방장(캡틴)을 맡고 있는 사람은 앞에 "방장"을 붙인다 ("방장 백혜윤 석박사통합과정"). 맡았다가 끝난 사람에게는 붙이지 않는다.
 *
 * 과정은 프로필 yaml의 role.title 앞부분으로 가린다 (형식은 그 yaml 맨 위에 적혀 있다). role.type으로 가리지 않는 것은
 * 입학 예정자(ims, iphd) 때문이다: type은 같아도 지금 학부생인지는 title에만 있다.
 *
 * 부르는 말을 모델에 맡겨 두면 영문 이름을 옮겨 적다가 성이 빠지거나 순서가 뒤집힌다 ("동천님", "해윤 구 학생").
 * 그래서 쓸 말을 그대로 적어 준다. 이 말을 쓰라는 규칙은 `chat.yaml`의 instructions에 있다 ("in Korean answers call them").
 * 줄의 이름을 바꾸면 그 규칙도 함께 고친다. 한국어 이름이 없는 사람은 빈 문자열이다 (줄을 만들지 않는다).
 */
const KOREAN_COURSE_TITLES: [titleStart: RegExp, korean: string][] = [
  [/^Integrated M\.S\.\/Ph\.D\./i, '석박사통합과정'],
  [/^Ph\.D\./i, '박사과정'],
  [/^M\.S\./i, '석사과정'],
  [/^Undergraduate/i, '학부생'],
];

function koreanAddress(profile: ProfileData): string {
  const name = profile.name_ko.trim();
  if (!name) return '';
  if (profile.type === 'faculty') return `${name} 교수님`;
  const title =
    profile.type === 'researcher'
      ? '연구원'
      : (KOREAN_COURSE_TITLES.find(([titleStart]) => titleStart.test(profile.title.trim()))?.[1] ?? '학생');
  const captainNow = profile.captain?.end.toLowerCase() === 'present';
  return `${captainNow ? '방장 ' : ''}${name} ${title}`;
}

/**
 * 멤버 한 명. 첫 줄에 이름과 직위, 그 아래에 항목마다 한 줄씩 들여 쓴다. 값이 없는 항목의 줄은 만들지 않는다.
 *
 *   - Hye-Yoon Baek (백혜윤) | Integrated M.S./Ph.D. Student (4학기) | joined the lab 2024.07 | lab captain since 2026.07
 *     in Korean answers call them: 방장 백혜윤 석박사통합과정
 *     research interests: Graph ML/DL, Information Retrieval, …
 *     education: B.S. English Language & Literature, Konkuk University; … ; M.S. Computer Science & Engineering, Konkuk University
 *     degree program: admitted 2025.03
 *     email: …
 *     links: homepage https://… · GitHub https://github.com/… · LinkedIn https://… · Google Scholar https://…
 *     motto: 모든 벽은 문이다
 *     profile page: /people/members/2024-07-hyeyoon-baek/
 *
 * 넣지 않는 것은 파일뿐이다: 사진(photo)과 CV(cv).
 */
function memberBlock(profile: ProfileData): string {
  // 여러 줄로 적힌 글(소감 등)은 한 줄로 편다. 줄이 바뀌면 다음 항목처럼 보인다.
  const oneLine = (text: string | undefined) => (text ?? '').replace(/\s+/g, ' ').trim();

  const captain = profile.captain
    ? profile.captain.end === 'Present'
      ? `lab captain since ${profile.captain.start}`
      : `lab captain ${profile.captain.start} - ${profile.captain.end}`
    : '';
  const firstLine = [
    `- ${profile.name_en} (${profile.name_ko})`,
    profile.title,
    profile.joined_start ? `joined the lab ${profile.joined_start}` : '',
    captain,
  ]
    .map((part) => part.trim())
    .filter(Boolean)
    .join(' | ');

  const education = [
    ...profile.bs.map((school) => `B.S. ${school}`),
    ...profile.ms.map((school) => `M.S. ${school}`),
    ...profile.phd.map((school) => `Ph.D. ${school}`),
  ].join('; ');
  const program = [
    profile.admission ? `admitted ${profile.admission}` : '',
    profile.graduation ? `graduation ${profile.graduation}` : '',
  ]
    .filter(Boolean)
    .join(', ');
  const links = [
    ...profile.homepage.map((url) => `homepage ${url}`),
    ...profile.github.map((url) => `GitHub ${url}`),
    ...profile.linkedin.map((url) => `LinkedIn ${url}`),
    ...profile.scholar.map((url) => `Google Scholar ${url}`),
  ].join(' · ');

  const details: [label: string, value: string][] = [
    ['in Korean answers call them', koreanAddress(profile)],
    ['research interests', profile.interest.join(', ')],
    ['education', education],
    ['degree program', program],
    ['email', profile.email.join(', ')],
    ['links', links],
    ['motto', oneLine(profile.quote)],
    ['reflection', oneLine(profile.reflection)],
    ['profile page', `${profilePagePath(profile)}/`],
  ];
  return [firstLine, ...details.filter(([, value]) => value).map(([label, value]) => `  ${label}: ${value}`)].join('\n');
}

/** 멤버의 프로필 페이지 경로. 끝의 "/"는 없다. 지시문의 "profile page" 줄과 대화창의 링크 이름(getChatProfilePagesUncached)이 함께 쓴다 */
const profilePagePath = (profile: ProfileData) => `${getProfileSectionBasePath('members')}/${profile.id}`;

/**
 * 대화창이 답변 속의 프로필 페이지 링크에 붙일 이름: 프로필 페이지 경로 → 그 멤버의 이름.
 * 챗봇이 답변에 적는 프로필 경로는 위 memberBlock의 "profile page" 줄에서 온 것이다. 그래서 같은 목록(현재 멤버)과 같은 경로로 만든다.
 * `index.ts`의 getChatProfilePages가 캐시로 감싸서 내보내고, `src/app/layout.tsx`가 대화창(ChatWidget)에 넘긴다.
 */
export async function getChatProfilePagesUncached(): Promise<ChatProfilePages> {
  const profiles = await getProfilesUncached();
  return Object.fromEntries(
    profiles.map((profile) => [profilePagePath(profile), { ko: profile.name_ko.trim(), en: profile.name_en.trim() }]),
  );
}

/** 현재 멤버 구역. 출처는 멤버 페이지와 같다: `src/data/profiles/`에서 가장 최신 학기의 `profiles.yaml` */
function membersSection(profiles: ProfileData[]): string {
  const head = profiles.find((profile) => profile.type === 'faculty');
  return [
    `## Current members (${profiles.length} people, the same list as the Members page ${getProfileSectionBasePath('members')}/)`,
    head &&
      `The lab is led by ${head.name_en} (${head.name_ko}), ${head.title}${head.affiliation?.current ? `, ${head.affiliation.current}` : ''}.`,
    'One block per member. First line: English name (Korean name) | position | when they joined the lab | lab captain, if they are one. The indented lines below it belong to that member.',
    ...profiles.map(memberBlock),
  ]
    .filter(Boolean)
    .join('\n');
}

/**
 * 챗봇 지시문의 재료: 규칙과 연구실 정보. 없는 것은 null이다.
 * `index.ts`의 getChatContext가 캐시로 감싸서 내보낸다.
 */
export async function getChatContextUncached(): Promise<ChatContext> {
  const [{ instructions, sections }, profiles] = await Promise.all([loadChatYaml(), getProfilesUncached()]);
  const labInformation = [
    ...sections.map((section) => `## ${section.title}\n${section.content}`),
    profiles.length > 0 ? membersSection(profiles) : '',
  ]
    .filter(Boolean)
    .join('\n\n');
  return { instructions, labInformation: labInformation || null };
}
