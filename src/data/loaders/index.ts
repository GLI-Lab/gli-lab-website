import { unstable_cache } from 'next/cache';

import { getChatContextUncached, getChatProfilePagesUncached } from './chatContextLoader';
import { getChatExamplesUncached } from './chatExamplesLoader';
import { getNewsUncached } from './newsLoader';
import { getPapersUncached } from './paperLoader';
import { getPatentsUncached } from './patentLoader';
import { getProfilesUncached, getAlumniProfilesUncached } from './profileLoader';
import { getProjectsUncached } from './projectLoader';
import { getSeminarsUncached, type GetSeminarsOptions } from './seminarLoader';
import { getStudiesUncached } from './studyLoader';
import type { ChatContext, ChatExampleCategory, ChatProfilePages, ProfileData, ProfileLinkTarget, ProfileLinks } from './types';

const REVALIDATE_SECONDS = 3600;
const isDev = process.env.NODE_ENV === 'development';
/** 배포마다 바뀌면 Data Cache 엔트리가 새로 만들어짐 (Vercel: VERCEL_DEPLOYMENT_ID) */
const DEPLOY_CACHE_BUST =
  process.env.VERCEL_DEPLOYMENT_ID ||
  process.env.VERCEL_GIT_COMMIT_SHA ||
  process.env.NEXT_BUILD_ID ||
  'local';

/**
 * @param revalidate 결과를 기억해 두는 시간(초). false면 기한 없이 기억한다 (배포가 바뀌면 키가 달라져 새로 만든다).
 *   이 값은 로더를 부른 정적 페이지의 재생성 주기(ISR)로 올라간다 (README의 3) 참고). 기한이 없는 로더는 주기를 만들지 않는다.
 */
function createCachedLoader<T>(
  key: string,
  loader: () => Promise<T>,
  tags: string[],
  revalidate: number | false = REVALIDATE_SECONDS,
): () => Promise<T> {
  // 개발 모드에서는 캐시를 우회해서 YAML 변경이 즉시 반영되도록
  if (isDev) {
    return loader;
  }
  return () =>
    unstable_cache(loader, [key, DEPLOY_CACHE_BUST], {
      revalidate,
      tags: ['loaders', ...tags],
    })();
}

const loadNews = createCachedLoader('news', getNewsUncached, ['news']);
const loadPapers = createCachedLoader('papers', getPapersUncached, ['papers']);
const loadPatents = createCachedLoader('patents', getPatentsUncached, ['patents']);
const loadStudies = createCachedLoader('studies', getStudiesUncached, ['studies']);
const loadProjects = createCachedLoader('projects', getProjectsUncached, ['projects']);
const loadSeminars = createCachedLoader('seminars', getSeminarsUncached, ['seminars']);
const loadProfiles = createCachedLoader('profiles-members', getProfilesUncached, ['profiles', 'profiles-members']);
const loadAlumniProfiles = createCachedLoader('profiles-alumni', getAlumniProfilesUncached, ['profiles', 'profiles-alumni']);
const loadChatContext = createCachedLoader('chat-context', getChatContextUncached, ['chat-context', 'profiles', 'profiles-members']);
// 예시 질문은 모든 페이지의 layout이 부른다. 기한을 두면 그 1시간이 사이트의 모든 정적 페이지에 재생성 주기로 붙는다
// (지금은 로더를 쓰지 않아 다음 배포까지 그대로인 Hiring, Topics 같은 페이지까지). yaml은 배포할 때만 바뀌므로 기한 없이 기억한다.
const loadChatExamples = createCachedLoader('chat-examples', getChatExamplesUncached, ['chat-examples', 'profiles', 'profiles-members'], false);
// 프로필 페이지의 이름도 모든 페이지의 layout이 부른다. 같은 까닭으로 기한 없이 기억한다 (프로필 yaml도 배포할 때만 바뀐다).
const loadChatProfilePages = createCachedLoader('chat-profile-pages', getChatProfilePagesUncached, ['chat-profile-pages', 'profiles', 'profiles-members'], false);

export const getNews = loadNews;
export const getPapers = loadPapers;
export const getPatents = loadPatents;
export const getStudies = loadStudies;
export const getProjects = loadProjects;
export const getProfiles = loadProfiles;
export const getAlumniProfiles = loadAlumniProfiles;

/**
 * 챗봇 지시문의 재료: 규칙(`chat.yaml`의 instructions)과 연구실 정보(`chat.yaml`의 구역 + 현재 멤버 목록).
 * 만드는 곳은 chatContextLoader.ts. 없는 것은 null로 돌려주고, 하나라도 null이면 챗봇 API는 대비용 지시문으로 답한다.
 * 예외를 던지지 않는다: 자료 때문에 챗봇이 멈추면 안 되고, 실패한 결과가 한 시간 동안 캐시에 남아서도 안 된다.
 */
export async function getChatContext(): Promise<ChatContext> {
  try {
    return await loadChatContext();
  } catch (error) {
    console.error('Error building the chatbot context; answering without it:', error);
    return { instructions: null, labInformation: null };
  }
}

/**
 * 챗봇 대화창의 예시 질문 (`chat-examples.yaml`). 분류마다 질문 목록과 한 번에 보여 줄 개수가 들어 있다.
 * 만드는 곳은 chatExamplesLoader.ts. 멤버 목록도 읽는다: 멤버의 좌우명을 빗댄 질문은 그 멤버가 현재 멤버일 때만 남긴다.
 * 예외를 던지지 않는다. 모든 페이지의 layout이 부르므로, 이 파일 하나 때문에 사이트가 그려지지 않으면 안 된다.
 * 읽지 못하면 빈 목록을 돌려주고, 그때 대화창은 코드에 적힌 예시 질문을 보여 준다. 실패한 결과는 캐시에 남지 않는다.
 * 결과는 다음 배포까지 기억한다 (다른 로더와 달리 1시간 기한이 없다. 까닭은 위 loadChatExamples의 주석에 있다).
 */
export async function getChatExamples(): Promise<ChatExampleCategory[]> {
  try {
    return await loadChatExamples();
  } catch (error) {
    console.error('Error loading chat-examples.yaml; the chat widget shows its built-in examples:', error);
    return [];
  }
}

/**
 * 챗봇 대화창이 답변 속의 프로필 페이지 링크에 붙일 이름: 현재 멤버의 프로필 페이지 경로 → 그 멤버의 이름.
 * 만드는 곳은 chatContextLoader.ts. 대화창은 답변에 나온 프로필 경로를 "아이콘 + 그 멤버의 이름"으로 그린다 (src/components/Chat/LinkedText.tsx).
 * 예외를 던지지 않는다 (모든 페이지의 layout이 부른다). 읽지 못하면 빈 목록을 돌려주고, 그때 프로필 링크에는 "Members"가 적힌다.
 * 결과는 다음 배포까지 기억한다 (getChatExamples와 같다).
 */
export async function getChatProfilePages(): Promise<ChatProfilePages> {
  try {
    return await loadChatProfilePages();
  } catch (error) {
    console.error('Error loading the profile page names; the chat widget labels profile links "Members":', error);
    return {};
  }
}

export async function getSeminars(options?: GetSeminarsOptions) {
  const all = await loadSeminars();
  const count = options?.count;
  return count !== undefined ? all.slice(0, count) : all;
}

export type { GetSeminarsOptions };

/**
 * 사람 ID(YAML id) → 프로필 링크 사전(`ProfileLinks`)을 만든다.
 *
 * 논문·특허·프로젝트·뉴스·세미나·스터디 페이지는 사람을 YAML `ID`로만 참조하므로,
 * 그 ID를 클릭 가능한 주소로 바꾸는 규칙을 여기 한 곳에서 처리하고 결과만 컴포넌트에 넘긴다.
 * 컴포넌트는 `getProfileHref(id, links)`(= `links[id].href`)로 주소를 꺼내고,
 * 호버 카드는 `links[id]`의 이름·사진·요약을 쓴다.
 *
 * 규칙
 *   - 경로: members면 `/people/members/`, alumni면 `/people/alumni/`
 *   - slug: `ProfileData.id` (예: "2024-03-byungkook-oh", profileLoader가 yamlId + 영문 이름으로 생성)
 *   - 끝에 `/` (next.config의 trailingSlash: true에 맞춤)
 *   - 같은 사람이 양쪽에 있으면 members 우선. alumni를 먼저 넣고 members로 덮어써서 구현.
 *     (학부연구생 alumni가 현재 멤버로 계속 있는 경우가 실제로 있음)
 *
 * 입력(프로필 로더 결과)과 출력 예
 *   members: [{ yamlId: "[2024.03] 오병국", id: "2024-03-byungkook-oh", ... }]
 *   alumni:  [{ yamlId: "[2024.07] 지상준", id: "2024-07-sangjun-ji", ... }]
 *   → { "[2024.03] 오병국": { href: "/people/members/2024-03-byungkook-oh/", ... },
 *       "[2024.07] 지상준": { href: "/people/alumni/2024-07-sangjun-ji/", ... } }
 *
 * 프로필 로더(`getProfiles`, `getAlumniProfiles`)가 이미 unstable_cache로 캐시되므로 별도 캐시는 두지 않는다.
 */
const PROFILE_PLACEHOLDER_PHOTO = '/images/profiles/ku_basic_1_down.webp';

function formatJoined(profile: ProfileData): string {
  const start = profile.joined_start?.trim() ?? '';
  const end = profile.joined_end?.trim() ?? '';
  if (start && end) return `${start} - ${end}`;
  if (start) return `${start} -`;
  return end;
}

/** 호버 카드의 회색 줄. 프로필 카드에 보이는 항목 중 하나만 고른다. 레이블 뒤에는 콜론을 붙여 쓴다 (예: "Admission: 2025.03") */
function formatProfileSummary(profile: ProfileData, isAlumni: boolean): string {
  const affiliation = profile.affiliation?.current?.trim();
  if (affiliation) return affiliation;

  const joined = formatJoined(profile);
  const shortStay = profile.type === 'intern' || profile.type === 'pms' || profile.type === 'pphd';
  if ((isAlumni || shortStay) && joined) return `Joined: ${joined}`;
  if (!isAlumni && profile.admission?.trim()) return `Admission: ${profile.admission.trim()}`;
  if (joined) return `Joined: ${joined}`;
  return '';
}

function toProfileLinkTarget(profile: ProfileData, href: string, isAlumni: boolean): ProfileLinkTarget {
  return {
    href,
    nameEn: profile.name_en,
    nameKo: profile.name_ko,
    title: profile.title,
    photo: profile.photo?.[0] || PROFILE_PLACEHOLDER_PHOTO,
    summary: formatProfileSummary(profile, isAlumni),
    // 캡틴을 맡은 적이 있는 사람만 값이 있다 (profileLoader가 시작·끝이 모두 있을 때만 채운다)
    ...(profile.captain ? { captain: profile.captain } : {}),
    // 교수만 표시한다. 호버 카드가 브랜드 색 바탕으로 그리고, 맨 아래에 참여 기간(status.joined)을 "Lab Director: <기간>" 줄로 보여 준다.
    // 그 위 회색 줄(summary)에는 소속(status.affiliation.current)이 온다
    ...(profile.type === 'faculty' ? { isFaculty: true } : {}),
    ...(profile.type === 'faculty' && formatJoined(profile) ? { directorPeriod: formatJoined(profile) } : {}),
  };
}

export async function getProfileLinks(): Promise<ProfileLinks> {
  const [members, alumni] = await Promise.all([getProfiles(), getAlumniProfiles()]);
  const links: ProfileLinks = {};
  for (const profile of alumni) {
    if (profile.yamlId) links[profile.yamlId] = toProfileLinkTarget(profile, `/people/alumni/${profile.id}/`, true);
  }
  for (const profile of members) {
    if (profile.yamlId) links[profile.yamlId] = toProfileLinkTarget(profile, `/people/members/${profile.id}/`, false);
  }
  return links;
}
