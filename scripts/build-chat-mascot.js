#!/usr/bin/env node
'use strict';

/**
 * 챗봇 캐릭터의 프레임(PNG 여러 장)을 세트마다 이미지 한 장으로 합친다.
 *
 *   $ node scripts/build-chat-mascot.js [프레임 폴더]     # 폴더를 적지 않으면 public/chat-mascot-frames
 *
 * 입력: 동작 폴더마다 프레임이 이름순으로 들어 있다. 어느 상황에 무엇을 쓰는지는 <프레임 폴더>/README.md에 있다.
 *   <프레임 폴더>/original/animations/idle/frames/00.png, 01.png, …   책 없는 그림
 *   <프레임 폴더>/book/animations/idle/frames/00.png, …               책 든 그림
 *   <프레임 폴더>/original/look-directions/000.0.png, 022.5.png, …    한 방향을 바라보는 그림 (각도순)
 * 어느 동작을 어느 세트에 넣을지는 아래의 SHEETS가 정한다. 거기 없는 동작 폴더는 합치지 않고, 있다고 알려만 준다.
 *
 * 프레임별 재생 시간이 motion.json에 있으면 함께 가져온다 (없으면 ChatMascot.tsx의 FRAME_MS를 쓴다).
 *   <동작>/motion.json           { "frameDurationsMs": [150, 120, …] }                                예: book/animations/search
 *   <동작의 윗 폴더>/motion.json   { "directionAtlases": { "<동작>": { "frames": [{ "durationMs": 130 }, …] } } }   예: …/flight/left
 *
 * 출력 (모두 git에 올린다)
 *   public/images/chat/mascot*.webp         세트마다 한 장. 동작 하나가 한 줄, 프레임이 왼쪽부터 차례로 놓인 이미지
 *   src/components/Chat/mascotSprite.json   세트별 칸 크기, 줄·칸 수, 동작별 줄 번호·프레임 수·재생 시간, 이미지의 내용 해시
 *
 * 한 장으로 합치는 이유: 프레임을 따로 받으면 요청이 수십 건이고, 동작이 처음 바뀔 때마다 그림이 늦게 뜬다.
 * 한 장이면 요청 한 건으로 끝나고, 화면에서는 보여 줄 위치만 옮기면 된다 (`src/components/Chat/ChatMascot.tsx`).
 * 세트를 나눈 이유: 방문자마다 쓰는 그림이 다르다. 따로 두면 쓰지 않는 그림은 받지 않는다 (받는 때는 SHEETS의 설명 참고).
 *
 * 한 세트 안에서 프레임 크기가 다르면 가장 큰 프레임에 칸을 맞추고, 작은 프레임은 여백을 둔다 (SHEETS의 align).
 * 화면에서는 세트를 겹쳐 놓고 바꿔 보여 주므로, 세트와 동작이 바뀌어도 캐릭터의 크기와 발 위치가 그대로다.
 *
 * 동작 폴더에 함께 들어 있는 GIF, spritesheet.png, *-sheet.webp는 미리 보기용이고 쓰지 않는다.
 *
 * prebuild에는 넣지 않았다. 프레임을 바꿨을 때만 직접 실행한다.
 * SHEETS에서 동작의 이름을 바꾸거나 빼면 ChatMascot.tsx에서 그 이름을 쓰는 곳이 타입 오류로 드러난다.
 */

const fs = require('fs');
const path = require('path');
const sharp = require('sharp');
const { hashFile } = require('./lib/fileHash');

const ROOT = path.join(__dirname, '..');
const SOURCE_DIR = path.resolve(ROOT, process.argv[2] || 'public/chat-mascot-frames');
const IMAGE_URL_DIR = '/images/chat';
const MANIFEST_PATH = path.join(ROOT, 'src/components/Chat/mascotSprite.json');

/**
 * 세트 = 이미지 한 장.
 *   name     ChatMascot.tsx가 세트를 찾는 이름
 *   align    칸보다 작은 프레임을 칸의 어디에 놓는지. bottom = 가운데 아래(발 밑을 맞춘다), center = 한가운데(공중 그림)
 *   motions  { 코드에서 쓰는 이름: <프레임 폴더> 아래의 동작 폴더 }. 적은 순서대로 한 줄씩 놓인다.
 */
const SHEETS = [
  {
    // 책 없이 바닥에 있는 그림. 대화창이 닫혀 있을 때 쓴다. 모든 방문자가 처음에 받는다.
    name: 'original',
    file: 'mascot.webp',
    align: 'bottom',
    motions: {
      idle: 'original/animations/idle',
      waiting: 'original/animations/waiting',
      waving: 'original/animations/waving',
      jumping: 'original/animations/jumping',
      'running-left': 'original/animations/running-left',
      'running-right': 'original/animations/running-right',
    },
  },
  {
    // 마우스를 바라보는 그림 (위에서부터 시계 방향으로 16방향). 마우스를 처음 움직일 때 받는다.
    name: 'look',
    file: 'mascot-look.webp',
    align: 'bottom',
    motions: {
      original: 'original/look-directions',
      book: 'book/look-directions',
    },
  },
  {
    // 책을 들고 바닥에 있는 그림. 대화창이 열려 있을 때 쓴다. 대화창을 열려고 할 때 받는다.
    name: 'book',
    file: 'mascot-book.webp',
    align: 'bottom',
    motions: {
      idle: 'book/animations/idle',
      waiting: 'book/animations/waiting',
      waiting2: 'book/animations/waiting2',
      running: 'book/animations/running',
      search: 'book/animations/search',
      review: 'book/animations/review',
      jumping: 'book/animations/jumping',
      failed: 'book/animations/failed',
      'running-right': 'book/animations/running-right',
    },
  },
  {
    // 책을 물고 나는 그림. 대화창을 열고 닫는 순간에 쓴다. book과 함께 받는다.
    name: 'flight',
    file: 'mascot-flight.webp',
    align: 'center',
    motions: {
      left: 'book/animations/flight/left',
      right: 'book/animations/flight/right',
    },
  },
  {
    // 책 없이 공중에 있는 그림. 마우스로 끌 때와 공중에 놓여 있을 때 쓴다. 캐릭터에 마우스를 올릴 때 받는다.
    // 제자리 비행(hover)은 보는 쪽마다 하나씩이다. 둘은 프레임 수와 재생 시간이 같아야 한다 (날갯짓 도중에 바꿔 보여 준다).
    name: 'air',
    file: 'mascot-air.webp',
    align: 'center',
    motions: {
      'hover-left': 'original/animations/hover-left',
      'hover-right': 'original/animations/hover-right',
      left: 'original/animations/flight/left',
      right: 'original/animations/flight/right',
    },
  },
];

/** 한 줄에 놓는 프레임 수. 프레임이 이보다 많은 동작(바라보는 그림 16장)은 다음 줄로 이어진다. */
const MAX_COLUMNS = 8;

/** 색은 optimize-images.js와 같은 품질(82)로 줄인다. 가장자리가 부드러운 캐릭터라 투명도는 깎지 않는다 (alphaQuality 100). */
const WEBP_OPTIONS = { quality: 82, alphaQuality: 100, effort: 6, smartSubsample: true };

const relative = (absPath) => path.relative(ROOT, absPath);

/** 프레임 PNG의 이름. 동작 폴더에 함께 들어 있는 미리 보기(spritesheet.png)는 프레임이 아니다. */
const isFrame = (file) => /\.png$/i.test(file) && file.toLowerCase() !== 'spritesheet.png';

/** 동작 폴더의 프레임을 이름순으로 돌려준다. 프레임은 그 안의 frames/에 있거나 (animations), 바로 아래에 있다 (look-directions). */
function listFrames(motionDir) {
  const framesDir = path.join(motionDir, 'frames');
  const dir = fs.existsSync(framesDir) ? framesDir : motionDir;
  return fs
    .readdirSync(dir)
    .filter(isFrame)
    .sort()
    .map((file) => path.join(dir, file));
}

/** motion.json에 프레임별 재생 시간(ms)이 있으면 돌려준다. 없으면 undefined (재생 시간은 ChatMascot.tsx가 정한다). */
function readFrameDurations(motionDir, frameCount) {
  const direction = path.basename(motionDir);
  const sources = [
    { file: path.join(motionDir, 'motion.json'), pick: (motion) => motion.frameDurationsMs },
    // 방향별 동작(flight/left, flight/right)은 윗 폴더의 motion.json 하나에 함께 적혀 있다.
    {
      file: path.join(motionDir, '..', 'motion.json'),
      pick: (motion) => motion.directionAtlases?.[direction]?.frames?.map((frame) => frame.durationMs),
    },
  ];

  for (const { file, pick } of sources) {
    if (!fs.existsSync(file)) continue;
    const durations = pick(JSON.parse(fs.readFileSync(file, 'utf8')));
    if (durations === undefined) continue;

    const valid =
      Array.isArray(durations) && durations.length === frameCount && durations.every((ms) => Number.isFinite(ms) && ms > 0);
    if (!valid) {
      throw new Error(`${relative(file)}: 재생 시간은 프레임 수(${frameCount})만큼의 양수여야 합니다`);
    }
    return durations;
  }
  return undefined;
}

/** 동작 하나를 읽는다. 한 동작의 프레임은 크기가 모두 같아야 한다 (다르면 프레임마다 캐릭터가 어긋난다). */
async function readMotion(name, source) {
  const dir = path.join(SOURCE_DIR, source);
  if (!fs.existsSync(dir)) {
    throw new Error(`동작 폴더가 없습니다: ${relative(dir)}`);
  }
  const files = listFrames(dir);
  if (files.length === 0) {
    throw new Error(`프레임이 없습니다: ${relative(dir)}`);
  }

  const { width, height } = await sharp(files[0]).metadata();
  for (const file of files) {
    const size = await sharp(file).metadata();
    if (size.width !== width || size.height !== height) {
      throw new Error(`프레임 크기가 다릅니다: ${relative(file)} 는 ${size.width}x${size.height}, 이 동작의 기준은 ${width}x${height}`);
    }
  }
  return { name, source, files, width, height, frameDurationsMs: readFrameDurations(dir, files.length) };
}

/** <프레임 폴더> 아래에서 프레임이 들어 있는 동작 폴더를 모두 찾는다 (SHEETS에 없는 폴더를 알려 주려고). */
function findMotionDirs(dir, found = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
    const child = path.join(dir, entry.name);
    if (listFrames(child).length > 0) found.push(path.relative(SOURCE_DIR, child));
    else findMotionDirs(child, found);
  }
  return found;
}

async function main() {
  if (!fs.existsSync(SOURCE_DIR)) {
    throw new Error(`프레임 폴더가 없습니다: ${relative(SOURCE_DIR)}`);
  }

  const manifest = { sheets: {} };

  for (const sheet of SHEETS) {
    const motions = [];
    for (const [name, source] of Object.entries(sheet.motions)) motions.push(await readMotion(name, source));

    // 칸은 이 세트에서 가장 큰 프레임에 맞춘다. 작은 프레임은 align에 따라 여백을 두고 놓는다.
    const frameWidth = Math.max(...motions.map((motion) => motion.width));
    const frameHeight = Math.max(...motions.map((motion) => motion.height));
    const columns = Math.min(MAX_COLUMNS, Math.max(...motions.map((motion) => motion.files.length)));

    const composites = [];
    const animations = {};
    let rows = 0;
    for (const motion of motions) {
      animations[motion.name] = { row: rows, frames: motion.files.length };
      if (motion.frameDurationsMs) animations[motion.name].frameDurationsMs = motion.frameDurationsMs;

      const offsetX = Math.round((frameWidth - motion.width) / 2);
      const offsetY = sheet.align === 'center' ? Math.round((frameHeight - motion.height) / 2) : frameHeight - motion.height;
      motion.files.forEach((file, index) => {
        composites.push({
          input: file,
          left: (index % columns) * frameWidth + offsetX,
          top: (rows + Math.floor(index / columns)) * frameHeight + offsetY,
        });
      });
      rows += Math.ceil(motion.files.length / columns);
    }

    const imagePath = path.join(ROOT, 'public', IMAGE_URL_DIR, sheet.file);
    fs.mkdirSync(path.dirname(imagePath), { recursive: true });
    await sharp({
      create: {
        width: columns * frameWidth,
        height: rows * frameHeight,
        channels: 4,
        background: { r: 0, g: 0, b: 0, alpha: 0 },
      },
    })
      .composite(composites)
      .webp(WEBP_OPTIONS)
      .toFile(imagePath);

    // 이미지는 1년 캐시로 나간다 (next.config.mjs의 /images 헤더). 내용 해시를 주소 뒤에 붙여, 바꾼 그림이 바로 보이게 한다.
    manifest.sheets[sheet.name] = {
      src: `${IMAGE_URL_DIR}/${sheet.file}`,
      version: hashFile(imagePath),
      frameWidth,
      frameHeight,
      columns,
      rows,
      align: sheet.align,
      animations,
    };

    const sizeKb = (fs.statSync(imagePath).size / 1024).toFixed(0);
    console.log(`${sheet.name}: 동작 ${motions.length}개, 프레임 ${composites.length}장, 칸 ${frameWidth}x${frameHeight}`);
    for (const motion of motions) {
      const size = motion.width === frameWidth && motion.height === frameHeight ? '' : `  ${motion.width}x${motion.height}`;
      const timing = motion.frameDurationsMs ? `  motion.json ${motion.frameDurationsMs.reduce((a, b) => a + b, 0)}ms` : '';
      console.log(`  ${motion.name.padEnd(16)} ${String(motion.files.length).padStart(2)}장${size}${timing}`);
    }
    console.log(`  → ${relative(imagePath)}  ${columns * frameWidth}x${rows * frameHeight}, ${sizeKb} KB`);
  }

  fs.writeFileSync(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(`→ ${relative(MANIFEST_PATH)}`);

  const used = new Set(SHEETS.flatMap((sheet) => Object.values(sheet.motions)).map((source) => path.normalize(source)));
  const unused = findMotionDirs(SOURCE_DIR).filter((dir) => !used.has(dir));
  if (unused.length > 0) {
    console.log(`\n쓰지 않는 동작 폴더 (합치지 않았습니다. 쓰려면 이 파일의 SHEETS에 넣고 ChatMascot.tsx에서 연결합니다):`);
    for (const dir of unused.sort()) console.log(`  ${dir}`);
  }
}

main().catch((error) => {
  console.error(`❌ ${error.message}`);
  process.exit(1);
});
