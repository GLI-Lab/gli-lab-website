## 목차

- [1) YAML과 로더](#1-yaml과-로더)
- [2) unstable_cache 적용 대상과 사용 이유](#2-unstable_cache-적용-대상과-사용-이유)
- [3) 정적 페이지에서의 동작](#3-정적-페이지에서의-동작)
- [4) 동적 페이지에서의 동작](#4-동적-페이지에서의-동작)
- [5) 이 사이트에서 실제 역할](#5-이-사이트에서-실제-역할)
- [6) 챗봇에 알려 주는 정보](#6-챗봇에-알려-주는-정보)

## 1) YAML과 로더

`src/data/*.yaml`(프로필은 `src/data/profiles/`)을 페이지가 직접 읽지 않는다. `src/data/loaders/`가 파일을 읽어 가공하고, 서버 컴포넌트가 그 결과로 HTML을 그린다. 클라이언트에 YAML이나 로더 결과가 API로 넘어가지는 않는다.

내용이 바뀌는 시점은 **git에 넣고 `next build`한 뒤 배포**할 때뿐이다. 서버에 YAML만 고쳐도 정적 HTML은 그대로다.

갤러리는 YAML 로더를 쓰지 않는다. `src/components/Gallery/utils.ts`의 `getGalleryItems()`가 `public/images/gallery`를 `readdirSync`한다. 사진도 `public/`에 커밋하고 재배포해야 반영된다.

## 2) unstable_cache 적용 대상과 사용 이유

적용 위치는 `src/data/loaders/index.ts`의 `createCachedLoader`다. 다음 export가 감싸져 있다.

| export | YAML |
| --- | --- |
| `getNews` | `news.yaml` |
| `getSeminars` | `seminar.yaml` |
| `getStudies` | `study.yaml` |
| `getPapers` | `paper.yaml` |
| `getPatents` | `patent.yaml` |
| `getProjects` | `project.yaml` |
| `getProfiles` / `getAlumniProfiles` | `profiles/*.yaml` |
| `getChatContext` | `chat.yaml`, `profiles/*.yaml` (6) 참고) |

`getProfileLinks()`는 위 프로필 로더를 호출하므로 캐시를 그대로 쓴다. `getGalleryItems()`는 여기에 없다.

의도한 이유: 서버에서 YAML을 파싱·가공한 결과를 저장해 두고, **같은 함수가 다시 호출돼도 1시간(`revalidate: 3600`) 안이면 재파싱하지 않는다.** 캐시 키에 `DEPLOY_CACHE_BUST`를 넣어 배포가 바뀌면 칸을 가른다. `next dev`에서는 캐시를 건너뛰어 YAML 수정이 즉시 보인다.

`unstable_cache` 자체는 HTML 캐시가 아니다. 로더가 다시 불렸을 때, 1시간이 지났으면 그때 YAML을 다시 읽는다. 다만 `revalidate: 3600`은 이 로더를 쓰는 정적 페이지의 ISR 주기로 **따라 올라간다.** 페이지에 `export const revalidate`는 없다. 그 결과는 3)에서 다룬다.

## 3) 정적 페이지에서의 동작

**원래 정적 페이지는 이미 만들어 둔 HTML을 다음 배포까지 무한정 재사용한다.** YAML 로더의 `unstable_cache`에 `revalidate: 3600`을 두면 Next가 그 값을 페이지 ISR로 올려, **1시간이 지난 뒤 다음 요청에서 HTML을 다시 그릴 수 있게** 된다. 1시간마다 타이머가 돌아가며 재생성하는 것은 아니다.

**그래서 정적 페이지는 `unstable_cache` 혜택을 사실상 보지 못한다.** 방문마다 YAML을 다시 안 읽는 이유는 캐시가 아니라 빌드된 HTML 때문이고, 3600이 하는 일은 그 무제한 재사용을 1시간으로 끊을 수 있게 만드는 것이다.

확인: `npx next build` 표의 `○ (Static)`. 페이지에 `export const revalidate`는 없고, `Revalidate 1h`는 로더의 3600이 올라온 결과다.

| 경로 | 로더 | Revalidate |
| --- | --- | --- |
| `/` | `getNews`, `getSeminars`, `getProfileLinks`, `getGalleryItems`, `getPapers`, `getPatents`, `getProjects` | 1h |
| `/board/news` | `getNews`, `getProfileLinks`, `getPapers`, `getPatents`, `getProjects` | 1h |
| `/board/seminar` | `getSeminars`, `getProfileLinks` | 1h |
| `/board/study` | `getStudies`, `getProfileLinks` | 1h |
| `/publications/papers` | `getPapers`, `getProfileLinks` | 1h |
| `/publications/patents` | `getPatents`, `getProfileLinks` | 1h |
| `/research/projects` | `getProjects`, `getProfileLinks` | 1h |
| `/board/lectures` | 없음 | 없음 (다음 배포까지) |
| `/board/resources` | 없음 | 없음 (다음 배포까지) |
| `/contact/hiring` | 없음 | 없음 (다음 배포까지) |
| `/contact/information` | 없음 | 없음 (다음 배포까지) |
| `/people/professor` | 없음 | 없음 (다음 배포까지) |
| `/publications` | 없음 | 없음 (다음 배포까지) |
| `/research/topics` | 없음 | 없음 (다음 배포까지) |

빌드 때 로더가 YAML을 읽고 HTML을 `.html`로 써 둔다. 이후 방문은 그 HTML을 준다. 캐시가 없어도 `/board/news`를 열 때마다 `news.yaml`을 다시 읽지 않는다.

남아 있는 동작 두 가지는 혜택이라고 보기 어렵다.

- 빌드 중 여러 페이지가 같은 `getNews()` 등을 호출할 때 파싱을 한 번으로 줄인다. YAML이 작아 체감이 없다.
- 위 ISR. 디스크의 YAML이 같으면 다시 그려도 결과도 같다. **같은 HTML을 다시 그릴 수 있는 부작용에 가깝다.**

표에서 Revalidate가 없는 행은 로더를 안 쓰므로 1시간이 없다. 다음 배포까지 HTML을 그대로 준다.

새 배포는 `next build`가 HTML을 다시 만들므로 이전 1시간을 기다리지 않는다. 타이머는 이번 빌드부터 다시 센다.

## 4) 동적 페이지에서의 동작

확인: 페이지에 `export const dynamic = 'force-dynamic'`이 있고, 빌드 산물에 `.html`이 없다. 방문마다 서버가 페이지를 다시 그린다.

| 경로                | 데이터                               | `unstable_cache`        |
| ----------------- | --------------------------------- | ----------------------- |
| `/people/members` | `getProfiles`                     | 사용. 1시간 동안 YAML 재파싱 안 함 |
| `/people/alumni`  | `getAlumniProfiles`               | 사용. 1시간 동안 YAML 재파싱 안 함 |
| `/board/gallery`  | `getGalleryItems` (`readdirSync`) | 없음. 요청마다 폴더를 읽음         |
| `/publications/papers/<slug>` | `getPapers` | 사용. 1시간 동안 YAML 재파싱 안 함 |
| `/publications/patents/<slug>` | `getPatents` | 사용. 1시간 동안 YAML 재파싱 안 함 |
| `/api/chat` (챗봇 API) | `getChatContext` | 사용. 1시간 동안 글을 다시 만들지 않음 |

요청 단위로 캐시가 의미 있는 곳은 멤버·alumni와 개별 논문·특허 주소다. 개별 논문·특허 주소를 동적으로 둔 이유는 `src/app/README.md`의 6-4)에 있다. 갤러리 주석 `즉각 업데이트 가능`은 폴더만 넣으면 바로 보인다는 가정이었고, 실제로는 재배포해야 한다.

`?view=list` 같은 쿼리는 콘텐츠가 아니라 UI 상태다. 클라이언트(`ProfileCards`, `GalleryGrid`)가 `useSearchParams`로 읽는다.

## 5) 이 사이트에서 실제 역할

YAML·갤러리·프로필 사진 모두 배포 단위로만 바뀐다. 그 전제면 정적 페이지의 방문 비용을 줄이기 위해 로더에 `unstable_cache`를 둘 필요는 거의 없다. 있어도 큰 문제는 아니지만, 홈·뉴스 등에 1시간 ISR이 붙는 부작용이 있다.

멤버·갤러리까지 뉴스처럼 정적으로 만들면 요청 단위 역할도 없어진다. 새 내용은 다음 `next build`에서 반영된다.

## 6) 챗봇에 알려 주는 정보

챗봇에 주는 글은 두 가지다. 챗봇이 따르는 **규칙**과, 챗봇에 알려 주는 **연구실 정보**다. 챗봇은 연구실에 대해 연구실 정보에 들어 있는 것만 확인된 사실로 쓴다. 둘 다 `src/data/loaders/chatContextLoader.ts`가 만들고 `getChatContext()`로 내보낸다. 챗봇 API(`src/app/api/chat/route.ts`)가 질문을 받을 때마다 받아서 "규칙, 연구실 정보, 후속 질문 규칙, 오늘 날짜" 순서로 이어 붙여 모델에 보낸다. 뒤의 둘은 자료가 아니라 코드에 있다. 흐름 전체는 `src/components/Chat/README.md`의 10)에 있다.

지금 들어가는 것 (2026년 12월 기준):

| 종류 | 데이터 | 자료 위치 | 들어가는 항목 | 분량 (추정) |
| --- | --- | --- | --- | --- |
| 규칙 | 챗봇이 따르는 규칙 14줄 | `src/data/chat.yaml`의 `instructions` | 역할, 연구실 정보를 다루는 법, 모르면 모른다고 하기, 말투(친절하게, 이모티콘은 답변 하나에 한두 개), 가벼운 질문에는 장난스럽게 받아 주고(모토를 빗댄 질문이나 대학원·연구·논문 같은 농담이면 연구실 정보와 엮어서) 정보를 묻는 질문에는 바로 답하기 | 약 2,500자, 620~710토큰 |
| 연구실 정보 | 직접 적은 구역 5개 | `src/data/chat.yaml`의 `sections` | 지원 안내(Hiring 페이지 요약), 연구 비전과 주제(Topics 페이지 요약), 이메일과 위치(Email & Location 페이지), 연구실 기본 정보와 생활(설립 시기, 코어 시간, 장학금, 교수님의 취미), 챗봇과 사이트 소개(캐릭터 "수리"와 거기 담긴 뜻, 누가 어떻게 만드는지). 뒤의 둘은 페이지에 없고 교수님이 직접 알려 준 내용이다 | 약 3,800자, 2,420~3,470토큰 |
| 연구실 정보 | 현재 멤버 20명 | `src/data/profiles/`의 최신 학기 `profiles.yaml` | 맨 위에 지도교수 한 줄. 그 아래 사람마다 한 묶음. 첫 줄: 이름(영문·한글), 직위·과정, 합류 시기, 캡틴 여부. 이어지는 줄: 관심 분야, 학력, 입학·졸업 시기, 이메일, 링크(홈페이지·GitHub·LinkedIn·Scholar), 좌우명, 소감, 프로필 주소 | 약 9,700자, 2,660~3,150토큰 |
| 후속 질문 규칙 | 답변 끝에 이어서 물을 만한 질문을 적게 하는 규칙 13줄 | 자료 없음. 코드에 있다 (`src/lib/chat/followUps.ts`의 `FOLLOW_UP_INSTRUCTIONS`) | 질문의 종류(가벼운 질문 하나, 연구실에 대한 진지한 질문 하나), 앞 대화와 겹치지 않기, 적는 형식 | 약 1,500자, 380~430토큰 |
| 날짜 | 오늘 날짜 한 줄 (한국 시간) | 자료 없음. 코드가 요청마다 만든다 (`src/lib/chat/config.ts`) | 날짜와 요일 | 약 90자, 20토큰 |
| 합계 | | | | 약 17,600자, 6,120~7,780토큰 |

- 규칙은 `chat.yaml`에 적힌 것을 그대로 쓴다. 코드에는 규칙의 사본이 없다.
- 후속 질문 규칙만은 `chat.yaml`이 아니라 코드에 있다. 모델이 적는 형식을 같은 파일의 코드가 읽어서, 글과 코드가 함께 바뀌어야 하기 때문이다. 이 기능의 설명은 `src/components/Chat/README.md`의 11)에 있다. 대비용 문구로 답하는 동안에는 이 규칙을 붙이지 않는다.
- 규칙이나 연구실 정보 중 하나라도 읽지 못하면 (예: `chat.yaml`의 문법이 깨짐, `instructions` 칸이 비어 있음) 챗봇은 둘 다 쓰지 않고 코드의 대비용 문구로 답한다 (`src/lib/chat/config.ts`의 `NO_INFORMATION_INSTRUCTIONS`). 그동안은 멤버에 대해서도 "자료가 아직 연결되지 않았다"고 답하고, 서버 로그에 `Error loading chat.yaml`이 남는다.
- 토큰 수는 한글 1자를 1~1.5토큰, 그 밖의 글자는 3.5~4자를 1토큰으로 본 추정이다. 실제 값은 모델에 보내 봐야 안다.
- 요금은 분량에 비례한다. 지시문은 질문마다 통째로 들어가므로, 1,000토큰을 더하면 질문 한 건에 약 0.01센트가 는다 (`gpt-6-luna`의 입력 단가 기준).
- 연구실 정보에는 `chat.yaml`의 구역이 먼저, 멤버 목록이 그 뒤에 들어간다.
- 멤버는 프로필 yaml의 글로 된 항목을 모두 넣는다. 값이 없는 항목은 줄을 만들지 않는다 (지금 입학 시기는 8명에게만 있고, 소감은 아무에게도 없다). 캡틴은 `status.captain`이 있는 사람의 첫 줄에 기간과 함께 적는다.
- 이메일과 링크가 들어 있으므로, 방문자가 물으면 챗봇이 그대로 알려 준다. 사이트의 프로필 페이지에 이미 공개된 내용이라 넣었다. 공개하지 않을 내용을 프로필 yaml에 더하게 되면 `chatContextLoader.ts`의 `memberBlock`에서 그 항목을 뺀다.

넣지 않는 것:

- 멤버의 사진과 CV. 파일이라 글로 넣을 수 없다. 프로필 주소로 안내하면 거기서 볼 수 있다.
- 졸업생, 논문, 특허, 프로젝트, 소식, 세미나, 스터디, 강의. 아직 연결하지 않았다. 이런 질문에는 모델이 원래 아는 범위에서 답하고 부정확할 수 있다고 밝힌다.

바꾸는 방법은 네 가지다. 바꿨으면 위 표도 함께 고친다.

| 바꾸려는 것 | 방법 |
| --- | --- |
| 챗봇의 규칙이나 말투 | `chat.yaml`의 `instructions`를 고친다. 빼면 안 되는 규칙 두 줄이 그 파일 머리말에 적혀 있다 |
| 답변 아래 후속 질문의 종류나 규칙 | `src/lib/chat/followUps.ts`의 `FOLLOW_UP_INSTRUCTIONS`를 고친다. 가벼운 질문의 범위는 `chat.yaml`의 규칙이 장난스럽게 받아 주라고 한 범위와 맞춰 둔다 |
| 다른 YAML에 없는 내용 (지원 안내, 연구 주제, 연락처와 위치 등) | `chat.yaml`의 `sections`에 제목과 글을 적는다. 형식은 그 파일 머리말에 있다. 페이지 내용과 따로 관리되므로, 페이지를 고치면 여기도 고친다 |
| 다른 YAML에 이미 있는 자료 (논문, 졸업생, 소식 등) | `chatContextLoader.ts`에 구역을 만드는 함수를 더하고 `getChatContextUncached`에서 이어 붙인다. YAML을 고치면 챗봇이 아는 내용도 함께 바뀐다 |

반영 시점은 다른 로더와 같다. YAML을 고쳐 배포하면 바뀌고, 운영에서는 만든 글을 1시간 동안 기억해 두고 쓴다. 로컬 개발 서버에서는 요청마다 다시 만든다. 만들지 못한 것은 `getChatContext()`가 `null`로 돌려주고, 하나라도 `null`이면 챗봇 API는 대비용 문구로 답한다.
