import { CHAT_EXTRAS_SEPARATOR, CHAT_FOLLOW_UPS, type ChatAnswerExtras, type ChatMessage } from './contract';

/**
 * 후속 질문 제안. 답변 아래에 "이어서 물어볼 만한 질문"을 버튼으로 보여 주기 위한 서버 쪽 처리. 서버 전용.
 * 질문은 둘이다: 가벼운 질문 하나, 연구실에 대한 진지한 질문 하나. 앞에서 나눈 대화와 겹치지 않아야 한다.
 *
 * 모델을 한 번 더 부르지 않는다. 답변을 만드는 그 호출에서 질문도 함께 받는다.
 *   1. 지시문에 FOLLOW_UP_INSTRUCTIONS를 붙여, 모델이 답변 끝에 아래 묶음을 적게 한다 (config.ts의 buildSystemPrompt).
 *
 *        <followups>
 *        가벼운 질문
 *        진지한 질문
 *        </followups>
 *
 *   2. 모델의 글이 방문자에게 가기 전에 이 묶음을 떼어 낸다 (splitFollowUps). 방문자는 묶음을 보지 못한다.
 *   3. 요청이 청했으면, 답변 글자가 끝난 뒤에 질문 목록을 정해진 형식으로 덧붙인다 (contract.ts의 ChatAnswerExtras).
 *   4. 위젯은 다음 질문을 보낼 때 지난 답변에 붙어 왔던 제안을 돌려준다 (ChatMessage의 followUps). 서버는 그것을 지난 답변
 *      끝에 묶음으로 되살려 모델에 준다 (withFollowUps). 모델이 자기가 이미 제안한 질문을 알아야 다시 내놓지 않는다.
 *      지난 답변이 모델이 실제로 쓴 모양 그대로라, 대화가 길어져도 묶음을 빠뜨리지 않는 데도 도움이 된다.
 *
 * 겹치지 않게 하는 장치는 둘이다.
 *   - 규칙: 이미 물은 것, 이미 답한 것, 이미 제안한 것을 다시 내놓지 말라고 모델에 적어 준다. 말만 바꾼 것도 겹친 것으로 친다.
 *     뜻이 같은지는 모델만 가릴 수 있으므로 이쪽이 주된 장치다. 모델이 어기면 막지 못한다.
 *   - 걸러 내기: 방문자가 이미 보낸 질문이나 이미 제안했던 질문과 글자가 같은 제안은 서버가 버린다
 *     (띄어쓰기·문장 부호·대소문자의 차이는 무시한다). 그때는 제안이 하나만 가거나 가지 않는다.
 *
 * 답변 전체를 JSON으로 받지 않는 이유: 답변은 글자가 생기는 대로 흘려보내야 하는데, JSON은 다 와야 온전히 읽힌다.
 * 또 "JSON으로만 답하라"는 기능은 모델 서버마다 지원이 달라서, OPENAI_BASE_URL을 바꾸면 깨질 수 있다.
 * 표시 하나를 찾아 가르는 쪽은 어느 모델에서나 되고, 모델이 형식을 어겨도 잃는 것이 제안뿐이다 (답변은 그대로 간다).
 *
 * 모델이 형식을 어기는 경우를 여기서 다 받아 낸다. 위젯에는 늘 같은 형식만 간다.
 *   - 묶음이 없음: 제안 없이 답변만 간다.
 *     (제안이 하나도 가지 않은 답변 아래는 위젯이 예시 질문으로 채운다. src/components/Chat/exampleFollowUps.ts. 서버는 관여하지 않는다.)
 *   - 닫는 표시가 없음 (출력 한도나 시간 초과로 끊김): 줄바꿈으로 끝난 줄만 쓴다. 쓰다 만 마지막 줄은 버린다.
 *   - 묶음 뒤에 글이 더 있음, 묶음이 답변보다 먼저 옴: 묶음만 빼고 나머지는 답변으로 보낸다.
 *   - 줄 앞의 번호나 글머리표, 양끝의 따옴표: 뗀다. 빈 줄, 너무 긴 줄, 같은 줄은 버리고, 정해진 개수까지만 쓴다.
 */

const OPEN = '<followups>';
const CLOSE = '</followups>';
/** 표시를 찾을 때는 대소문자를 가리지 않는다 */
const OPEN_PATTERN = /<followups>/i;
const CLOSE_PATTERN = /<\/followups>/i;

/**
 * 지시문에 붙이는 규칙. `src/data/chat.yaml`이 아니라 여기에 두는 이유: 이 글의 형식을 splitFollowUps가 그대로 읽는다.
 * 둘은 함께 바뀌어야 하므로 한 파일에 둔다. 바꾸면 `src/data/README.md` 6)의 표(분량)도 고친다.
 * 질문의 종류(가벼운 것 하나, 진지한 것 하나)가 이 글에 적혀 있으므로, 개수(CHAT_FOLLOW_UPS.count)를 바꾸면 이 글도 고친다.
 * "가벼운 질문"은 방금 나눈 이야기에서 방문자가 실제로 이어 물을 만한 것이다: 그 주제에 머물거나, 수리에게 묻거나, 자연스러울 때에만
 * 대학원·연구 생활·연구실로 넘어간다. 처음에는 "연구실 주변의 이야기(대학원, 연구 생활, 논문, 그래프, AI)에 대한 장난스러운 질문"이라고
 * 적었는데, 모델이 아무 주제에나 그래프를 붙였다 (고깃집을 묻는 질문에 "그래프도 불판 위에서 구우면 더 잘 익을까요?". 실제 모델로 받은
 * 가벼운 질문 74개 중 31개가 그랬다). 그래서 2026-12-06에 말장난과 엉뚱한 가정을 막는 말로 바꿨다.
 * "진지한 질문"은 방금 나눈 이야기와 이어지지 않아도 된다. 무슨 이야기를 하고 있었든 연구실 쪽으로 넘어갈 길을 하나 내 주는 것이 그 몫이다.
 */
export const FOLLOW_UP_INSTRUCTIONS = [
  '# Follow-up questions',
  'After your answer, suggest two follow-up questions that the user might want to ask next:',
  '1. A light one: a casual question that follows naturally from what was just discussed, the kind a curious visitor would really ask next. It may stay on the topic, ask about you (수리), or lead from the topic toward graduate school, research life or this lab when that step is natural. It must make sense on its own and have a real answer: no puns or absurd what-ifs that mix graphs or AI into an unrelated topic.',
  '2. A serious one: a substantive question about the lab itself (its research, its members, how to join, how to reach it) that you can answer from Lab information.',
  'Neither may repeat anything from earlier in this conversation: not a question the user has already asked, not something an answer has already covered, and not a question you have already suggested (your earlier suggestions are in the same block at the end of your earlier replies). Rewording counts as repeating. Each question must lead somewhere new.',
  'Put them in a block at the very end of your reply, one question per line, the light one first, exactly in this form:',
  OPEN,
  'light question',
  'serious question',
  CLOSE,
  "Write each question from the user's point of view, in the language of your answer, and short enough for a button (one line, about 10 words at most). Do not number or label the questions.",
  'If you cannot think of a fitting new question of one kind, give only the other. If neither fits, leave the block out.',
  'The block is removed before the user sees your reply, and its questions are shown as buttons below it. Never mention the block or the buttons in your answer, and never write this tag anywhere else.',
].join('\n');

/**
 * 후속 질문 규칙 뒤에 다른 지시(이미 준 링크. givenLinks.ts)가 붙을 때 그 끝에 덧붙이는 한 줄 (config.ts의 buildSystemPrompt).
 * 그 지시는 답변의 끝 문장을 다루는데, 그것만 붙였을 때는 모델이 질문 묶음까지 빼먹는 일이 있었다.
 * 실제 모델로 잰 값 (2026-12-10. 이어진 답변 가운데 버튼이 하나도 없던 것): 그 지시가 없을 때 15개 중 0개,
 * 그 지시만 붙였을 때 30개 중 4개, 이 줄을 덧붙인 뒤 15개 중 1개. 수가 적어서 이 줄의 효과는 확실하지 않다.
 */
export const FOLLOW_UP_REMINDER =
  'This only changes which links the answer has. After the answer, still write the follow-up block at the very end of your reply as described under "Follow-up questions".';

/**
 * 요청에 실려 온 지난 제안(ChatMessage의 followUps)을 읽는다. 형식에 맞는 것만 남긴다.
 * 누구나 보낼 수 있는 값이므로 서버가 보낼 때와 같은 기준(개수, 길이, 한 줄)으로 다시 추린다.
 */
export function readFollowUps(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const list: string[] = [];
  const seen = new Set<string>();
  for (const item of value.slice(0, CHAT_FOLLOW_UPS.count)) {
    if (typeof item === 'string') addQuestion(item, list, seen);
  }
  return list;
}

/**
 * 모델에 보낼 메시지로 바꾼다. 지난 답변에 제안이 붙어 있었으면 답변 끝에 묶음으로 되살린다 (모델이 처음 쓴 모양이다).
 * 모델 API에는 role과 content만 보낸다.
 */
export function withFollowUps({ role, content, followUps }: ChatMessage): ChatMessage {
  if (role !== 'assistant' || !followUps?.length) return { role, content };
  return { role, content: [content.trimEnd(), '', OPEN, ...followUps, CLOSE].join('\n') };
}

/**
 * 모델의 글을 조각 단위로 받아 답변과 질문 묶음으로 가른다. 조각이 어디서 끊겨 오든 결과는 같다.
 *   push(조각)  → 지금 방문자에게 보내도 되는 답변 글자
 *   end()       → 남아 있던 답변 글자와, 추려 낸 질문 목록
 * @param avoid 제안에서 뺄 글: 방문자가 이미 보낸 질문과 이미 제안했던 질문. 이것과 글자가 같은 제안은 버린다
 */
export function createFollowUpSplitter(avoid: readonly string[] = []) {
  /** 아직 보내지 않은 글. 묶음 밖에서는 답변의 뒷부분, 묶음 안에서는 지금까지 받은 묶음의 내용 */
  let pending = '';
  let inBlock = false;
  /** 답변 글자를 한 자라도 보냈는지. 보내기 전에는 앞머리의 공백을 버린다 (묶음이 답변보다 먼저 왔을 때 빈 줄이 남지 않게) */
  let sent = false;
  const questions: string[] = [];
  /** 이미 나온 질문 (비교용 꼴). 피할 글로 시작해, 받아들인 제안이 더해진다 */
  const seen = new Set(avoid.map(comparable));

  const release = (text: string) => {
    // 구분 글자는 서버만 쓴다. 모델의 글에 들어 있으면 뺀다.
    const clean = (sent ? text : text.trimStart()).replaceAll(CHAT_EXTRAS_SEPARATOR, '');
    if (clean) sent = true;
    return clean;
  };

  /** @param complete 닫는 표시까지 온 묶음인지. 아니면 마지막 줄은 쓰다 만 것일 수 있어 버린다 */
  const collect = (block: string, complete: boolean) => {
    const lines = block.split('\n');
    if (!complete) lines.pop();
    for (const line of lines) addQuestion(line, questions, seen);
  };

  const push = (piece: string): string => {
    pending += piece;
    let out = '';
    for (;;) {
      if (inBlock) {
        const close = pending.search(CLOSE_PATTERN);
        if (close < 0) return out;
        collect(pending.slice(0, close), true);
        pending = pending.slice(close + CLOSE.length);
        inBlock = false;
      } else {
        const open = pending.search(OPEN_PATTERN);
        if (open < 0) {
          // 표시가 아직 없다. 끝의 공백과, 표시의 앞부분일 수 있는 글자("<fol")는 다음 조각을 보고 정하도록 남겨 둔다.
          // 공백을 남기는 이유: 묶음 앞의 빈 줄이 답변 끝에 붙어 나가지 않게 한다.
          const keep = heldBackLength(pending);
          out += release(pending.slice(0, pending.length - keep));
          pending = pending.slice(pending.length - keep);
          return out;
        }
        out += release(pending.slice(0, open).trimEnd());
        pending = pending.slice(open + OPEN.length);
        inBlock = true;
      }
    }
  };

  const end = (): { text: string; followUps: string[] } => {
    let text = '';
    // 닫히지 않은 묶음: 끝난 줄만 쓴다.
    // 묶음 밖에서 남은 글(끝의 공백, 표시의 앞부분처럼 보였던 글자): 표시가 아니었으므로 답변으로 보낸다. 끝의 공백은 버린다.
    if (inBlock) collect(pending, false);
    else text = release(pending.trimEnd());
    pending = '';
    // 답변이 비었으면 제안도 보내지 않는다 (위젯은 답변을 받지 못한 것으로 처리한다).
    return { text, followUps: sent ? questions.slice(0, CHAT_FOLLOW_UPS.count) : [] };
  };

  return { push, end };
}

/**
 * 모델의 답변 스트림에서 질문 묶음을 떼어 낸 스트림을 돌려준다. 답변 글자는 오는 대로 흘려보낸다.
 * @param options.send 떼어 낸 질문을 답변 뒤에 덧붙여 보낼지 (요청이 청했을 때만 true). false여도 묶음은 떼어 낸다
 * @param options.avoid 제안에서 뺄 글 (createFollowUpSplitter)
 */
export function splitFollowUps(
  source: ReadableStream<Uint8Array>,
  options: { send: boolean; avoid: readonly string[] }
): ReadableStream<Uint8Array> {
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  const splitter = createFollowUpSplitter(options.avoid);

  return source.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        // stream: true — 한글 한 글자(3바이트)가 조각 경계에서 잘려 와도 다음 조각과 이어 붙여 해석한다.
        const text = splitter.push(decoder.decode(chunk, { stream: true }));
        if (text) controller.enqueue(encoder.encode(text));
      },
      flush(controller) {
        const rest = splitter.push(decoder.decode());
        const { text, followUps } = splitter.end();
        let tail = rest + text;
        if (options.send && followUps.length > 0) {
          const extras: ChatAnswerExtras = { followUps };
          tail += CHAT_EXTRAS_SEPARATOR + JSON.stringify(extras);
        }
        if (tail) controller.enqueue(encoder.encode(tail));
      },
    })
  );
}

/** 덧붙임이 붙은 글에서 답변 글자만 돌려준다 (기록에는 답변만 남긴다) */
export const answerOnly = (text: string) => text.split(CHAT_EXTRAS_SEPARATOR, 1)[0];

/** 글의 끝에서 아직 보내면 안 되는 길이: 여는 표시의 앞부분일 수 있는 글자와, 그 앞의 공백 */
function heldBackLength(text: string): number {
  let partial = 0;
  for (let length = Math.min(OPEN.length - 1, text.length); length > 0; length--) {
    if (text.slice(-length).toLowerCase() === OPEN.slice(0, length)) {
      partial = length;
      break;
    }
  }
  const before = text.slice(0, text.length - partial);
  return text.length - before.trimEnd().length;
}

/** 두 질문이 같은지 볼 때 쓰는 꼴: 띄어쓰기·문장 부호·기호를 빼고 소문자로 */
function comparable(text: string): string {
  return text.toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, '');
}

/**
 * 한 줄을 질문으로 다듬어 list에 더한다. 비었거나, 너무 길거나, 이미 나온 것(seen)이면 더하지 않는다.
 */
function addQuestion(line: string, list: string[], seen: Set<string>): void {
  const question = line
    // 줄 앞의 글머리표와 번호 ("- ", "1. ", "2) ")
    .replace(/^\s*(?:[-*•·]+|\d+[.)])\s+/, '')
    .trim()
    // 양끝을 감싼 따옴표
    .replace(/^["'“‘「](.*)["'”’」]$/, '$1')
    .replace(/\s+/g, ' ')
    .trim();
  if (!question || question.length > CHAT_FOLLOW_UPS.maxChars) return;

  const key = comparable(question);
  if (!key || seen.has(key)) return;
  seen.add(key);
  list.push(question);
}
