# GLI Lab 홈페이지 관리 안내

홈페이지의 내용을 고치거나 코드를 실행·배포하는 사람을 위한 안내다. 연구실과 홈페이지의 소개는 [README.md](README.md)에 있다.

## 목차

- [1) 사이트 구성](#1-사이트-구성)
- [2) 내용을 고칠 때](#2-내용을-고칠-때)
- [3) 내 컴퓨터에서 실행하기](#3-내-컴퓨터에서-실행하기)
- [4) 환경변수](#4-환경변수)
- [5) 배포](#5-배포)
- [6) 폴더 구조](#6-폴더-구조)
- [7) 더 자세한 문서](#7-더-자세한-문서)

## 1) 사이트 구성

| 메뉴 | 페이지 |
| --- | --- |
| People | Members, Alumni, Directory (All). Professor는 외부 사이트(bkoh509.github.io)로 간다 |
| Research | Vision and Topics, Projects |
| Publications | Papers, Patents |
| Board | News, Seminar, Gallery, Study, Lectures, Resources |
| Contact | Hiring (Q&A), Email & Location |

메뉴에 없는 것:

- **챗봇 "수리"**: 관리자 페이지를 뺀 모든 페이지의 오른쪽 아래에 있다. `src/data/chat.yaml`에 적힌 연구실 정보를 바탕으로 OpenAI 모델이 답한다.
- **조회수**: 멤버 프로필과 갤러리 앨범에 표시된다 (Upstash Redis에 저장).
- **관리자 페이지**: `/admin/chatbot/`(챗봇 대화 기록과 검토), `/admin/views/`(조회수). 아이디와 비밀번호가 있어야 열린다.
- **다른 저장소에서 오는 페이지**: 강의별 자료(`/board/lectures/<강의>/`)와 `/jupyterlite/`는 이 저장소에 없다. `next.config.mjs`의 `rewrites`가 gli-lab.github.io의 페이지를 이 주소 아래에 보여 준다.

기술: Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 3. 내용은 YAML 파일에 두고, Vercel로 배포한다.

## 2) 내용을 고칠 때

데이터베이스나 관리 화면은 없다. 아래 파일을 고쳐 커밋하고 배포하면 사이트에 반영된다 ([5) 배포](#5-배포)).

| 고치려는 것 | 고칠 곳 |
| --- | --- |
| 뉴스 | `src/data/news.yaml` |
| 논문, 특허 | `src/data/paper.yaml`, `src/data/patent.yaml` |
| 연구 과제 | `src/data/project.yaml` |
| 세미나 | `src/data/seminar.yaml`. 발표 자료 PDF는 `public/pdf/seminar/` |
| 스터디, 강의 목록 | `src/data/study.yaml`, `src/data/lecture.yaml` |
| 멤버, 졸업생 | `src/data/profiles/`에서 학기가 앞에 붙은 파일 (예: `[2026-2] profiles.yaml`, `[2026-2] profiles-alumni.yaml`). 가장 최신 학기의 파일만 쓰인다. 사진은 `public/images/profiles/`, CV는 `public/pdf/cv/` |
| 갤러리 | `public/images/gallery/` 아래에 기존 폴더와 같은 모양으로 날짜 이름의 폴더(예: `261024-261029`)를 만들고 사진을 넣는다. YAML은 없다 |
| 연구 비전과 주제 | `src/app/research/topics/page.tsx`. 키워드를 누르면 뜨는 설명은 `src/components/Research/topicKeywords.ts`, 그림은 `public/images/topic/keywords/` |
| Hiring, Email & Location | `src/app/contact/hiring/page.tsx`, `src/app/contact/information/page.tsx` |
| 챗봇이 아는 연구실 정보, 예시 질문 | `src/data/chat.yaml`, `src/data/chat-examples.yaml` |
| GitHub 첫 화면의 소개글 | `README.md` |

알아 둘 것:

- **YAML에는 탭을 쓰지 않는다.** 들여쓰기는 space 2칸이다. 항목의 모양은 각 파일 머리말의 주석과 이미 있는 항목을 따른다.
- **사진을 넣거나 지웠으면 `pnpm prebuild`를 돌리고**, 바뀐 파일을 함께 커밋한다. 이 스크립트는 프로필·갤러리의 JPG/PNG를 WebP로 바꾼 뒤 원본을 지운다. 원본이 필요하면 다른 곳에 보관한다. 자세한 내용은 [scripts/README.md](scripts/README.md)의 7)에 있다.
- **같은 내용이 여러 곳에 적힌 것이 있다.** 연구 주제와 연구 키워드는 Topics 페이지, 메인 페이지의 카드(`src/app/page.tsx`), `chat.yaml`, `README.md`에 각각 적혀 있다. Hiring과 Email & Location 페이지의 내용도 `chat.yaml`에 요약되어 있다. 한 곳을 고치면 나머지도 맞춰야 챗봇과 소개글이 옛 내용을 말하지 않는다. 코드 쪽에서 어디를 맞춰야 하는지는 각 파일의 주석에 적혀 있다.
- **이미 배포된 그림을 바꿀 때는 파일 이름도 바꾼다.** `/images/` 아래의 파일은 방문자의 브라우저가 1년 동안 다시 받지 않는다. 프로필 사진은 예외다 (주소에 내용 해시가 붙어 같은 이름으로 바꿔도 된다).

## 3) 내 컴퓨터에서 실행하기

Node.js 20.9 이상(Next.js 16의 요구 사항)과 pnpm이 필요하다. pnpm의 버전은 `package.json`의 `packageManager`에 적혀 있다. 설치 방법은 [docs/nvm-usage.md](docs/nvm-usage.md)와 [docs/pnpm-usage.md](docs/pnpm-usage.md)에 있다.

```bash
pnpm install
pnpm dev          # http://localhost:3000
```

| 명령 | 하는 일 |
| --- | --- |
| `pnpm dev` | 개발 서버. 코드를 저장하면 화면이 바로 바뀐다 |
| `pnpm prebuild` | `public/`의 파일명 정리, 이미지 변환, 프로필 공유 카드 이미지와 파일 목록 생성 ([scripts/README.md](scripts/README.md)) |
| `pnpm build` | `prebuild`를 먼저 돌린 뒤 `next build` |
| `pnpm start` | 빌드한 결과를 실행 |
| `npx tsc --noEmit -p .` | 타입 검사 |

- 린트와 테스트는 설정되어 있지 않다. 고친 뒤에는 타입 검사와 `pnpm build`가 통과하는지, 그리고 화면을 직접 확인한다.
- `pnpm dev`는 `prebuild`를 돌리지 않는다. 사진을 넣거나 지웠으면 직접 돌린다.
- Next.js 16은 이전 버전과 다른 점이 많다 (예: `middleware.ts`가 `proxy.ts`로 바뀌었다). 코드를 고치기 전에 `node_modules/next/dist/docs/`의 해당 안내를 읽는다. AI 코딩 도구에도 같은 안내를 [AGENTS.md](AGENTS.md)로 준다.

## 4) 환경변수

비밀 값은 저장소에 넣지 않는다. 내 컴퓨터에서는 `.env.local`(git이 무시한다)에, 배포 환경에서는 Vercel의 Environment Variables에 같은 이름으로 넣는다. 저장소에 들어 있는 `.env`에는 브라우저에 공개되어도 되는 값(`NEXT_PUBLIC_…`)만 둔다.

`.env.local`이 없어도 일반 페이지는 열리고, 아래 기능만 꺼진다.

| 이름 | 쓰는 곳 | 없을 때 |
| --- | --- | --- |
| `OPENAI_API_KEY` | 챗봇 | 챗봇 API가 503으로 답한다 |
| `OPENAI_MODEL`, `OPENAI_BASE_URL`, `OPENAI_REASONING_EFFORT` | 챗봇의 모델, 서버 주소, 추론 강도 (선택) | 코드의 기본값을 쓴다 |
| `OPENAI_REVIEW_MODEL`, `OPENAI_REVIEW_REASONING_EFFORT` | 관리자 페이지의 대화 검토 (선택) | 코드의 기본값을 쓴다 |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | 조회수, 챗봇의 질문 건수 한도와 대화 기록 | 조회수가 꺼지고, 챗봇은 한도와 기록 없이 동작한다 |
| `ADMIN_USERNAME`, `ADMIN_PASSWORD` | 관리자 페이지 로그인 (비밀번호는 12자 이상) | 관리자 페이지가 404로 답한다 |
| `NEXT_PUBLIC_KAKAO_MAP_KEY` | Email & Location 페이지의 지도 | `.env`에 들어 있다 |

`OPENAI_API_KEY`처럼 서버에서만 써야 하는 값의 이름에는 `NEXT_PUBLIC_`을 붙이지 않는다. 붙이면 브라우저로 내려간다.

## 5) 배포

`main` 브랜치에 푸시하면 Vercel이 빌드해서 [gli.konkuk.ac.kr](https://gli.konkuk.ac.kr/)에 배포한다.

- YAML과 사진은 배포할 때에만 사이트에 반영된다. 서버에 있는 파일만 고쳐서는 바뀌지 않는다 ([src/data/README.md](src/data/README.md)의 1)).
- 푸시하기 전에 `pnpm build`가 통과하는지 확인한다. 빌드가 실패하면 배포되지 않고 이전 버전이 그대로 남는다.

## 6) 폴더 구조

```
src/app/          페이지 (App Router). 폴더 경로가 곧 주소다
src/components/   화면을 이루는 컴포넌트 (Chat, Profile, Publication, Research, Gallery, Board …)
src/data/         내용을 적은 YAML과 그것을 읽는 loaders/
src/lib/          공용 함수. 챗봇의 서버 코드(chat/), 관리자 인증, 조회수
src/proxy.ts      /admin/ 주소의 로그인 확인 (Next.js 16에서 middleware의 새 이름)
scripts/          prebuild 스크립트
public/           그대로 나가는 파일 (images/, pdf/, fonts/)
docs/             개발 환경 안내
```

## 7) 더 자세한 문서

| 문서 | 내용 |
| --- | --- |
| [src/data/README.md](src/data/README.md) | YAML과 로더, 페이지별 캐시 동작, 챗봇에 알려 주는 정보와 예시 질문 |
| [src/app/README.md](src/app/README.md) | 프로필, 갤러리 앨범, 논문·특허의 개별 주소와 공유 카드(Open Graph) |
| [scripts/README.md](scripts/README.md) | prebuild 스크립트 네 개가 하는 일, 사진을 넣거나 지운 뒤 할 일 |
| [src/components/Chat/README.md](src/components/Chat/README.md) | 챗봇의 질문 한도와 요금 상한, 대화 기록, 후속 질문, 대화 검토 |
| [src/components/Profile/README.md](src/components/Profile/README.md), [Publication](src/components/Publication/README.md), [Research](src/components/Research/README.md) | 이름이나 제목에 마우스를 올리면 뜨는 카드, 논문·특허·과제 목록 |
| [src/data/generated/README.md](src/data/generated/README.md) | `public/`의 파일 목록을 미리 적어 두는 JSON |
| [docs/nvm-usage.md](docs/nvm-usage.md), [docs/pnpm-usage.md](docs/pnpm-usage.md) | Node.js와 pnpm 설치 |
| [docs/pm2-usage.md](docs/pm2-usage.md) | 서버에서 PM2로 실행하기, 서버의 개발 서버를 내 PC에서 열기 |
| [docs/update.md](docs/update.md) | Node.js와 패키지 업데이트 |
