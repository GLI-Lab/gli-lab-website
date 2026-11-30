"use client"

import { useEffect, useId, useLayoutEffect, useRef, type CSSProperties, type RefObject } from 'react';

import sprite from './mascotSprite.json';

/**
 * 챗봇 캐릭터. 화면 오른쪽 아래를 걸어 다니고, 누르면 대화창이 열린다.
 *
 * 그림은 세트마다 한 장이다 (동작 하나가 한 줄, 프레임이 왼쪽부터 차례로). 세트마다 받는 때가 다르다.
 *   original  책 없이 바닥에 있는 그림. 대화창이 닫혀 있을 때 쓴다.         처음에 받는다 (받아야 캐릭터가 나타난다)
 *   look      마우스를 바라보는 그림 16방향 (책 없는 것, 책 든 것).         마우스를 처음 움직일 때 받는다
 *   book      책을 들고 바닥에 있는 그림. 대화창이 열려 있을 때 쓴다.       대화창을 열려고 할 때 받는다 (마우스를 올림·포커스·열기)
 *   flight    책을 물고 나는 그림. 대화창을 열고 닫는 순간에 쓴다.          book과 함께 받는다
 *   air       책 없이 공중에 있는 그림 (왼쪽·오른쪽을 보는 제자리 비행, 좌우 비행). 넓은 화면에서는 페이지가 한가해지면 미리 받는다
 *             (가끔 혼자 날아서 옮겨 가는 데 쓴다). 좁은 화면에서는 끌기 시작할 때 받는다
 * 책은 대화창을 열고 닫을 때만 생기고 없어진다. 열려 있는 동안에는 어떤 대화 상태에서도 책을 들고 있다.
 * 프레임 원본(public/chat-mascot-frames)을 바꿨으면 `node scripts/build-chat-mascot.js`로 그림과 mascotSprite.json을 다시 만든다.
 * 어느 상황에 어느 프레임을 쓰는지는 public/chat-mascot-frames/README.md에도 표로 적어 두었다. 여기를 고치면 그 표도 고친다.
 *
 * 대화창이 닫혀 있을 때, 바닥에서 (original 세트)
 *   서 있다가(idle) 가끔 눈을 깜빡이고, 가끔 걷거나(running-left/right. 좁은 화면에서는 덜 걷는다) 두리번거리거나(waiting)
 *   넓은 화면에서는 가끔 걷는 대신 낮게 날아서 옮겨 간다 (air 세트의 left/right. 평균 1분 반에 한 번쯤).
 *   손을 흔들거나(waving) 뛴다(jumping). 처음 나타날 때와 캐릭터에 마우스를 올렸을 때도 손을 흔든다.
 *   마우스를 올리면 멈추는 것은 움직이는 것을 누르기 어렵지 않게 하기 위해서다.
 *   서 있는 동안 마우스가 움직이면 그쪽을 10초쯤 바라본다 (look 세트). 계속 쳐다보지는 않는다: 10초가 지나면 다시 앞을 보고,
 *   그 뒤 5~9초는 마우스가 움직여도 다시 보지 않는다.
 *
 * 말풍선 (대화창이 닫혀 있을 때)
 *   머리 위에 인사말이 뜬다. 동작과는 따로 간다: 말풍선이 떠도 하던 것(걷기, 서서 마우스 바라보기, 공중에서 날갯짓)을 그대로 한다.
 *   - 처음 나타날 때, 그 뒤로는 말풍선이 사라지고 45~90초가 지났을 때: 5초쯤 떠 있다가 사라진다.
 *   - 캐릭터에 마우스를 올렸을 때 (바닥에서든 공중에서든): 올라와 있는 동안 떠 있고, 마우스가 떠나면 2초쯤 뒤에 사라진다.
 *     말풍선이 사라지고 5초 안에 다시 올리면 말풍선은 띄우지 않는다 (손은 그때도 흔든다).
 *   말풍선은 누를 수 있다 (누르면 대화창이 열린다). 하지만 그 위에 마우스를 올린 것은 캐릭터에 올린 것이 아니다:
 *   손을 흔들지도 멈추지도 않고, 누를 수 있게 말풍선만 사라지지 않고 떠 있는다.
 *   캐릭터에서 마우스가 벗어나면 (말풍선이 떠 있어도, 말풍선 위로 갔어도) 곧바로 마우스를 바라본다.
 *   화면 맨 위에 떠 있어 위에 자리가 없으면 캐릭터 아래에 뜬다.
 *
 * 끌기 (마우스나 손가락으로. 대화창이 닫혀 있을 때, air 세트)
 *   누른 채 조금 움직이면 날갯짓하며 화면 어디로든 끌려온다. 끄는 쪽을 본다 (왼쪽으로 끌면 hover-left, 오른쪽이면 hover-right).
 *   움직이지 않고 떼면 누른 것이다 (대화창이 열린다).
 *   공중에 놓으면 그 자리에 떠 있는다. 마우스가 있는 쪽을 본다 (캐릭터의 왼쪽에 있으면 hover-left, 오른쪽이면 hover-right).
 *   가끔 그 둘레의 가까운 곳으로 날아가(left/right) 다시 떠 있는다.
 *   바닥 가까이에 놓으면 내려앉아(original/jumping의 프레임) 다시 걸어 다닌다.
 *   손가락으로도 끌 수 있다. 그래서 캐릭터 위에서 시작한 터치로는 페이지가 스크롤되지 않는다 (캐릭터를 받는 겹의 touch-none).
 *   키보드로도 옮길 수 있다: 캐릭터에 포커스를 두고 방향키를 누르고 있으면 그쪽으로 간다. 바닥에서 좌우는 걷고, 위로 올리면 날갯짓하며 뜬다.
 *   키를 떼면 끌다 놓았을 때와 같다 (공중이면 그 자리에 머물고, 바닥 가까이면 내려앉는다).
 *
 * 대화창이 열려 있을 때 (자리로 돌아와 대화 상태를 보여 준다, book 세트)
 *   listening  질문을 기다림          → idle (가끔 눈을 깜빡이거나 두리번거림(waiting2). 마우스가 움직이면 그쪽을 10초쯤 바라봄)
 *   thinking   답변의 첫 글자를 기다림  → running (생각하는 표정. 자리는 옮기지 않는다)
 *   searching  연구실 자료를 찾는 중    → search 한 번(1.25초), 더 길어지면 running
 *   answering  답변이 오는 중         → review
 *   done       답변이 끝남            → jumping 한 번
 *   failed     답변 요청이 실패함      → failed 한 번
 *   상태가 바뀌면 하던 동작을 끝까지 기다리지 않고 바로 넘어간다.
 *
 * 대화창을 열고 닫는 순간 (flight 세트)
 *   열 때  어디에 있든 책을 물고 자리로 날아와(right) 내려앉은 뒤, 책을 들고 말을 건넨다(book/waiting 한 번).
 *          바닥에서 자리 가까이에 있으면 책을 들고 걸어온다 (book/running-right).
 *   닫을 때 책을 물고, 대화창을 열기 전에 있던 바닥 자리로 날아 돌아가 내려앉는다. 책은 거기서 없어지고, 다시 돌아다닌다.
 *          자리에서 열었으면 날지 않고 그 자리에서 책만 내려놓는다.
 *          공중에 놓여 있었으면 그 자리로 날아 돌아가 책 없이 떠 있는다.
 *   나는 중에는 마우스를 올려도 멈추지 않는다.
 *
 * 그림을 다 받기 전이나 받지 못했을 때
 *   book    책 없이 서 있는다 (original/idle). 받으면 그때의 대화 상태를 보여 준다.
 *   flight  잠깐 서서 기다려 보고, 그래도 오지 않으면 걸어온다 (공중에 있었으면 책 없이 날아온다).
 *   air     끌려가는 동안 original/jumping의 공중에 뜬 프레임으로 멈춰 있고, 놓으면 어디서든 바닥으로 떨어진다.
 *   look    바라보지 않는다.
 *
 * 움직임은 React 상태를 거치지 않는다. requestAnimationFrame 루프가 요소의 style을 직접 고친다
 * (프레임마다 다시 그리면 대화창까지 함께 다시 그려지기 때문이다).
 *
 * "동작 줄이기"를 켠 사용자(prefers-reduced-motion)에게는 돌아다니지 않고 제자리에 멈춘 그림만 보여 준다.
 */

export type MascotMood = 'listening' | 'thinking' | 'searching' | 'answering' | 'done' | 'failed';

type Sheets = typeof sprite.sheets;
type SheetName = keyof Sheets;
type MotionOf<S extends SheetName> = keyof Sheets[S]['animations'];
/** 필요할 때 받는 세트 (original은 캐릭터를 그리기 전에 받는다) */
type ExtraSheet = Exclude<SheetName, 'original'>;
/** 프레임과 함께 motion.json을 받지 않아, 재생 시간을 여기서 정해야 하는 동작 */
type UntimedMotion<S extends SheetName> = {
  [M in MotionOf<S>]: Sheets[S]['animations'][M] extends { frameDurationsMs: unknown } ? never : M;
}[MotionOf<S>];

const SHEET_NAMES = Object.keys(sprite.sheets) as SheetName[];

/** 보여 줄 동작 하나: 어느 세트의 몇 번째 줄인지, 프레임이 몇 장인지, 프레임 한 장을 얼마 동안 보여 주는지(ms. 프레임마다 다르면 배열) */
interface Clip {
  sheet: SheetName;
  row: number;
  frames: number;
  frameMs: number | readonly number[];
}

/** 그림 주소. 내용 해시를 붙여, 그림을 바꾸면 1년 캐시를 피해 바로 새 그림이 보이게 한다. */
const sheetUrl = (sheet: SheetName) => `${sprite.sheets[sheet].src}?v=${sprite.sheets[sheet].version}`;
/** 캐릭터를 그리려면 먼저 받아야 하는 그림 (original 세트) */
export const MASCOT_IMAGE_URL = sheetUrl('original');

/**
 * 프레임 한 장을 보여 주는 시간(ms). 걷기·뛰기는 빠르게, 표정 연기는 천천히 넘긴다.
 * 프레임과 함께 motion.json을 받은 동작(book의 jumping·search 등, flight, air)은 여기 없고, 거기 적힌 프레임별 시간을 쓴다.
 * 동작에 motion.json이 생기거나 없어지면 여기서 타입 오류가 난다.
 */
const FRAME_MS: { original: Record<UntimedMotion<'original'>, number>; book: Record<UntimedMotion<'book'>, number> } = {
  original: { idle: 90, 'running-left': 95, 'running-right': 95, jumping: 110, waving: 160, waiting: 320 },
  book: { idle: 90, waiting: 180, failed: 220, running: 260, review: 320 },
};

/** 걷는 속도(px/초) */
const WALK_SPEED = 55;
/** 대화창이 열렸을 때 걸어서 자리로 돌아오는 속도(px/초) */
const RETURN_SPEED = 240;
/**
 * 쉬고 난 뒤 "무엇인가 한다"(절반)로 정해졌을 때, 그중 걷는 비율. 넓은 화면에서는 평균 12초에 한 번쯤 걷게 된다.
 * 좁은 화면에서는 걸어 다니는 것이 더 어수선하게 느껴져서 덜 걷는다: 평균 20초에 한 번쯤. 줄인 만큼은 눈만 깜빡인다.
 */
const WALK_SHARE = 0.6;
const WALK_SHARE_NARROW = 0.36;
/**
 * 그 걷는 몫 가운데, 걷는 대신 낮게 날아서 옮겨 가는 비율. 넓은 화면에서만 한다 (평균 1분 반에 한 번쯤. 걷기는 14초에 한 번쯤이 된다).
 * 좁은 화면에서는 날지 않는다: 움직임이 커서 어수선하고, 나는 그림(air)을 미리 받지도 않는다.
 */
const FLY_SHARE = 0.1;
/** 이보다 좁으면 좁은 화면이다. 캐릭터 크기를 바꾸는 기준(Tailwind의 sm)과 같다. */
const NARROW_BELOW_PX = 640;
/** 자리에서 왼쪽으로 걸어 나가는 최대 거리: 화면 폭의 이 비율과 ROAM_MAX_PX 중 작은 쪽 */
const ROAM_VIEWPORT_RATIO = 0.3;
const ROAM_MAX_PX = 360;

/** 나는 속도(px/초) */
const FLY_SPEED = 220;
/** 한 번 날면 적어도 이만큼(ms)은 난다. 가까운 거리는 그만큼 천천히 날아서, 날갯짓 한 번(0.6초)은 보이게 한다. */
const FLY_MIN_MS = 600;
/** 아무리 멀어도 이 시간(ms) 안에는 닿는다. 끌어다 놓아 멀리 있을 때는 그만큼 빨리 난다. */
const RETURN_MAX_MS = 1600;
/** 대화창이 열렸을 때 바닥에서 자리까지 이만큼(px)보다 가까우면 날지 않고 걸어온다. */
const FLY_HOME_MIN_PX = 48;
/** 바닥에서 바닥으로 날 때 가운데에서 떠오르는 높이: 캐릭터 키의 이 비율 */
const FLY_LIFT_RATIO = 0.18;
/** 대화창이 열렸는데 날아올 그림을 아직 받는 중이면 이만큼(ms) 기다려 보고, 그래도 오지 않으면 책 없이 돌아온다. */
const FLIGHT_WAIT_MS = 700;

/** 누른 채 이만큼(px) 움직이면 끌기로 본다. 그보다 적으면 누른 것이다. 손가락은 누르는 동안에도 흔들리므로 더 넉넉히 잡는다. */
const DRAG_START_PX = 6;
const DRAG_START_TOUCH_PX = 10;
/** 손가락으로 끌다 놓은 뒤 이만큼(ms) 안에 오는 click은 놓으면서 생긴 것으로 보고 삼킨다 (브라우저에 따라 조금 늦게 온다). */
const TOUCH_CLICK_MS = 400;
/** 끌 때 화면 가장자리에서 띄우는 여백(px) */
const DRAG_EDGE_PX = 8;
/** 방향키로 옮기는 빠르기(px/초) */
const KEY_SPEED = 320;
/** 방향키를 모두 떼고 이만큼(ms) 지나면 놓은 것으로 본다. 키를 톡톡 끊어 눌러도 그 사이에 떨어지지 않게 조금 기다린다. */
const KEY_RELEASE_MS = 300;
/** 방향키마다 가는 쪽: [x, lift]. x는 왼쪽이 +, lift는 위가 +다. */
const KEY_MOVES: Record<string, readonly [number, number]> = {
  ArrowLeft: [1, 0],
  ArrowRight: [-1, 0],
  ArrowUp: [0, 1],
  ArrowDown: [0, -1],
};
/** 끌려가는 동안 보는 쪽을 바꾸려면 마우스가 반대쪽으로 이만큼(px)은 되돌아가야 한다 (손이 떨리는 것으로는 돌아보지 않는다). */
const DRAG_TURN_PX = 16;
/** 공중에 떠 있는 동안 마우스가 캐릭터 가운데에서 좌우로 이만큼(px)은 벗어나 있어야 그쪽을 본다 (가운데 근처에서 휙휙 돌아보지 않는다). */
const AIR_TURN_PX = 24;
/** 놓았을 때 바닥에서 이만큼(캐릭터 키의 비율)은 떠 있어야 공중에 머문다. 그보다 낮으면 내려앉는다. */
const AIR_MIN_LIFT_RATIO = 0.8;
/** 좁은 화면에서의 같은 기준. 화면이 낮아 공중에 머물 자리가 적으므로, 넓은 화면보다는 낮게 잡는다. */
const AIR_MIN_LIFT_RATIO_NARROW = 0.65;
/** 공중에 놓인 자리에서 좌우·위아래로 이만큼(px)까지 옮겨 다닌다. 한 번 옮길 때는 적어도 AIR_HOP_MIN_PX는 간다. */
const AIR_ROAM_PX = 125;
const AIR_ROAM_LIFT_PX = 24;
const AIR_HOP_MIN_PX = 56;
/** 한자리에 떠 있는 시간(ms, 이 사이에서 무작위). 지나면 다른 곳으로 옮겨 간다 (마우스가 올라와 있으면 가지 않고 다시 센다). */
const AIR_STAY_MIN_MS = 2500;
const AIR_STAY_MAX_MS = 6000;
/** 공중에서 옮겨 다니는 속도(px/초). 자리로 돌아올 때(FLY_SPEED)보다 느긋하게 난다. */
const AIR_SPEED = 135;
/** 공중 그림(air)을 받지 못했을 때 끌려가는 동안 보여 주는 original/jumping의 프레임 (공중에 뜸) */
const HELD_FRAME = 2;
/** 떨어지는 동안과 내려앉는 순간에 보여 주는 original/jumping의 프레임 (발을 내림 / 웅크림) */
const FALL_FRAME = 3;
const LAND_FRAME = 1;
/** 내려앉아 웅크리고 있는 시간(ms) */
const LAND_MS = 130;
/** 떨어지는 가속도(px/초²)와 가장 빠른 속도(px/초) */
const FALL_GRAVITY = 2600;
const FALL_MAX_SPEED = 1800;
/** 한 번 바라보는 시간(ms). 그동안 마우스가 옮겨 가면 따라 보고, 멈춰도 끝까지 본다. 계속 움직여도 이만큼 보고 나면 다시 앞을 본다. */
const GAZE_MS = 10000;
/** 마우스가 이만큼(ms) 안에 움직였어야 바라보기 시작한다 (가만히 있는 마우스는 보지 않는다). 눈을 깜빡이던 중이면 끝나고 본다. */
const GAZE_TRIGGER_MS = 600;
/** 한 번 바라본 뒤에는 이만큼(ms, 이 사이에서 무작위)은 마우스가 움직여도 다시 바라보지 않는다. */
const GAZE_REST_MIN_MS = 5000;
const GAZE_REST_MAX_MS = 9000;
/** 마우스가 머리에서 이만큼(px)보다 가까우면 바라보지 않는다 (방향이 조금만 움직여도 휙휙 바뀐다). */
const GAZE_MIN_PX = 48;
/** 머리의 높이: 캐릭터 위쪽에서 키의 이 비율만큼 내려온 곳. 여기서 마우스까지의 방향으로 바라볼 그림을 고른다. */
const GAZE_HEAD_Y = 0.3;
/** 질문을 기다리며 눈을 깜빡이는 대신 두리번거릴 확률 */
const LOOK_AROUND_CHANCE = 0.25;

/** 처음 나타나서 이만큼(ms) 뒤에 손을 흔들고 말풍선을 띄운다. */
const HELLO_DELAY_MS = 600;
/** 말풍선을 띄워 두는 시간(ms). 마우스가 캐릭터나 말풍선 위에 있는 동안에는 세지 않는다. */
const BUBBLE_MS = 5000;
/** 마우스가 캐릭터에서 떠난 뒤에는 말풍선을 이만큼(ms)만 더 띄워 둔다. */
const BUBBLE_LEAVE_MS = 2000;
/** 말풍선이 사라진 뒤 이만큼(ms) 안에는 캐릭터에 마우스를 다시 올려도 말풍선을 띄우지 않는다 (손은 흔든다). */
const BUBBLE_HOVER_REST_MS = 5000;
/** 말풍선의 글 상자와 캐릭터 사이의 틈(px). 꼬리가 여기에 놓인다. 아래 JSX의 bottom-1.5 / top-1.5와 같은 값이다. */
const BUBBLE_GAP_PX = 6;
/** 말풍선이 사라진 뒤 이만큼(ms, 이 사이에서 무작위)이 지나면 다시 띄운다. 나는 중이면 내려앉거나 멈춘 뒤에 띄운다. */
const BUBBLE_REST_MIN_MS = 45000;
const BUBBLE_REST_MAX_MS = 90000;

interface Animation {
  row: number;
  frames: number;
  frameDurationsMs?: readonly number[];
}

function clipOf(sheet: SheetName, motion: string): Clip {
  const { row, frames, frameDurationsMs } = (sprite.sheets[sheet].animations as Record<string, Animation>)[motion];
  const fixed = (FRAME_MS as Partial<Record<SheetName, Record<string, number>>>)[sheet]?.[motion];
  // 둘 다 없는 것은 멈춘 그림으로만 쓰는 세트(look)다.
  return { sheet, row, frames, frameMs: frameDurationsMs ?? fixed ?? Infinity };
}

const original = (motion: MotionOf<'original'>) => clipOf('original', motion);
const book = (motion: MotionOf<'book'>) => clipOf('book', motion);
/** 책을 물고 나는 동작. direction은 나아가는 방향이다. 날갯짓 한 번이 0.6초다. */
const flight = (direction: MotionOf<'flight'>) => clipOf('flight', direction);
/** 책 없이 공중에 있는 동작: 좌우 비행(left, right)과 제자리 비행(hover-left, hover-right) */
const air = (motion: MotionOf<'air'>) => clipOf('air', motion);
/**
 * 제자리 비행. 보는 쪽마다 하나씩이다. 둘은 프레임 수와 재생 시간이 같아서, 날갯짓 도중에 바꿔 보여 줘도 날갯짓이 이어진다.
 * 지금 제자리 비행 중인지를 `clip === HOVER.left`처럼 견주므로, 제자리 비행은 늘 여기 것을 쓴다.
 */
const HOVER = { left: air('hover-left'), right: air('hover-right') };
type Side = keyof typeof HOVER;
/** 바라보는 그림. 프레임 번호가 방향이다: 0이 위, 시계 방향으로 한 칸에 22.5°. */
const LOOK = { original: clipOf('look', 'original'), book: clipOf('look', 'book') } satisfies Record<MotionOf<'look'>, Clip>;

/** 프레임 한 칸을 가리키는 background-position 값. 프레임이 한 줄보다 많은 동작은 다음 줄로 이어진다. */
function framePosition(clip: Clip, frame: number): string {
  const { columns, rows } = sprite.sheets[clip.sheet];
  const column = frame % columns;
  const row = clip.row + Math.floor(frame / columns);
  const x = columns > 1 ? (column / (columns - 1)) * 100 : 0;
  const y = rows > 1 ? (row / (rows - 1)) * 100 : 0;
  return `${x}% ${y}%`;
}

/**
 * 세트 한 장을 그리는 겹의 style. 그림 전체를 "칸 수 × 100%"로 깔면 겹 하나가 프레임 한 칸과 같은 크기가 된다
 * (요소 크기가 바뀌어도 맞는다). 처음에는 original만 보인다. 그 뒤로는 아래의 엔진이 위치·보이기·그림을 직접 고친다.
 *
 * 버튼은 original의 칸(192x208)과 같은 비율이다. 칸이 그보다 큰 세트는 겹도 그만큼 크게 잡아 버튼 밖으로 넘치게 둔다.
 * 그래야 어느 세트에서나 캐릭터 크기가 같다 (버튼 안에 욱여넣으면 작아진다).
 *   - 바닥 그림(align: bottom)은 아래를 맞춘다: 뛰는 그림(book/jumping)처럼 키가 큰 칸은 위로 넘친다.
 *   - 공중 그림(align: center)은 가운데를 맞춘다: 날개를 편 그림은 양옆으로 넘친다.
 */
function layerStyle(sheet: SheetName): CSSProperties {
  const { columns, rows, frameWidth, frameHeight, align } = sprite.sheets[sheet];
  const widthRatio = frameWidth / sprite.sheets.original.frameWidth;
  const heightRatio = frameHeight / sprite.sheets.original.frameHeight;
  const style: CSSProperties = {
    left: `${(1 - widthRatio) * 50}%`,
    width: `${widthRatio * 100}%`,
    top: `${(1 - heightRatio) * (align === 'center' ? 50 : 100)}%`,
    height: `${heightRatio * 100}%`,
    backgroundSize: `${columns * 100}% ${rows * 100}%`,
  };
  if (sheet === 'original') {
    style.backgroundImage = `url(${MASCOT_IMAGE_URL})`;
    style.backgroundPosition = framePosition(original('idle'), 0);
  } else {
    style.visibility = 'hidden'; // 그림은 다 받은 뒤에 엔진이 넣는다.
  }
  return style;
}

interface Props {
  open: boolean;
  mood: MascotMood;
  onToggle: () => void;
  /** 대화창을 닫을 때 포커스를 이 버튼으로 돌려주기 위해 바깥에서 받는다. */
  buttonRef: RefObject<HTMLButtonElement | null>;
  /** 가끔 머리 위에 띄우는 말풍선의 글 (줄바꿈은 그대로 보인다) */
  greeting: string;
  /** 구석 자리를 ScrollToTop 버튼이 차지했는지. 자리(오른쪽 여백)는 바깥의 --chat-seat이 정하고, 여기서는 바뀐 때를 알려고 받는다. */
  cornerTaken: boolean;
}

export default function ChatMascot({ open, mood, onToggle, buttonRef, greeting, cornerTaken }: Props) {
  const layersRef = useRef<Partial<Record<SheetName, HTMLSpanElement>>>({});
  const bubbleRef = useRef<HTMLSpanElement>(null);
  const bubbleTextRef = useRef<HTMLSpanElement>(null);
  const engineRef = useRef<ReturnType<typeof createEngine> | null>(null);
  const hintId = useId();

  useEffect(() => {
    const button = buttonRef.current;
    const layers = layersRef.current;
    const bubble = bubbleRef.current;
    const bubbleText = bubbleTextRef.current;
    if (!button || !bubble || !bubbleText || SHEET_NAMES.some((sheet) => !layers[sheet])) return;

    const engine = createEngine(button, layers as Record<SheetName, HTMLSpanElement>, bubble, bubbleText);
    engineRef.current = engine;
    return () => {
      engine.destroy();
      engineRef.current = null;
    };
  }, [buttonRef]);

  useEffect(() => {
    engineRef.current?.update(open, mood);
  }, [open, mood]);

  // 자리가 옮겨지면 (ScrollToTop 버튼이 나타나거나 사라짐) 화면에 그려지기 전에 엔진이 좌표를 맞춘다. 그래야 캐릭터가 순간 이동하지 않는다.
  useLayoutEffect(() => {
    engineRef.current?.reseat();
  }, [cornerTaken]);

  return (
    // 자리: 화면 오른쪽 아래 구석. ScrollToTop 버튼이 보이는 동안에는 그 버튼 바로 왼쪽 (--chat-seat. ChatWidget.tsx가 정한다).
    // 자리가 바뀌면 엔진의 reseat이 걸어서 옮겨 가게 한다. 자리에서는 왼쪽으로만 걸어 나가므로 버튼과 겹치지 않는다.
    // 화면이 아주 넓으면 화면 오른쪽 끝을 따라가지 않고 메인 커버(1600px) 바로 오른쪽에 선다 (--chat-seat에 들어 있다. src/lib/cornerInset.ts).
    // 높이: 넓은 화면에서는 화면 아래에서 8px 위. 좁은 화면에서는 본문을 덜 가리게 화면 맨 아래에 붙인다
    // (그림의 발 밑에 여백이 있어, 발은 화면 아래에서 4px쯤 위에 놓인다). ScrollToTop 버튼도 좁은 화면에서는 8px 내려와 있다.
    // 크기: 프레임(192x208)의 15/32 (90x97.5). 좁은 화면에서는 본문을 덜 가리게 11/32 (66x71.5).
    // z-[130]: 사이트의 다른 것보다 앞에 온다 (순서는 ChatWidget.tsx의 머리말 참고).
    // pointer-events-none: 버튼 상자 자신은 마우스·터치를 받지 않는다. 받는 곳은 그 안의 한 겹(바로 아래)과 말풍선이다.
    <button
      ref={buttonRef}
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      aria-label={open ? 'Close chat' : 'Open chat'}
      aria-describedby={open ? undefined : hintId}
      className={`fixed bottom-0 right-[var(--chat-seat,1.5rem)] z-[130] group/mascot pointer-events-none h-[71.5px] w-[66px] select-none rounded-2xl outline-none will-change-transform
        sm:bottom-2 sm:h-[97.5px] sm:w-[90px]`}
    >
      {/*
        캐릭터에 마우스를 올리고, 누르고, 끌 수 있는 영역. 여기서 생긴 일은 버튼으로 올라간다.
        touch-none: 손가락으로 끌 수 있게, 여기서 시작한 터치로는 브라우저가 페이지를 스크롤하지 않게 한다.
        넓은 화면(마우스)에서는 버튼 상자(90x97.5)보다 조금 작은 67.5x83이다: 그림의 빈 가장자리와 부리·꼬리 끝은 빼고 몸통만 친다.
        좁은 화면(손가락)에서는 버튼 상자 그대로다 (누르는 곳은 넉넉한 편이 낫다).
      */}
      <span className="pointer-events-auto absolute inset-0 touch-none sm:inset-x-[12.5%] sm:bottom-[5%] sm:top-[10%]" />
      {/* 화면 낭독기에 읽어 주는 설명 (화면에는 보이지 않는다). 버튼 이름(aria-label)처럼 영어로 둔다. */}
      <span id={hintId} className="sr-only">
        Use the arrow keys to move the mascot.
      </span>
      {/*
        키보드 포커스 표시: 발 밑의 옅은 초록 그림자. 키보드로 포커스를 주었거나 방향키로 옮기는 동안(:focus-visible) 보인다.
        네모난 포커스 테두리 대신 쓴다 (outline-none). 캐릭터 그림보다 먼저 두어 그 뒤에 깔린다.
      */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute bottom-[1%] left-1/2 h-[13%] w-[70%] -translate-x-1/2 rounded-[50%] bg-brand-primary/50 opacity-0 blur-[3px]
          transition-opacity duration-150 group-focus-visible/mascot:opacity-100 motion-reduce:transition-none"
      />
      <span
        aria-hidden="true"
        className="relative block h-full w-full"
        // 머리가 흰색이라 흰 배경에서는 윤곽이 사라진다. 옅은 그림자로 테두리를 만든다.
        style={{ filter: 'drop-shadow(0 0 1px rgba(0, 0, 0, 0.4)) drop-shadow(0 2px 3px rgba(0, 0, 0, 0.18))' }}
      >
        {/* 세트마다 한 겹. 한 번에 한 겹만 보인다. 그림은 누를 수 없다 (버튼 밖으로 넘치는 겹도 있다). 누르는 곳은 위의 한 겹이 정한다. */}
        {SHEET_NAMES.map((sheet) => (
          <span
            key={sheet}
            ref={(element) => {
              if (element) layersRef.current[sheet] = element;
            }}
            data-sheet={sheet}
            className="pointer-events-none absolute bg-no-repeat"
            style={layerStyle(sheet)}
          />
        ))}
      </span>
      {/*
        말풍선. 엔진이 보여 준다 (data-shown). 머리 위 한가운데의 한 점에 달려 있고, 글과 꼬리가 그 위로 놓인다.
        위에 자리가 없으면 엔진이 data-below를 붙여 캐릭터 아래로 뒤집는다 (group-data-[below]).
        누를 수 있다 (pointer-events-auto. 버튼 안에 있으므로 누르면 대화창이 열린다). 숨겨져 있을 때는(invisible) 눌리지 않는다.
        그 위에 마우스를 올린 것은 캐릭터에 올린 것으로 치지 않는다 (엔진의 onOver가 가린다).
        버튼의 이름은 aria-label이 정하므로 이 글은 읽어 주지 않는다.
      */}
      <span
        ref={bubbleRef}
        aria-hidden="true"
        className="group pointer-events-auto invisible absolute bottom-full left-1/2 opacity-0 transition-[opacity,visibility] duration-200
          data-[below]:bottom-auto data-[below]:top-full data-[shown]:visible data-[shown]:opacity-100 motion-reduce:transition-none"
      >
        <span
          ref={bubbleTextRef}
          className="absolute bottom-1.5 left-0 w-max max-w-[min(15rem,calc(100vw_-_1rem))] -translate-x-1/2 whitespace-pre-line rounded-2xl
            border border-border-primary bg-white px-3 py-1.5 text-center text-[13px] font-medium leading-snug text-text-primary shadow-md
            group-data-[below]:bottom-auto group-data-[below]:top-1.5"
        >
          {greeting}
        </span>
        {/* 꼬리: 45° 돌린 네모의 반이 글 상자 밖으로 나와 캐릭터를 가리킨다. 글 상자의 테두리를 덮도록 글 상자 뒤에 둔다. */}
        <span
          className="absolute bottom-0.5 left-0 h-2.5 w-2.5 -translate-x-1/2 rotate-45 border-b border-r border-border-primary bg-white
            group-data-[below]:bottom-auto group-data-[below]:top-0.5 group-data-[below]:border-b-0 group-data-[below]:border-l
            group-data-[below]:border-r-0 group-data-[below]:border-t"
        />
      </span>
    </button>
  );
}

const random = (min: number, max: number) => min + Math.random() * (max - min);
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/**
 * 페이지를 다 받고 브라우저가 한가해졌을 때 run을 부른다. 돌려주는 함수를 부르면 (아직 부르지 않았으면) 취소한다.
 * 첫 화면에 필요한 것들과 겹치지 않게, 급하지 않은 그림을 미리 받는 데 쓴다.
 */
function whenPageIdle(run: () => void): () => void {
  let cancelled = false;
  let idleId = 0;
  let timerId = 0;
  const call = () => {
    if (!cancelled) run();
  };
  const wait = () => {
    if (cancelled) return;
    // requestIdleCallback이 없는 브라우저(Safari)에서는 조금 기다렸다가 부른다.
    if (typeof window.requestIdleCallback === 'function') idleId = window.requestIdleCallback(call, { timeout: 4000 });
    else timerId = window.setTimeout(call, 1500);
  };
  if (document.readyState === 'complete') wait();
  else window.addEventListener('load', wait, { once: true });
  return () => {
    cancelled = true;
    window.removeEventListener('load', wait);
    if (idleId) window.cancelIdleCallback(idleId);
    window.clearTimeout(timerId);
  };
}

/** 날아가는 길 하나: 어디서 어디로, 얼마 동안. arc는 가운데에서 더 떠오르는 높이다. */
interface FlightPath {
  fromX: number;
  fromLift: number;
  toX: number;
  toLift: number;
  arc: number;
  duration: number;
  elapsed: number;
  then: () => void;
}

/**
 * 캐릭터를 움직이는 부분. React 밖에서 돈다.
 *
 * 들고 있는 것은 다섯이다.
 *   - 지금 보여 주는 동작과 프레임 (play / hold / stand)
 *   - 위치. x는 "자리에서 왼쪽으로 몇 px", lift는 "바닥에서 몇 px 떠 있는지"이다.
 *     걸어서 가는 목표(moveTo)나 날아가는 길(flyTo)이 있으면 루프가 그쪽으로 옮긴다.
 *     끄는 동안에는 마우스(손가락)가 정하고, 바닥 가까이에 놓으면 lift가 0이 될 때까지 떨어진다.
 *   - 공중에 놓인 자리 (anchor). 있으면 대화창이 닫혀 있는 동안 그 둘레의 공중에서 지낸다. 없으면 바닥에서 지낸다.
 *   - 다음에 할 일 하나 (after). setTimeout 대신 루프 안에서 시간을 센다. 탭이 가려져 루프가 멈추면 함께 멈춘다.
 *   - 말풍선이 떠 있는지와 남은 시간. 동작과는 따로 간다: 띄우고 지우는 것이 하던 동작을 바꾸지 않는다.
 */
function createEngine(
  button: HTMLButtonElement,
  layers: Record<SheetName, HTMLSpanElement>,
  bubble: HTMLSpanElement,
  bubbleText: HTMLSpanElement
) {
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  let open = false;
  let mood: MascotMood = 'listening';
  let hovered = false;
  let destroyed = false;

  // 동작
  let clip = original('idle');
  let frame = 0;
  let frameElapsed = 0;
  let loopsLeft = 0; // 0이면 멈춘 그림
  let onAnimationEnd: (() => void) | null = null;

  // 위치
  let x = 0;
  let lift = 0;

  // 걷기
  let targetX: number | null = null;
  let speed = WALK_SPEED;
  let onArrive: (() => void) | null = null;

  // 날기
  let path: FlightPath | null = null;

  // 공중에 놓인 자리
  let anchor: { x: number; lift: number } | null = null;

  // 대화창을 열기 전에 서 있던 바닥의 자리. 닫으면 여기로 날아 돌아간다 (공중에 놓여 있었으면 anchor로 돌아간다).
  // flyingBack은 거기로 날아 돌아가는 중인지: 그 도중에 다시 열면 돌아갈 자리를 바꾸지 않는다.
  let returnX = 0;
  let flyingBack = false;

  // 자리(x가 0인 곳)의 오른쪽 여백(px). ScrollToTop 버튼이 나타나고 사라질 때 바뀐다 (reseat).
  const seatOf = () => parseFloat(getComputedStyle(button).right) || 0;
  let seatRight = seatOf();

  // 끌기: press는 누른 순간의 마우스 위치와 캐릭터 위치, bounds는 끌 수 있는 범위(화면 안)
  let press: { pointerId: number; clientX: number; clientY: number; x: number; lift: number } | null = null;
  let bounds = { minX: 0, maxX: 0, maxLift: 0 };
  let dragging = false;
  let falling = false;
  let fallSpeed = 0;
  let suppressClick = false;

  // 키보드로 옮기기: 누르고 있는 방향키, 옮기는 중인지, 방향키를 모두 뗀 뒤 지난 시간(ms), 지금 보여 주는 모습
  // 옮기는 동안에는 dragging도 켜 둔다 (끌려가는 것과 같은 상태: 혼자 움직이지 않고, 마우스를 올려도 반응하지 않는다).
  const heldKeys = new Set<string>();
  let steering = false;
  let steerIdle = 0;
  let steerPose: 'air' | 'held' | 'left' | 'right' | 'stand' | null = null;

  // 공중에서 보는 쪽. 끌려가는 동안에는 끄는 쪽이고, 떠 있는 동안에는 마우스가 있는 쪽이다.
  let facing: Side = 'left';
  let turnX = 0; // 끌려가는 동안: 보는 쪽으로 가장 멀리 간 마우스 위치. 여기서 DRAG_TURN_PX 넘게 되돌아가면 돌아본다.
  let facedAt = NaN; // 떠 있는 동안: 보는 쪽을 마지막으로 정했을 때의 mouseAt. 마우스가 그 뒤로 움직였을 때만 다시 정한다.

  // 말풍선: 떠 있는지, 떠 있을 남은 시간(ms), 다음에 다시 띄울 때 (말풍선이 사라질 때 정한다. 처음 것은 맨 아래에서 띄운다)
  let bubbleShown = false;
  let bubbleLeft = 0;
  let bubbleAgainAt = Infinity;
  let bubbleBelow = false; // 위에 자리가 없어 캐릭터 아래에 띄웠는지
  let hoverBubbleAt = 0; // 이때부터는 캐릭터에 마우스를 올리면 말풍선을 띄운다
  let mouseOver = false; // 마우스가 캐릭터 위에 있는지 (터치는 치지 않는다. 말풍선 위는 캐릭터 위가 아니다)
  let mouseOnBubble = false; // 마우스가 말풍선 위에 있는지

  // 시선: 마우스가 마지막으로 움직인 곳과 때. gazing은 지금 서서 바라볼 수 있는 자세인지와 그때 쓰는 그림(책 없는 것 / 책 든 것)
  let mouseX = 0;
  let mouseY = 0;
  let mouseAt = -Infinity;
  let gazing: keyof typeof LOOK | null = null;
  let gazeFrame = 0;
  let gazeUntil = -Infinity; // 지금 바라보는 것을 끝낼 때
  let gazeAgainAt = -Infinity; // 다시 바라볼 수 있게 되는 때
  let lookRequested = false;

  // 대화창이 열려 자리로 돌아오는 중인지 (날아올 그림을 기다리는 동안도 포함한다)
  let comingHome = false;
  let awaitingFlight = false;

  // 예약
  let waitLeft = 0;
  let onWait: (() => void) | null = null;

  // 화면에 마지막으로 쓴 값 (바뀔 때만 style을 고친다)
  let drawnSheet: SheetName | null = null;
  let drawnPosition = '';
  let drawnTransform = '';

  function draw() {
    const position = framePosition(clip, frame);
    if (clip.sheet !== drawnSheet || position !== drawnPosition) {
      layers[clip.sheet].style.backgroundPosition = position;
      drawnPosition = position;
    }
    if (clip.sheet !== drawnSheet) {
      for (const sheet of SHEET_NAMES) layers[sheet].style.visibility = sheet === clip.sheet ? 'visible' : 'hidden';
      drawnSheet = clip.sheet;
    }
    const transform = `translate3d(${-Math.round(x)}px, ${-Math.round(lift)}px, 0)`;
    if (transform !== drawnTransform) {
      button.style.transform = transform;
      drawnTransform = transform;
      if (bubbleShown) placeBubble(); // 말풍선을 띄운 채 걷거나 날아간다.
    }
  }

  /**
   * 예약과 진행 중인 동작·이동을 모두 지운다. 새 행동을 시작하기 전에 부른다.
   * 끌려가는 중인지·떨어지는 중인지·공중에 놓인 자리는 여기서 바꾸지 않는다.
   */
  function clear() {
    onWait = null;
    onAnimationEnd = null;
    onArrive = null;
    targetX = null;
    path = null;
    loopsLeft = 0;
    comingHome = false;
    awaitingFlight = false;
  }

  /** 그림 한 장을 그대로 둔다. */
  function hold(next: Clip, at = 0) {
    if (watching()) restEyes(performance.now()); // 바라보다가 다른 동작으로 넘어간다. 바라본 것으로 친다.
    clip = next;
    frame = at;
    frameElapsed = 0;
    loopsLeft = 0;
    onAnimationEnd = null;
    gazing = null;
  }

  /** 동작을 loops번 보여 주고 then을 부른다. loops가 Infinity면 계속 되풀이한다. */
  function play(next: Clip, loops: number, then?: () => void) {
    hold(next);
    if (still) {
      // 움직이지 않는 모드: 첫 장만 보여 주고 바로 다음으로 넘어간다.
      if (Number.isFinite(loops)) then?.();
      return;
    }
    loopsLeft = loops;
    onAnimationEnd = then ?? null;
  }

  /** 가만히 서 있는다. 서 있는 동안 마우스가 움직이면 그쪽을 한동안(GAZE_MS) 바라본다 (루프의 gaze). */
  function stand(set: keyof typeof LOOK) {
    hold(set === 'book' ? book('idle') : original('idle'));
    gazing = set;
  }

  /** 지금 마우스를 바라보고 있는지 */
  const watching = () => clip.sheet === 'look';

  /** 지금 보여 주는 프레임을 얼마 동안 둘지(ms) */
  function frameMs() {
    return typeof clip.frameMs === 'number' ? clip.frameMs : clip.frameMs[frame];
  }

  function after(ms: number, then: () => void) {
    waitLeft = ms;
    onWait = then;
  }

  /**
   * 목표 지점까지 걸어간 뒤 then을 부른다. carrying이면 책을 들고 걷는다.
   * 책을 들고 걷는 그림은 오른쪽(자리로 돌아오는 방향)뿐이다. 왼쪽으로 갈 때와 book을 받지 못했을 때는 책 없이 걷는다.
   */
  function moveTo(target: number, pixelsPerSecond: number, then: () => void, carrying = false) {
    if (still || Math.abs(target - x) < 1) {
      if (still) x = target;
      then();
      return;
    }
    // x는 왼쪽으로 갈수록 커진다.
    const direction = target > x ? 'running-left' : 'running-right';
    play(carrying && ready.book && direction === 'running-right' ? book(direction) : original(direction), Infinity);
    targetX = target;
    speed = pixelsPerSecond;
    onArrive = then;
  }

  /**
   * (toX, toLift)까지 날아간 뒤 then을 부른다. carrying이면 책을 물고 난다 (flight 세트). 아니면 책 없이 난다 (air 세트).
   * 가로로는 일정한 빠르기로 가고, 높이는 부드럽게 바뀐다. 바닥에서 바닥으로 갈 때는 가운데가 조금 떠오른다.
   * 지금 있는 곳에서 시작하므로, 날던 중에 다른 곳으로 가게 되어도(대화창을 다시 여닫음) 높이가 끊기지 않는다.
   * (움직이지 않는 모드에서는 부르지 않는다.)
   */
  function flyTo(carrying: boolean, toX: number, toLift: number, then: () => void, pixelsPerSecond = FLY_SPEED) {
    const direction = toX > x ? 'left' : 'right';
    facing = direction; // 도착해서 떠 있을 때 날아온 쪽을 보고 있다 (마우스가 한쪽에 있으면 곧 그쪽을 본다).
    play(carrying ? flight(direction) : air(direction), Infinity);
    const distance = Math.hypot(toX - x, toLift - lift);
    path = {
      fromX: x,
      fromLift: lift,
      toX,
      toLift,
      arc: Math.max(0, button.offsetHeight * FLY_LIFT_RATIO - Math.max(lift, toLift)),
      // 보통은 pixelsPerSecond로 난다. 가까우면 FLY_MIN_MS는 걸리게 천천히, 아주 멀면 RETURN_MAX_MS 안에 닿게 빨리.
      duration: clamp((distance / pixelsPerSecond) * 1000, FLY_MIN_MS, RETURN_MAX_MS),
      elapsed: 0,
      then,
    };
  }

  /** 캐릭터가 화면 안에 다 보이는 범위. minX는 자리보다 오른쪽(x < 0), maxX는 왼쪽 끝, maxLift는 위쪽 끝이다. */
  function room() {
    const rect = button.getBoundingClientRect();
    const homeLeft = rect.left + x;
    return {
      minX: -Math.max(0, document.documentElement.clientWidth - DRAG_EDGE_PX - rect.width - homeLeft),
      maxX: Math.max(0, homeLeft - DRAG_EDGE_PX),
      maxLift: Math.max(0, rect.top + lift - DRAG_EDGE_PX),
    };
  }

  /** 혼자 걸어 나가는 가장 먼 지점 (끌어다 놓는 것은 화면 왼쪽 끝까지 된다) */
  function roamLimit() {
    return Math.min(ROAM_MAX_PX, window.innerWidth * ROAM_VIEWPORT_RATIO, room().maxX);
  }

  // ------------------------------------------------------------ 바닥에서 돌아다니기 (대화창이 닫혀 있을 때, original 세트)
  function rest() {
    stand('original');
    restLater();
  }

  function restLater() {
    after(random(1800, 4200), () => {
      if (watching()) restLater(); // 마우스를 바라보는 중이다. 끝난 뒤에 한다.
      else if (Math.random() < 0.5) play(original('idle'), 1, rest); // 눈 깜빡임
      else act();
    });
  }

  // ------------------------------------------------------------ 말풍선 (대화창이 닫혀 있을 때. 동작과는 따로 간다)
  /** 말풍선을 띄운다. 떠 있는 중이면 남은 시간을 처음부터 다시 센다. 하던 동작은 건드리지 않는다. */
  function showBubble() {
    bubbleShown = true;
    bubbleLeft = BUBBLE_MS;
    bubbleAgainAt = Infinity; // 사라질 때 다시 정한다.
    bubble.dataset.shown = '';
    placeBubble();
  }

  /** 말풍선을 지우고 (떠 있으면), 다음에 띄울 때를 정한다. 대화창을 여닫거나 끌기 시작할 때도 불러서, 그 직후에는 띄우지 않게 한다. */
  function hideBubble() {
    if (bubbleShown) hoverBubbleAt = performance.now() + BUBBLE_HOVER_REST_MS;
    bubbleShown = false;
    delete bubble.dataset.shown;
    bubbleAgainAt = performance.now() + random(BUBBLE_REST_MIN_MS, BUBBLE_REST_MAX_MS);
  }

  /**
   * 말풍선이 화면 밖으로 나가지 않게 놓는다. 꼬리는 늘 캐릭터의 한가운데를 가리킨다.
   *   - 위에 자리가 없으면 (화면 맨 위에 떠 있을 때) 캐릭터 아래에 띄운다.
   *   - 글 상자가 화면 옆으로 나가면 (화면 왼쪽 끝에 놓였을 때) 안쪽으로 민다.
   */
  function placeBubble() {
    const rect = button.getBoundingClientRect();
    const below = rect.top < bubbleText.offsetHeight + BUBBLE_GAP_PX + DRAG_EDGE_PX;
    if (below !== bubbleBelow) {
      bubbleBelow = below;
      if (below) bubble.dataset.below = '';
      else delete bubble.dataset.below;
    }
    const center = rect.left + rect.width / 2;
    const half = bubbleText.offsetWidth / 2;
    const shift = clamp(center, DRAG_EDGE_PX + half, document.documentElement.clientWidth - DRAG_EDGE_PX - half) - center;
    bubbleText.style.transform = `translateX(calc(-50% + ${Math.round(shift)}px))`;
  }

  function act() {
    const pick = Math.random();
    const narrow = window.innerWidth < NARROW_BELOW_PX;
    if (pick < (narrow ? WALK_SHARE_NARROW : WALK_SHARE)) {
      const limit = roamLimit();
      // 지금 자리에서 너무 가까운 곳은 고르지 않는다 (제자리걸음처럼 보인다).
      let target = random(0, limit);
      if (Math.abs(target - x) < 60) target = x > limit / 2 ? 0 : limit;
      // 넓은 화면에서는 가끔 걷는 대신 책 없이 낮게 날아서 간다 (나는 그림을 받아 두었을 때). 바닥에서 바닥으로 난다.
      if (!narrow && ready.air && pick < FLY_SHARE) flyTo(false, target, 0, rest);
      else moveTo(target, WALK_SPEED, rest);
    } else if (pick < WALK_SHARE) {
      play(original('idle'), 1, rest); // 좁은 화면: 걷는 대신 눈만 깜빡인다.
    } else if (pick < 0.76) {
      play(original('waiting'), 1, rest);
    } else if (pick < 0.9) {
      play(original('waving'), 2, rest);
    } else {
      play(original('jumping'), 1, rest);
    }
  }

  // ------------------------------------------------------------ 공중에서 지내기 (공중에 놓였을 때, air 세트)
  /** 제자리에서 날갯짓한다 (끌려가는 동안, 공중에 떠 있는 동안). 보는 쪽은 루프의 face가 맞춘다. */
  function floatInAir() {
    facedAt = NaN; // 마우스가 그대로 있어도 어느 쪽에 있는지 다시 본다.
    play(HOVER[facing], Infinity);
  }

  /** 지금 제자리에서 날갯짓하는 중인지 */
  const floating = () => clip === HOVER.left || clip === HOVER.right;

  /**
   * 제자리에서 날갯짓하는 동안 보는 쪽을 맞춘다. 끌려가는 동안에는 끄는 쪽을 보고 (faceDrag가 정한다),
   * 떠 있는 동안에는 마우스가 있는 쪽을 본다. 날갯짓은 끊지 않고 그림만 바꾼다.
   */
  function face() {
    if (!floating()) return;
    if (!dragging && mouseAt !== facedAt && Number.isFinite(mouseAt)) {
      facedAt = mouseAt;
      const rect = button.getBoundingClientRect();
      const dx = mouseX - (rect.left + rect.width / 2);
      if (Math.abs(dx) >= AIR_TURN_PX) facing = dx < 0 ? 'left' : 'right';
    }
    if (clip !== HOVER[facing]) {
      clip = HOVER[facing];
      frame = Math.min(frame, clip.frames - 1);
    }
  }

  /** 끌려가는 동안 마우스가 clientX로 옮겨 갔다. 끄는 쪽을 본다: 보던 쪽의 반대로 DRAG_TURN_PX 넘게 되돌아갔을 때만 돌아본다. */
  function faceDrag(clientX: number) {
    // turnX에서 보는 쪽으로 더 간 거리(px). 음수면 반대쪽으로 되돌아간 것이다.
    const ahead = facing === 'left' ? turnX - clientX : clientX - turnX;
    if (ahead >= 0) {
      turnX = clientX;
    } else if (-ahead > DRAG_TURN_PX) {
      facing = facing === 'left' ? 'right' : 'left';
      turnX = clientX; // 여기서부터 다시 잰다.
    }
  }

  /** 제자리에서 날갯짓하며 떠 있다가, 가끔 가까운 곳으로 옮겨 간다. */
  function perch() {
    floatInAir();
    linger();
  }

  function linger() {
    after(random(AIR_STAY_MIN_MS, AIR_STAY_MAX_MS), () => {
      // 마우스가 올라와 있으면 옮겨 가지 않는다 (잡거나 누르려는 참이다).
      if (button.matches(':hover')) linger();
      else flutter();
    });
  }

  /** 놓인 자리 둘레의 다른 곳으로 날아가 다시 떠 있는다. */
  function flutter() {
    if (!anchor) return;
    const { minX, maxX, maxLift } = room();
    let toX = clamp(anchor.x + random(-AIR_ROAM_PX, AIR_ROAM_PX), minX, maxX);
    // 너무 가까운 곳은 고르지 않는다. 놓인 자리 쪽으로 넉넉히 옮긴다.
    if (Math.abs(toX - x) < AIR_HOP_MIN_PX) toX = clamp(x + (x > anchor.x ? -1.5 : 1.5) * AIR_HOP_MIN_PX, minX, maxX);
    const toLift = clamp(anchor.lift + random(-AIR_ROAM_LIFT_PX, AIR_ROAM_LIFT_PX), Math.min(minAirLift(), maxLift), maxLift);
    flyTo(false, toX, toLift, perch, AIR_SPEED);
  }

  /** 놓았을 때 이보다 높이 떠 있어야 공중에 머문다. */
  const minAirLift = () => button.offsetHeight * (window.innerWidth < NARROW_BELOW_PX ? AIR_MIN_LIFT_RATIO_NARROW : AIR_MIN_LIFT_RATIO);

  // ------------------------------------------------------------ 나머지 세트 받기
  const images: Partial<Record<ExtraSheet, HTMLImageElement>> = {}; // 받는 중이거나 다 받은 그림. 들고 있어야 브라우저가 풀어 놓은 그림을 버리지 않는다.
  const ready: Record<ExtraSheet, boolean> = { look: false, book: false, flight: false, air: false };

  /** 세트 하나를 받기 시작한다. 여러 번 불러도 한 번만 받는다. 받지 못했으면 다음에 불릴 때 다시 받는다. */
  function load(sheet: ExtraSheet) {
    if (images[sheet]) return;
    const image = new Image();
    images[sheet] = image;
    image.src = sheetUrl(sheet);
    // decode(): 다 받고 화면에 그릴 수 있게 풀린 뒤에 알려 준다. 그래야 겹을 바꾸는 순간 캐릭터가 깜빡이지 않는다.
    image.decode().then(
      () => {
        if (destroyed) return;
        layers[sheet].style.backgroundImage = `url(${image.src})`;
        ready[sheet] = true;
        if (sheet === 'air' && steering) {
          steerPose = null; // 키보드로 옮기는 중이다. 다음 프레임에 steer가 모습을 다시 정한다.
        } else if (sheet === 'air' && dragging) {
          // 멈춘 그림으로 끌려가고 있었다. 이제 날갯짓한다.
          floatInAir();
        } else if (open && awaitingFlight) {
          // 날아올 그림을 기다리며 멈춰 있었다. 다 왔으면 이제 날아서 돌아온다.
          if (canFly()) {
            clear();
            comeHome();
          }
        } else if (open && sheet === 'book' && !comingHome && !dragging && !falling) {
          // 이미 자리에 와 있다. 지금 상태를 책 든 그림으로 다시 보여 준다.
          showMood(false);
        }
        draw();
      },
      () => {
        if (images[sheet] === image) delete images[sheet];
      }
    );
  }

  /** 대화창이 열려 있을 때 쓰는 그림 */
  function loadForChat() {
    load('book');
    load('flight');
  }

  /** 마우스가 있어야 쓰는 그림 (바라보기, 끌기) */
  function loadForMouse() {
    load('look');
    load('air');
  }

  /** 책을 물고 날 수 있는지. 내려앉아서 들 책 그림도 있어야 한다 (날 때만 책이 보였다 없어지지 않게). */
  const canFly = () => ready.book && ready.flight;

  // ------------------------------------------------------------ 대화창을 열고 닫는 순간 (flight 세트)
  /**
   * 대화창이 열리면 자리로 돌아온다. 책을 물고 날아오고, 바닥에서 가까이 있으면 책을 들고 걸어온다.
   * 도착하면 말을 건넨 뒤 대화 상태를 보여 준다.
   */
  function comeHome() {
    comingHome = true;
    // 닫으면 돌아갈 자리. 돌아가던 도중에 다시 연 것이면 가려던 자리를 그대로 둔다.
    if (!flyingBack && lift <= 0) returnX = x;
    flyingBack = false;
    const arrive = () => {
      // 말을 건네는 것은 한가할 때만이다. 답변을 기다리거나 받는 중에 열었으면 바로 그 상태를 보여 준다.
      if (ready.book && (mood === 'listening' || mood === 'done' || mood === 'failed')) greet();
      else showMood(false);
    };
    const walk = () => moveTo(0, Math.max(RETURN_SPEED, Math.abs(x) / (RETURN_MAX_MS / 1000)), arrive, true);

    if (still || (lift <= 0 && x < FLY_HOME_MIN_PX)) {
      walk();
    } else if (canFly()) {
      flyTo(true, 0, 0, arrive);
    } else {
      // 책을 물고 나는 그림을 받는 중이다. 잠깐 기다려 보고, 그래도 오지 않으면 책 없이 돌아온다 (책은 도착해서 든다).
      if (lift <= 0) hold(original('idle'));
      else if (ready.air) floatInAir();
      awaitingFlight = true;
      after(FLIGHT_WAIT_MS, () => {
        awaitingFlight = false;
        if (lift <= 0) walk();
        else if (ready.air) flyTo(false, 0, 0, arrive);
        else fall(); // 내려앉은 뒤 settle이 다시 여기로 보낸다 (그때는 걸어온다).
      });
    }
  }

  /** 자리에 도착해 책을 들고 말을 건넨다 (날개를 들고 부리를 연다). 끝나면 질문을 기다린다. */
  function greet() {
    clear();
    play(book('waiting'), 1, listen);
  }

  /**
   * 대화창이 닫히면 들고 있던 책을 물고, 열기 전에 있던 곳으로 날아 돌아간다. 도착하면 책이 없어진다.
   * 공중에 놓여 있었으면 그 자리로 돌아가 떠 있고, 바닥에 있었으면 그 자리에 내려앉아 다시 돌아다닌다.
   * 자리에서 열었으면 (돌아갈 곳이 지금 있는 곳이면) 날지 않고 책만 내려놓는다.
   */
  function leave() {
    if (anchor && !still) {
      // 책 든 그림을 받지 못했으면 책 없이 난다 (공중에 놓였다는 것은 air를 받았다는 뜻이다).
      flyTo(canFly(), anchor.x, anchor.lift, perch);
      return;
    }
    // 자리보다 오른쪽(ScrollToTop 버튼 자리)이나 화면 밖으로는 돌아가지 않는다.
    const backTo = clamp(returnX, 0, room().maxX);
    if (!still && canFly() && Math.abs(backTo - x) >= 1) {
      flyingBack = true;
      flyTo(true, backTo, 0, () => {
        flyingBack = false;
        rest();
      });
    } else if (lift > 0) {
      fall(); // 날아오던 중이었다.
    } else {
      rest();
    }
  }

  // ------------------------------------------------------------ 끌기 (마우스나 손가락으로. 대화창이 닫혀 있을 때)
  /** 붙든다 (마우스·손가락으로 끌기 시작하거나, 키보드로 옮기기 시작한다): 하던 것을 멈춘다. 옮길 수 있는 범위는 캐릭터가 화면 안에 다 보이는 데까지다. */
  function grab() {
    bounds = room();
    dragging = true;
    falling = false;
    hovered = false; // 놓은 뒤에는 마우스가 다시 올라올 때까지 올려 둔 것으로 치지 않는다.
    anchor = null; // 어디에 머물지는 놓을 때 다시 정한다.
    flyingBack = false; // 날아 돌아가던 중에 잡혔다.
    hideBubble();
    clear();
    load('air'); // 터치 기기와 키보드는 여기서 처음 받는다 (마우스는 올릴 때 이미 받기 시작했다).
  }

  /** 끌기 시작: 날갯짓하며 끌려간다. */
  function startDrag(pointerId: number) {
    grab();
    if (ready.air) floatInAir();
    else hold(original('jumping'), HELD_FRAME); // air를 아직 받지 못했다. 받으면 load가 날갯짓으로 바꾼다.
    button.style.cursor = 'grabbing';
    // 마우스가 캐릭터 밖으로 나가도(화면 끝에 막혔을 때) 계속 이 버튼이 받게 한다. (터치는 처음부터 누른 요소가 받는다.)
    try {
      button.setPointerCapture(pointerId);
    } catch {
      /* 이미 뗐다 */
    }
  }

  /** 놓음: 공중이면 그 자리에 머물고, 바닥 가까이면 내려앉는다. 공중 그림이 없으면 어디서든 내려앉는다. */
  function release() {
    if (press && button.hasPointerCapture(press.pointerId)) button.releasePointerCapture(press.pointerId);
    press = null;
    dragging = false;
    button.style.cursor = '';
    clear();
    if (ready.air && lift >= minAirLift()) {
      anchor = { x, lift };
      settle();
    } else if (lift > 0) {
      fall();
    } else {
      land();
    }
  }

  // ------------------------------------------------------------ 키보드로 옮기기 (대화창이 닫혀 있을 때)
  /** 방향키를 누르고 있는 동안 그쪽으로 간다 (루프가 부른다). 바닥에서는 걷고, 떠 있으면 날갯짓한다. */
  function steer(dt: number) {
    let dx = 0;
    let dy = 0;
    for (const key of heldKeys) {
      dx += KEY_MOVES[key][0];
      dy += KEY_MOVES[key][1];
    }
    if (dx === 0 && dy === 0) {
      steerIdle += dt;
      if (steerIdle >= KEY_RELEASE_MS) {
        endSteer();
        return;
      }
    } else {
      steerIdle = 0;
    }
    const step = (KEY_SPEED * dt) / 1000;
    x = clamp(x + dx * step, bounds.minX, bounds.maxX);
    lift = clamp(lift + dy * step, 0, bounds.maxLift);
    if (dx !== 0) facing = dx > 0 ? 'left' : 'right';

    // 모습은 바뀔 때만 바꾼다 (프레임마다 다시 시작하지 않게).
    const pose = lift > 0 ? (ready.air ? 'air' : 'held') : dx > 0 ? 'left' : dx < 0 ? 'right' : 'stand';
    if (pose === steerPose) return;
    steerPose = pose;
    if (pose === 'air') floatInAir(); // 보는 쪽은 루프의 face가 facing에 맞춘다.
    else if (pose === 'held') hold(original('jumping'), HELD_FRAME); // air를 아직 받지 못했다.
    else if (pose === 'stand') stand('original');
    else play(original(pose === 'left' ? 'running-left' : 'running-right'), Infinity);
  }

  function startSteer() {
    grab();
    steering = true;
    steerIdle = 0;
    steerPose = null;
  }

  /** 방향키를 뗐다 (또는 포커스를 잃었다). 끌다 놓았을 때와 같다: 공중이면 그 자리에 머물고, 바닥 가까이면 내려앉는다. */
  function endSteer() {
    steering = false;
    heldKeys.clear();
    dragging = false;
    clear();
    if (lift <= 0) {
      settle(); // 바닥에서 걸어 옮긴 것이다. 내려앉는 모습 없이 그대로 선다.
    } else if (ready.air && lift >= minAirLift()) {
      anchor = { x, lift };
      settle();
    } else {
      fall();
    }
  }

  /** 바닥까지 떨어진다 (루프가 한다). 닿으면 내려앉는다. */
  function fall() {
    clear();
    falling = true;
    fallSpeed = 0;
    hold(original('jumping'), FALL_FRAME);
  }

  /** 바닥에 닿음: 잠깐 웅크렸다가 일어난다. */
  function land() {
    falling = false;
    lift = 0;
    hold(original('jumping'), LAND_FRAME);
    after(LAND_MS, settle);
  }

  /** 놓이거나 내려앉은 뒤: 지금 상태에 맞게 다시 움직인다. */
  function settle() {
    if (open) {
      // 끌려가거나 떨어지는 사이에 (키보드로) 대화창이 열렸다.
      loadForChat();
      clear();
      comeHome();
    } else if (anchor) {
      perch();
    } else if (x < 0) {
      // 자리보다 오른쪽(화면 끝 쪽이나 ScrollToTop 버튼 위)에 내려앉았다. 버튼을 가리지 않게 자리로 걸어 나온다.
      moveTo(0, RETURN_SPEED, rest);
    } else {
      rest();
    }
  }

  // ------------------------------------------------------------ 대화 상태 (대화창이 열려 있을 때, book 세트)
  function listen() {
    stand('book');
    listenLater();
  }

  function listenLater() {
    after(random(2500, 5500), () => {
      if (watching()) listenLater(); // 마우스를 바라보는 중이다. 끝난 뒤에 한다.
      else if (Math.random() < LOOK_AROUND_CHANCE) play(book('waiting2'), 1, listen); // 두리번거림
      else play(book('idle'), 1, listen); // 눈 깜빡임
    });
  }

  function think() {
    play(book('running'), Infinity);
  }

  /** finished: 방금 답변이 끝났는지. 뛰기·실패 동작은 그때만 한다 (창을 다시 열 때마다 되풀이하지 않는다). */
  function showMood(finished: boolean) {
    clear();
    if (!ready.book) {
      // 책 든 그림을 아직 받지 못했다. 책 없이 서 있다가, 받으면 그때의 상태를 보여 준다 (load).
      stand('original');
      return;
    }
    if (mood === 'thinking') think();
    else if (mood === 'searching') play(book('search'), 1, think); // 한 번 보여 준 뒤에도 찾는 중이면 생각하는 동작으로
    else if (mood === 'answering') play(book('review'), Infinity);
    else if (mood === 'failed' && finished) play(book('failed'), 1, listen);
    else if (mood === 'done' && finished) play(book('jumping'), 1, listen);
    else listen();
  }

  /**
   * 자리가 옮겨졌다: ScrollToTop 버튼이 나타나 구석 자리를 내주었거나, 버튼이 사라져 구석 자리가 비었다.
   * 옮겨진 만큼 좌표를 고쳐 적어 캐릭터가 화면에서 순간 이동하지 않게 한 뒤, 자리에 있던 캐릭터는 걸어서 새 자리로 간다.
   */
  function reseat() {
    const right = seatOf();
    const moved = right - seatRight; // 자리가 왼쪽으로 옮겨진 거리(px). 음수면 오른쪽으로 옮겨졌다.
    seatRight = right;
    if (!moved || still) return; // 움직이지 않는 모드에서는 늘 자리에 있다. 자리와 함께 옮겨진다.

    const wasHome = x === 0 && lift <= 0 && targetX === null && !path;
    // 화면에서의 위치는 그대로 두고, 새 자리를 기준으로 다시 적는다.
    x -= moved;
    if (targetX !== null) targetX -= moved;
    if (anchor) anchor = { x: anchor.x - moved, lift: anchor.lift };
    returnX -= moved;
    if (path) {
      path.fromX -= moved;
      path.toX -= moved;
    }
    if (press) press.x -= moved;
    draw();
    if (dragging) {
      bounds = room();
      return;
    }

    if (open) {
      // 자리에 있거나 자리로 오는 중이다. 새 자리로 간다.
      if (path) {
        path.toX = 0;
      } else if (targetX !== null) {
        targetX = 0;
      } else if (!falling && !awaitingFlight) {
        clear();
        comingHome = true; // 걸어가는 동안 대화 상태가 바뀌어도 끊지 않는다. 도착하면 그때의 상태를 보여 준다.
        moveTo(0, RETURN_SPEED, () => showMood(false), true);
      }
      return;
    }
    // 공중에 있거나 날아가는 중이면 그대로 둔다 (화면에서의 위치가 그대로다. 내려앉으면 settle이 맞춘다).
    if (falling || lift > 0 || path) {
      // 다만 바닥으로 날아가던 곳이 버튼 자리가 됐으면 새 자리까지만 간다.
      if (path && !anchor && path.toLift <= 0 && path.toX < 0) path.toX = 0;
      return;
    }
    if (targetX !== null) {
      if (targetX < 0) targetX = 0; // 걸어가던 곳이 버튼 자리가 됐다. 새 자리까지만 간다.
      return;
    }
    // 자리에 서 있었으면 새 자리로 따라간다. 버튼 자리에 서 있게 됐으면 비켜 선다.
    if (wasHome || x < 0) {
      clear();
      moveTo(0, RETURN_SPEED, rest);
    }
  }

  /** 대화창이 열렸는지와 대화 상태가 바뀔 때마다 불린다. */
  function update(nextOpen: boolean, nextMood: MascotMood) {
    const wasOpen = open;
    const wasBusy = mood === 'thinking' || mood === 'searching' || mood === 'answering';
    open = nextOpen;
    mood = nextMood;
    if (open !== wasOpen) hideBubble();

    // 끌려가는 중에 (키보드로) 열고 닫았으면 놓은 것으로 본다. 떨어지는 중이면 내려앉은 뒤에 settle이 맞춘다.
    if (steering && open !== wasOpen) endSteer();
    else if (dragging && open !== wasOpen) release();
    if (dragging || falling) {
      draw();
      return;
    }

    if (open && !wasOpen) {
      // 혼자 날아서 옮겨 가던 중에 열렸으면, 닫았을 때 가려던 곳으로 돌아가게 한다 (날던 중이라 서 있던 자리가 없다).
      if (path && !flyingBack && !anchor && path.toLift <= 0) returnX = path.toX;
      loadForChat();
      clear();
      comeHome();
    } else if (open) {
      // 자리로 돌아오는 중이면 그대로 둔다. 도착하면 그때의 상태를 보여 준다.
      if (!comingHome) showMood(wasBusy);
    } else if (wasOpen) {
      clear();
      leave();
    }
    draw();
  }

  // ------------------------------------------------------------ 시선
  /** 바라보기를 끝낸 때를 적는다. 그 뒤 한동안은 마우스가 움직여도 다시 바라보지 않는다. */
  function restEyes(now: number) {
    gazeAgainAt = now + random(GAZE_REST_MIN_MS, GAZE_REST_MAX_MS);
  }

  /**
   * 서 있는 동안(stand) 마우스가 움직이면 그쪽을 잠깐 바라본다 (그림을 바라보는 것으로 바꾼다).
   * 한 번에 GAZE_MS만 본다. 마우스가 계속 움직여도 그 뒤에는 다시 앞을 보고, 한동안은 다시 보지 않는다 (계속 쳐다보지 않게).
   * 방향은 머리에서 마우스까지의 각도다 (위가 0°, 시계 방향). 그림이 16방향이라 22.5°마다 바뀐다.
   */
  function gaze(now: number) {
    if (!gazing) return;
    const directions = LOOK[gazing].frames;
    const wasLooking = watching();
    let looking = false;
    if (ready.look && (wasLooking ? now < gazeUntil : now >= gazeAgainAt && now - mouseAt < GAZE_TRIGGER_MS)) {
      const rect = button.getBoundingClientRect();
      const dx = mouseX - (rect.left + rect.width / 2);
      const dy = mouseY - (rect.top + rect.height * GAZE_HEAD_Y);
      if (Math.hypot(dx, dy) >= GAZE_MIN_PX) {
        const step = 360 / directions;
        const angle = ((Math.atan2(dx, -dy) * 180) / Math.PI + 360) % 360;
        // 두 방향의 경계에서 떨리지 않게, 지금 바라보는 방향에서 충분히 벗어났을 때만 바꾼다.
        const off = Math.abs(((angle - gazeFrame * step + 540) % 360) - 180);
        if (!wasLooking || off > step * 0.65) gazeFrame = Math.round(angle / step) % directions;
        looking = true;
      }
    }
    if (looking) {
      if (!wasLooking) gazeUntil = now + GAZE_MS;
      clip = LOOK[gazing];
      frame = gazeFrame;
    } else if (wasLooking) {
      clip = gazing === 'book' ? book('idle') : original('idle');
      frame = 0;
      restEyes(now);
    }
  }

  // ------------------------------------------------------------ 루프
  let last = performance.now();
  let handle = 0;

  function tick(now: number) {
    if (destroyed) return;
    // 탭이 가려졌다 돌아오면 한꺼번에 건너뛰지 않게 한 번에 0.1초까지만 진행한다.
    const dt = Math.min(now - last, 100);
    last = now;

    if (loopsLeft > 0) {
      frameElapsed += dt;
      // 동작이 끝나며 불린 then이 다른 동작을 시작할 수 있으므로, 시간은 매번 지금 동작·프레임의 값을 읽는다.
      while (loopsLeft > 0 && frameElapsed >= frameMs()) {
        frameElapsed -= frameMs();
        frame++;
        if (frame >= clip.frames) {
          loopsLeft--;
          if (loopsLeft > 0) {
            frame = 0;
          } else {
            frame = clip.frames - 1;
            const then = onAnimationEnd;
            onAnimationEnd = null;
            then?.();
          }
        }
      }
    }

    if (targetX !== null) {
      const step = (speed * dt) / 1000;
      if (Math.abs(targetX - x) <= step) {
        x = targetX;
        targetX = null;
        const then = onArrive;
        onArrive = null;
        then?.();
      } else {
        x += targetX > x ? step : -step;
      }
    }

    if (path) {
      path.elapsed += dt;
      const progress = Math.min(1, path.elapsed / path.duration);
      const eased = progress * progress * (3 - 2 * progress);
      x = path.fromX + (path.toX - path.fromX) * progress;
      lift = path.fromLift + (path.toLift - path.fromLift) * eased + path.arc * 4 * progress * (1 - progress);
      if (progress >= 1) {
        const { then } = path;
        path = null;
        then();
      }
    }

    if (falling) {
      // 점점 빨리 떨어져 바닥에 닿는다.
      fallSpeed = Math.min(FALL_MAX_SPEED, fallSpeed + (FALL_GRAVITY * dt) / 1000);
      lift -= (fallSpeed * dt) / 1000;
      if (lift <= 0) land();
    }

    if (onWait) {
      waitLeft -= dt;
      if (waitLeft <= 0) {
        const then = onWait;
        onWait = null;
        then();
      }
    }

    if (bubbleShown && !mouseOver && !mouseOnBubble) {
      // 마우스가 캐릭터나 말풍선 위에 있는 동안에는 세지 않는다 (누르려는 순간에 말풍선이 사라지지 않게).
      bubbleLeft -= dt;
      if (bubbleLeft <= 0) hideBubble();
    } else if (!bubbleShown && now >= bubbleAgainAt && !open && !dragging && !falling && !path) {
      // 때가 됐다. 나는 중이면 내려앉거나 멈춘 뒤에 띄운다.
      showBubble();
    }

    if (steering) steer(dt);
    gaze(now);
    face();
    draw();
    handle = requestAnimationFrame(tick);
  }

  // ------------------------------------------------------------ 마우스·포커스
  /**
   * 마우스가 버튼 안으로 들어왔거나, 버튼 안에서 캐릭터와 말풍선 사이를 옮겨 갔다 (pointerover는 밑에 있는 요소가 바뀔 때마다 온다).
   *   캐릭터 위  말풍선을 띄운다. 바닥에서는 그 자리에 멈춰서 손을 흔든다.
   *   말풍선 위  캐릭터에 올린 것이 아니다 (손을 흔들지도 멈추지도 않는다). 누를 수 있게 말풍선만 붙들어 둔다.
   */
  const onOver = (event: PointerEvent) => {
    loadForChat(); // 곧 누를 수 있으니 대화창에서 쓸 그림을 미리 받는다 (터치도 누르기 직전에 여기를 지난다).
    if (event.pointerType !== 'mouse' || still) return;
    if (bubble.contains(event.target as Node)) {
      mouseOnBubble = true;
      leaveBird(); // 캐릭터에서 건너왔으면 캐릭터에서는 벗어난 것이다.
      return;
    }
    mouseOnBubble = false;
    if (mouseOver) return; // 캐릭터 안에서 옮겨 갔다.
    mouseOver = true;
    loadForMouse(); // 곧 끌 수 있다. 처음에 받지 못했으면 여기서 다시 받는다.
    // 나는 중·끌려가는 중·떨어지는 중에는 멈추지도 말풍선을 띄우지도 않는다.
    if (open || path || dragging || falling) return;
    // 떠 있는 말풍선은 붙들어 두고, 사라진 지 얼마 안 됐으면 다시 띄우지 않는다.
    if (bubbleShown || performance.now() >= hoverBubbleAt) showBubble();
    if (anchor) return; // 공중에서는 하던 날갯짓을 그대로 한다.
    hovered = true;
    clear();
    play(original('waving'), 2, () => hold(original('idle')));
  };
  /** 마우스가 버튼 밖으로 나갔다. */
  const onOut = (event: PointerEvent) => {
    if (event.pointerType !== 'mouse') return;
    const to = event.relatedTarget;
    if (to instanceof Node && button.contains(to)) return; // 버튼 안에서 옮겨 갔다 (캐릭터 ↔ 말풍선). 뒤따라오는 pointerover가 맡는다.
    mouseOnBubble = false;
    if (bubbleShown) bubbleLeft = Math.min(bubbleLeft, BUBBLE_LEAVE_MS);
    leaveBird();
  };
  /** 마우스가 캐릭터에서 벗어났다 (버튼 밖으로 나갔거나 말풍선 위로 갔다). */
  function leaveBird() {
    mouseOver = false;
    if (!hovered) return;
    hovered = false;
    // 날아가거나 끌려가는 바람에 마우스에서 벗어난 것이면 그대로 둔다. 그쪽에서 알아서 이어 간다.
    if (!open && !path && !dragging && !falling && !anchor) {
      // 다시 돌아다닌다. 먼저 떠나는 마우스를 바라본다: 말풍선이 떠 있어도, 방금 바라보고 쉬는 중이었어도 본다.
      clear();
      rest();
      gazeAgainAt = 0;
    }
  }
  /** 화면이 작아지면 있던 자리가 화면 밖이 될 수 있다. */
  const onResize = () => {
    seatRight = seatOf(); // 넓은 화면에서는 자리의 오른쪽 여백이 화면 폭을 따라 바뀐다.
    const { minX, maxX, maxLift } = room();
    if (x > maxX) x = maxX;
    if (targetX !== null && targetX > maxX) targetX = maxX;
    if (anchor) anchor = { x: clamp(anchor.x, minX, maxX), lift: Math.min(anchor.lift, maxLift) };
    if (path) {
      path.toX = clamp(path.toX, Math.min(minX, 0), maxX);
      path.toLift = Math.min(path.toLift, maxLift);
    } else if (!dragging && !falling && lift > maxLift) {
      lift = maxLift;
    }
  };

  // 끌기. 누른 채 DRAG_START_PX 넘게 움직여야 시작하므로, 그냥 누르는 것(대화창 열기)과 겹치지 않는다.
  const onPointerDown = (event: PointerEvent) => {
    // 마우스는 왼쪽 단추, 터치는 첫 손가락만. 말풍선을 누른 것은 끌기가 아니다 (누르면 대화창이 열린다).
    if (!event.isPrimary || event.button !== 0 || open || still || bubble.contains(event.target as Node)) return;
    if (steering) endSteer();
    press = { pointerId: event.pointerId, clientX: event.clientX, clientY: event.clientY, x, lift };
  };
  const onPointerMove = (event: PointerEvent) => {
    if (still) return;
    if (event.pointerType === 'mouse') {
      mouseX = event.clientX;
      mouseY = event.clientY;
      mouseAt = performance.now();
      if (!lookRequested) {
        lookRequested = true;
        load('look');
      }
    }

    if (!press || event.pointerId !== press.pointerId) return;
    const dx = event.clientX - press.clientX;
    const dy = event.clientY - press.clientY;
    if (!dragging) {
      if (open) {
        press = null; // 누르고 있는 사이에 (키보드로) 대화창이 열렸다. 열려 있을 때는 끌지 않는다.
        return;
      }
      if (Math.hypot(dx, dy) < (event.pointerType === 'mouse' ? DRAG_START_PX : DRAG_START_TOUCH_PX)) return;
      // 처음 끄는 쪽을 본다. 위아래로만 끌기 시작했으면 보던 쪽을 그대로 본다.
      if (dx !== 0) facing = dx < 0 ? 'left' : 'right';
      turnX = event.clientX;
      startDrag(event.pointerId);
    } else {
      faceDrag(event.clientX);
    }
    // 화면에서 왼쪽·위로 갈수록 x와 lift가 커진다. 그리는 것은 루프가 한다.
    x = clamp(press.x - dx, bounds.minX, bounds.maxX);
    lift = clamp(press.lift - dy, 0, bounds.maxLift);
  };
  const onPointerUp = (event: PointerEvent) => {
    if (!press || event.pointerId !== press.pointerId) return;
    if (!dragging) {
      press = null;
      return;
    }
    // 끌다 놓은 것은 누른 것이 아니다. 따라오는 click을 삼킨다. 마우스는 같은 순간에 오고, 터치는 조금 늦게 올 수 있다.
    suppressClick = true;
    setTimeout(
      () => {
        suppressClick = false;
      },
      event.pointerType === 'mouse' ? 0 : TOUCH_CLICK_MS
    );
    release();
  };
  // React의 onClick은 문서 뿌리에서 받으므로, 버튼에서 퍼지는 것을 막으면 불리지 않는다.
  const onClick = (event: MouseEvent) => {
    if (suppressClick) event.stopPropagation();
  };

  button.addEventListener('pointerover', onOver);
  button.addEventListener('pointerout', onOut);
  // 키보드로 옮기기: 버튼에 포커스가 있을 때 방향키. 대화창이 열려 있을 때와 움직이지 않는 모드에서는 하지 않는다.
  const onKeyDown = (event: KeyboardEvent) => {
    if (!(event.key in KEY_MOVES) || open || still || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault(); // 방향키로 페이지가 스크롤되지 않게 한다.
    if (press) return; // 마우스·손가락으로 누르고 있는 중이다.
    heldKeys.add(event.key);
    if (!steering) startSteer();
  };
  const onKeyUp = (event: KeyboardEvent) => {
    heldKeys.delete(event.key);
  };
  const onBlur = () => {
    if (steering) endSteer();
  };

  button.addEventListener('focus', loadForChat);
  button.addEventListener('keydown', onKeyDown);
  button.addEventListener('keyup', onKeyUp);
  button.addEventListener('blur', onBlur);
  button.addEventListener('pointerdown', onPointerDown);
  button.addEventListener('click', onClick);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerUp);
  window.addEventListener('resize', onResize);

  // 처음 나타날 때 손을 흔들고 말풍선을 띄운다. 그 뒤로 돌아다닌다.
  // (이 예약이 지워지는 것은 그사이에 마우스를 올리거나 끌거나 대화창을 열었을 때뿐이고, 그때마다 말풍선의 다음 때가 정해진다.)
  draw();
  let cancelPreload = () => {};
  if (!still) {
    after(HELLO_DELAY_MS, () => {
      showBubble();
      play(original('waving'), 2, rest);
    });
    handle = requestAnimationFrame(tick);
    // 넓은 화면에서는 가끔 혼자 날아서 옮겨 간다. 그때 쓸 그림을 페이지가 한가해지면 미리 받아 둔다 (좁은 화면에서는 끌 때 받는다).
    if (window.innerWidth >= NARROW_BELOW_PX) cancelPreload = whenPageIdle(() => load('air'));
  }

  return {
    update,
    reseat,
    destroy() {
      destroyed = true;
      cancelAnimationFrame(handle);
      cancelPreload();
      delete bubble.dataset.shown;
      delete bubble.dataset.below;
      button.removeEventListener('pointerover', onOver);
      button.removeEventListener('pointerout', onOut);
      button.removeEventListener('focus', loadForChat);
      button.removeEventListener('keydown', onKeyDown);
      button.removeEventListener('keyup', onKeyUp);
      button.removeEventListener('blur', onBlur);
      button.removeEventListener('pointerdown', onPointerDown);
      button.removeEventListener('click', onClick);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      window.removeEventListener('resize', onResize);
    },
  };
}
