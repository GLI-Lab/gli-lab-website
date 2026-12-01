import yaml from 'js-yaml';
import path from 'path';
import fs from 'fs/promises';

import { getProfileSectionBasePath } from '@/lib/profileSlug';
import { getProfilesUncached } from './profileLoader';
import type { ChatContext, ChatContextSection, ProfileData } from './types';

/**
 * 챗봇 지시문의 재료를 만든다: 챗봇이 따르는 규칙과, 챗봇에 알려 주는 연구실 정보. 서버 전용.
 *
 * 만든 것은 `src/app/api/chat/route.ts`가 챗봇 API에 넘기고, API가 "규칙, # Lab information, 오늘 날짜" 순서로 이어 붙여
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
 * 넣지 않는 것: 이메일, 학력, CV, 좌우명, 사진. 지시문에 넣은 것은 방문자가 물으면 챗봇이 그대로 말할 수 있어서,
 * 긁어 가기 쉬운 항목은 빼고 프로필 주소로 안내하게 한다.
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

/** 현재 멤버 구역. 출처는 멤버 페이지와 같다: `src/data/profiles/`에서 가장 최신 학기의 `profiles.yaml` */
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
