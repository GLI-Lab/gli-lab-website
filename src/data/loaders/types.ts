// Centralized type definitions for data loaders

// =====================================================
// Profile Types
// =====================================================

export interface ProfileAffiliation {
  current: string;
  verified?: string;
}

export interface ProfileCaptain {
  start: string;
  end: string;
}

export interface ProfileYAML {
  id: string;
  role: {
    type: string | null;
    title: string | null;
  };
  name: {
    en: string | null;
    ko: string | null;
  };
  education: {
    bs: string | string[] | null;
    ms: string | string[] | null;
    phd: string | string[] | null;
  };
  interests: string[] | null;
  photos: string[] | null;
  contacts: {
    emails: string[] | null;
    homepage: string[] | null;
    github: string[] | null;
    linkedin: string[] | null;
    scholar: string[] | null;
  };
  status: {
    period: {
      admission: string | null;
      graduation: string | null;
    };
    joined: {
      start: string | null;
      end: string | null;
    };
    captain?: {
      start: string | null;
      end: string | null;
    };
    affiliation: {
      current: string | null;
      verified: string | null;
    };
  };
  quote?: string | null;
  reflection?: string | null;
}

export interface ProfileData {
  /** URL용 slug (예: 2024-03-byungkook-oh) */
  id: string;
  /** YAML 원본 id (예: [2024.03] 오병국) — 논문·프로젝트·에셋 경로 매칭용 */
  yamlId: string;
  type: string;
  title: string;
  name_en: string;
  name_ko: string;
  admission: string;
  bs: string[];
  ms: string[];
  phd: string[];
  joined_start: string;
  joined_end: string;
  graduation?: string;
  affiliation?: ProfileAffiliation;
  captain?: ProfileCaptain;
  interest: string[];
  photo: string[];
  email: string[];
  homepage: string[];
  github: string[];
  linkedin: string[];
  scholar: string[];
  cv?: string;
  cvVersion?: string;
  quote?: string;
  reflection?: string;
}

/**
 * 사람 링크 하나. 클릭 주소와, 호버 카드에 보여줄 짧은 프로필.
 * `href`는 `/`로 끝난다(next.config의 trailingSlash: true).
 */
export interface ProfileLinkTarget {
  href: string;
  nameEn: string;
  nameKo: string;
  /** role.title. 예: "Ph.D. Student (3학기)" */
  title: string;
  photo: string;
  /** 소속, 입학, 참여 기간 중 카드에 넣을 한 줄. 없으면 빈 문자열 */
  summary: string;
  /** 캡틴을 맡은 기간 (지금 맡고 있으면 end가 "Present"). 맡은 적이 없으면 없다. 호버 카드가 이 사람을 노란 바탕으로 그린다 */
  captain?: ProfileCaptain;
  /** 교수(role.type이 faculty)일 때만 true. 호버 카드가 이 사람을 브랜드 색(옅은 초록) 바탕으로 그린다 */
  isFaculty?: boolean;
  /**
   * 교수의 참여 기간(status.joined). 예: "2024.03 - Present".
   * 있으면 호버 카드가 맨 아래에 "Lab Director: <기간>"을 초록색으로 한 줄 넣는다. 교수가 아니면 없다
   */
  directorPeriod?: string;
}

/**
 * 사람 ID(YAML id) → 프로필 링크 사전.
 * 서버에서 `getProfileLinks()`가 members·alumni 프로필을 읽어 한 번 만들고,
 * 논문·특허·프로젝트·뉴스·세미나·스터디 컴포넌트는 이 사전만 받아서 링크와 호버 카드를 만든다.
 * 주소만 필요하면 `getProfileHref(id, links)`로 `links[id].href`를 꺼낸다.
 *
 * 키는 `src/data/profiles/[YYYY-S] profiles*.yaml`의 `id`이고, 다른 YAML들은 이 값을 `ID`로 참조한다.
 *   paper.yaml   : authors: [{ ID: "[2024.03] 오병국", ... }]
 *   seminar.yaml : Presenter: { ID: "[2024.06] 서지명", ... }
 *   news.yaml    : "<profile=[2024.03] 오병국>오병국</>"
 *
 * 같은 사람이 members와 alumni 양쪽에 있으면(학부연구생 alumni가 현재 멤버인 경우) members 경로가 된다.
 *
 * 예: {
 *   "[2024.03] 오병국": { href: "/people/members/2024-03-byungkook-oh/", nameEn: "Byungkook Oh", ... },
 *   "[2024.07] 지상준": { href: "/people/alumni/2024-07-sangjun-ji/", nameEn: "Sangjun Ji", ... },
 * }
 */
export type ProfileLinks = Record<string, ProfileLinkTarget>;

export interface ProfileItemProps extends ProfileData {
  onClick?: () => void;
  isSelected?: boolean;
  isAlumniPage?: boolean;
}

export interface ProfileDetailProps extends ProfileData {
  studies?: StudyData[];
  papers?: PaperData[];
  patents?: PatentData[];
  projects?: ProjectData[];
  seminars?: SeminarData[];
  isAlumniPage?: boolean;
  /** 논문·특허 저자 이름에 붙이는 사람 링크. 없으면 이름은 텍스트로 남긴다 */
  profileLinks?: ProfileLinks;
}

// =====================================================
// Paper Types
// =====================================================

export type PaperType = 'journal' | 'conference';
export type PaperScope = 'international' | 'domestic';
export type PaperStatus = 'Accepted' | 'In Progress' | 'Under Review';

export interface AuthorData {
  ID?: string;
  name: string;
  position: 'first' | 'co';
  isCorresponding?: boolean;
}

export type PaperTitle = string | { ko: string; en: string };

interface BasePaperData {
  title: PaperTitle;
  year: number;
  venue: { name: string; acronym: string };
  links?: {
    [key: string]: string | null | undefined;
  };
  notes: { normal: string; important: string };
  authors: AuthorData[];
}

export interface AcceptedPaperData extends BasePaperData {
  status: 'Accepted';
  filter: { type: PaperType; scope: PaperScope };
}

export interface OngoingPaperData extends BasePaperData {
  status: 'In Progress' | 'Under Review';
  filter: { type: ''; scope: '' };
}

export type PaperData = AcceptedPaperData | OngoingPaperData;

// =====================================================
// Study Types
// =====================================================

export interface StudyData {
  id: string;
  title: string;
  description: string;
  participants: string[];
  start_date: string;
  end_date: string;
  status: string;
  link?: string;
}

// =====================================================
// Seminar Types
// =====================================================

export interface SeminarData {
  title: string;
  date: string;
  description?: string | null;
  season?: string | null;
  Presenter?: { ID: string; name: string } | null;
  slide?: string | null;
  slideExists?: boolean;
}

// =====================================================
// News Types
// =====================================================

/** `chat.yaml`에 직접 적는 구역 하나. 챗봇 지시문의 "Lab information"에 `## 제목` 아래로 들어간다 */
export interface ChatContextSection {
  title: string;
  content: string;
}

/** 챗봇 지시문의 재료. 챗봇 API의 `ChatPromptParts`(src/lib/chat/config.ts)와 같은 모양이다 */
export interface ChatContext {
  /** 챗봇이 따르는 규칙. `chat.yaml`의 instructions. 적혀 있지 않거나 읽지 못했으면 null */
  instructions: string | null;
  /** 확인된 연구실 정보. `chat.yaml`의 구역과 자동으로 만든 구역을 이어 붙인 글. 넣을 것이 없으면 null */
  labInformation: string | null;
}

/**
 * 챗봇 대화창이 답변 속의 프로필 페이지 링크에 붙이는 이름 (src/components/Chat/LinkedText.tsx).
 * 키는 현재 멤버의 프로필 페이지 경로다. 끝의 "/"는 없다 (예: "/people/members/2024-07-hyeyoon-baek"). 값은 그 멤버의 이름이다.
 */
export type ChatProfilePages = Record<string, { ko: string; en: string }>;

/**
 * 챗봇 대화창의 예시 질문 한 분류 (`chat-examples.yaml`의 categories 하나).
 * 대화창은 예시 목록을 펼치거나 새로 고칠 때마다 분류마다 show개씩 무작위로 골라 보여 준다 (src/components/Chat/exampleDeck.ts).
 */
export interface ChatExampleCategory {
  /** 분류 이름. 화면에는 나오지 않는다 */
  name: string;
  /** 한 번에 이 분류에서 보여 줄 질문 수. 1 이상이다 (0으로 적힌 분류는 로더가 뺀다) */
  show: number;
  /** 보여 줄 수 있는 질문들 (often의 질문도 여기에 들어 있다). 하나 이상이고, 모든 분류를 통틀어 겹치는 것이 없다 (variants의 다른 표현까지 쳐서) */
  questions: string[];
  /** questions 가운데 다른 질문보다 두 배 자주 보여 줄 것 (yaml의 often 칸). 없거나 비어 있으면 모든 질문이 같은 횟수로 나온다 */
  often?: string[];
  /**
   * 표현이 둘 이상인 질문들 (yaml에 [한글 질문, 영어 질문]처럼 묶어 적은 것). 목록 하나가 질문 하나의 표현들이고, 첫째 표현이 questions에 들어 있는 그 질문이다.
   * 대화창은 그 질문이 나올 차례마다 표현 가운데 하나를 무작위로 골라 보여 준다. 나오는 횟수는 표현이 하나인 질문과 같다.
   * 없으면 모든 질문의 표현이 하나다.
   */
  variants?: string[][];
}

export interface NewsData {
  date: string;
  type: 'Member' | 'Publication' | 'Funding' | 'General';
  content: string;
  selected?: boolean;
}

// =====================================================
// Patent Types
// =====================================================

export type PatentScope = 'international' | 'domestic';

export interface PatentAuthorData {
  ID?: string;
  name: string;
}

export interface PatentData {
  title: {
    ko: string;
    en: string;
  };
  scope: PatentScope;
  status: {
    filed: { date: string | null; number: string | null };
    registered: { date: string | null; number: string | null };
  };
  authors: PatentAuthorData[];
  link?: string | null;
}

// =====================================================
// Project Types
// =====================================================

/** YAML에서 image는 url과 선택적 width(px) */
export interface ProjectImage {
  url: string;
  width?: number;
}

export interface ProjectParent {
  funder: string;
  program: string | null;
}

export interface ProjectMain {
  funder: string | null;
  program: string | null;
}

/** 프로젝트 참여 인원 (profiles.yaml / profiles-alumni.yaml의 id와 연결) */
export interface ProjectMember {
  ID?: string;
  name: string;
}

/** 실무책임자: since(시작)와 until(끝). until이 있으면 '이전' 실무책임자 */
export interface ProjectManager extends ProjectMember {
  /** 실무책임자를 맡기 시작한 시점 (YYYY-MM) */
  since?: string;
  /** 실무책임자를 끝낸 시점 (YYYY-MM). 값이 있으면 '실무책임자 (이전)'로 표시 */
  until?: string;
}

export interface ProjectYAML {
  title: string;
  type: string;
  role: string;
  parent: ProjectParent;
  main: ProjectMain;
  start_date: string;
  end_date: string;
  /** 기관 로고: url 필수, width(px) 선택 */
  image?: { url: string; width?: number } | string | null;
  /** 실무책임자 목록. until이 있으면 '이전', 없으면 '현재'. 단수 manager도 허용 */
  managers?: ProjectManager[] | null;
  manager?: ProjectManager | null;
  /** 참여자 (참여기간 구분 없이 누적) */
  participants?: ProjectMember[] | null;
}

export interface ProjectData {
  title: string;
  type: string;
  role: string;
  parent: ProjectParent;
  main: ProjectMain;
  start_date: string;
  end_date: string;
  image: ProjectImage | null;
  /** 실무책임자 목록 (YAML 순서 유지). until 유무로 현재/이전 구분 */
  managers: ProjectManager[];
  participants: ProjectMember[];
}

 