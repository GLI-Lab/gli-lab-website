import { getProfiles } from '@/data/loaders';
import type { ProfileData } from '@/data/loaders/types';
import { getProfileSectionBasePath } from '@/lib/profileSlug';

/**
 * 챗봇에 알려 주는 연구실 정보를 만든다. 서버 전용.
 * 만든 글은 `src/app/api/chat/route.ts`가 챗봇 API에 넘기고, API가 지시문 뒤에 붙여 모델에 보낸다
 * (`src/lib/chat/config.ts`의 buildSystemPrompt). 챗봇은 여기 적힌 것만 "확인된 사실"로 쓴다.
 *
 * 지금 넣는 것: 현재 멤버의 프로필
 *   - 출처는 사이트의 멤버 페이지와 같다: `src/data/profiles/`에서 가장 최신 학기의 `profiles.yaml` (로더 getProfiles).
 *     그래서 프로필 yaml을 고쳐 배포하면 챗봇이 아는 내용도 함께 바뀐다. 따로 맞춰 줄 것이 없다.
 *   - 사람마다 한 줄: 이름(영문·한글), 직위·과정, 합류 시기, 관심 분야, 프로필 주소.
 *   - 넣지 않는 것: 이메일, 학력, CV, 좌우명, 사진. 연락처를 물으면 챗봇은 프로필 주소로 안내한다.
 *     (지시문에 넣은 것은 방문자가 물으면 그대로 읊을 수 있으므로, 긁어 가기 쉬운 항목은 뺐다.)
 *   - 졸업생은 넣지 않는다.
 *
 * 항목을 늘리려면 아래에 구역을 만드는 함수를 더하고 getChatContext에서 이어 붙인다 (논문, 프로젝트 등).
 * 분량은 요금에 그대로 더해진다. 지금은 1,000토큰쯤이다 (질문 한 건에 약 0.01센트).
 */

/** 멤버 한 줄. 예: "- Byungkook Oh (오병국) | Assistant Professor (조교수) | joined 2024.03 | Graph ML/DL, … | /people/members/2024-03-byungkook-oh/" */
function memberLine(profile: ProfileData): string {
  return [
    `- ${profile.name_en} (${profile.name_ko})`,
    profile.title,
    profile.joined_start ? `joined ${profile.joined_start}` : '',
    profile.interest.join(', '),
    `${getProfileSectionBasePath('members')}/${profile.id}/`,
  ]
    .map((part) => part.trim())
    .filter(Boolean)
    .join(' | ');
}

function membersSection(profiles: ProfileData[]): string {
  const head = profiles.find((profile) => profile.type === 'faculty');
  return [
    `## Current members (${profiles.length} people, the same list as the Members page ${getProfileSectionBasePath('members')}/)`,
    head &&
      `The lab is led by ${head.name_en} (${head.name_ko}), ${head.title}${head.affiliation?.current ? `, ${head.affiliation.current}` : ''}.`,
    'One member per line: English name (Korean name) | position | joined the lab | research interests | profile page',
    ...profiles.map(memberLine),
    'Email addresses and other contact details are not listed here; they are on each profile page.',
  ]
    .filter(Boolean)
    .join('\n');
}

/**
 * 지시문에 붙일 연구실 정보. 자료를 읽지 못했거나 비어 있으면 null을 돌려준다.
 * 그때 챗봇은 연구실 자료 없이 답한다 (자료 때문에 챗봇이 멈추지 않게, 예외를 던지지 않는다).
 */
export async function getChatContext(): Promise<string | null> {
  try {
    const profiles = await getProfiles();
    if (profiles.length === 0) return null;
    return membersSection(profiles);
  } catch (error) {
    console.error('[chatbot] failed to build the lab information; answering without it:', error);
    return null;
  }
}
