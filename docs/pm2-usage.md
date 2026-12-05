# PM2 사용법 가이드

PM2는 Node.js 애플리케이션을 위한 프로덕션 프로세스 매니저로, 애플리케이션을 백그라운드(데몬)로 실행하고, 자동 재시작/로그 관리/클러스터 실행 등을 지원함

> **PM2를 글로벌로만 쓸 거라면, npm으로 설치해도 충분함**  
> PM2는 프로젝트 의존성이라기보다 “서버 전역 관리 도구”에 가깝기 때문에, PM2를 설치할 때 pnpm을 굳이 쓸 필요가 없음

## 목차

- [1) 설치 (글로벌)](#1-설치-글로벌)
- [2) 기본 사용법](#2-기본-사용법)
- [3) 프로세스 관리](#3-프로세스-관리)
- [4) 전체 사용법](#4-전체-사용법)
- [5) 개발 서버를 내 PC에서 localhost로 열기 (포트 포워딩)](#5-개발-서버를-내-pc에서-localhost로-열기-포트-포워딩)

## 1) 설치 (글로벌)

### npm (권장)

```bash
npm install -g pm2
```

버전 확인은 설치하지 않는다. `pm2`도 현재 Node의 전역 경로에 있으므로 `package.json`에는 남지 않는다.

```bash
npm ls -g --depth=0 pm2
pm2 -v
npm view pm2 version
```

최신으로 올리는 명령은 설치와 같다. 프로세스가 이미 떠 있으면 `pm2 update`로 실행 중인 데몬까지 새 버전에 맞춘다. NVM을 쓰면 지금 활성화된 Node 버전에만 반영된다.

```bash
npm install -g pm2@latest
pm2 update
```

## 2) 기본 사용법

### package.json 스크립트 실행
```bash
# 개발 서버 시작
pm2 start "pnpm dev -p 3000" --name "glilab"

# 프로덕션 서버 시작
pm2 start "pnpm start" --name "glilab"
pm2 start "pnpm start -p 3001" --name "glilab-prod"
```

### 더 안정적인 실행 방식 (pnpm 바이너리를 직접 실행)
```bash
# 개발 서버 시작
pm2 start pnpm --name "glilab" -- dev -p 3000

# 프로덕션 서버 시작
pm2 start pnpm --name "glilab" -- start
pm2 start pnpm --name "glilab-prod" -- start -p 3001
```

## 3) 프로세스 관리
```bash
pm2 list              # 현재 PM2로 실행 중인 모든 프로세스 목록 확인
pm2 ls

pm2 logs              # 모든 애플리케이션의 실시간 로그 출력
pm2 logs glilab       # 특정 애플리케이션(glilab)의 로그만 출력

pm2 monit             # CPU/메모리 등 실시간 모니터링 대시보드 실행

pm2 restart glilab    # glilab 프로세스 재시작 (코드 변경 후 사용)
pm2 restart all

pm2 stop glilab       # glilab 프로세스 중지 (삭제는 아님, 목록에는 남음)
pm2 stop all

pm2 delete glilab     # glilab 프로세스를 PM2 목록에서 완전히 제거
pm2 delete all
```

## 4) 전체 사용법

### 신규 서버 세팅 or 배포 업데이트
```bash
git pull
pnpm install
pnpm build
pm2 restart glilab
```

### 자동실행 등록
처음 한 번만 설정하면 됨
```bash
pm2 start pnpm --name glilab -- start
pm2 save
pm2 startup
# 이후, 안내되는 sudo ... 명령을 실행해야 함
```

## 5) 개발 서버를 내 PC에서 localhost로 열기 (포트 포워딩)

개발 서버를 `http://<서버 주소>:3000`처럼 IP 주소로 열면, 브라우저가 그 페이지를 안전하지 않은 주소로 보고 일부 기능을 꺼 둔다. 예를 들어 클립보드 API가 없어서 관리자 화면 검토 창의 "복사" 버튼이 "복사 불가"가 된다. 이런 기능은 https와 `localhost`에서만 동작한다.

포트 포워딩은 서버의 3000번 포트를 내 PC의 3000번 포트로 끌어오는 것이다. 그러면 내 PC의 브라우저에서 `http://localhost:3000`으로 서버의 개발 서버가 열리고, 위의 기능도 동작한다. 서버 쪽은 바꿀 것이 없다. PM2로 띄운 개발 서버를 그대로 두면 되고, 인증서도 재시작도 필요 없다.

개발 서버를 다른 포트로 띄웠으면 아래의 3000을 그 번호로 바꾼다.

### VS Code로 서버에 접속해 있을 때 (Remote - SSH)

1. 아래쪽 패널에서 `포트(Ports)` 탭을 연다.
2. `포트 전달(Forward a Port)`을 누르고 `3000`을 입력한다. 목록에 3000이 이미 있으면 이 단계는 건너뛴다.
3. 목록의 `전달된 주소(Forwarded Address)`에 적힌 주소(보통 `localhost:3000`)를 브라우저에서 연다.

탭이 보이지 않으면 명령 팔레트(`Ctrl+Shift+P`)에서 `Forward a Port`를 찾아 실행한다.

### 터미널에서 ssh로

```bash
# 내 PC의 터미널에서 실행 (Windows는 PowerShell). 이 창을 열어 둔 동안만 연결된다
ssh -N -L 3000:localhost:3000 <계정>@<서버 주소>
```

그다음 브라우저에서 `http://localhost:3000`을 연다.

- `-L 3000:localhost:3000`: 내 PC의 3000번(앞)을 서버의 `localhost:3000`(뒤)으로 잇는다.
- `-N`: 서버에서 셸을 열지 않고 포트만 잇는다. 끝낼 때는 `Ctrl+C`.

`-L` 뒤의 세 칸은 `내 PC의 포트:목적지:목적지의 포트`다.

| 칸 | 예의 값 | 뜻 |
|---|---|---|
| 앞의 번호 | `3000` | 내 PC에서 열리는 포트. 브라우저 주소 `http://localhost:<이 번호>`에 쓰는 번호다. 내 PC에서 비어 있는 번호면 아무것이나 된다 |
| 가운데 | `localhost` | 서버가 연결을 넘겨줄 곳. 내 PC가 아니라 서버의 입장에서 본 이름이라, `localhost`는 서버 자신이다 |
| 뒤의 번호 | `3000` | 서버에서 개발 서버가 듣고 있는 포트. `pnpm dev -p 3000`의 그 번호와 같아야 한다 |

예를 들어 `-L 3100:localhost:3000`은 내 PC의 `http://localhost:3100`을 서버의 3000번으로 잇고, `-L 3001:localhost:3001`은 3001번으로 띄운 서버(`glilab-prod`)를 내 PC의 `http://localhost:3001`로 잇는다.

위 명령은 터미널을 붙잡고 떠 있다. 백그라운드로 돌리려면 `-f`를 붙인다 (macOS, Linux).

```bash
# 로그인이 끝나면 백그라운드로 내려가고 터미널이 바로 돌아온다. 창을 닫아도 포워딩은 유지된다
ssh -f -N -o ExitOnForwardFailure=yes -L 3000:localhost:3000 <계정>@<서버 주소>

# 끌 때
pkill -f "3000:localhost:3000"
```

- `-f`: 로그인(비밀번호나 키 인증)이 끝나면 ssh가 백그라운드로 내려간다.
- `-o ExitOnForwardFailure=yes`: 내 PC의 3000번이 이미 쓰이고 있으면 오류를 내고 끝난다. 이 옵션이 없으면 포워딩에 실패한 채로 백그라운드에 남아 있어 알아채기 어렵다.
- Windows의 기본 ssh에서는 `-f`가 동작하지 않을 수 있다. 그때는 위의 명령을 창을 열어 둔 채로 쓴다.

### 알아 둘 것

- 주소는 `https`가 아니라 `http://localhost:3000`이다.
- 내 PC에서 3000번을 이미 쓰고 있으면 앞의 번호만 바꾼다. `ssh -N -L 3100:localhost:3000 <계정>@<서버 주소>`로 잇고 `http://localhost:3100`을 연다. VS Code는 다른 번호를 알아서 고르므로 `전달된 주소`에 적힌 것을 쓴다.
- 포워딩한 그 PC에서만 열린다. 휴대폰이나 다른 PC에서는 전처럼 `http://<서버 주소>:3000`으로 열어야 하고, 그때는 위의 기능이 동작하지 않는다.
- VS Code나 ssh 연결이 끊기면 포워딩도 끊긴다. 다시 연결하면 된다.