import type { ChatMessage } from './contract';

/**
 * 이미 준 링크: 한 대화에서 같은 페이지 주소를 답변마다 되풀이해 적지 않게 한다. 서버 전용.
 *
 * 챗봇은 답변이 특정 멤버나 사이트의 어느 페이지와 관련 있으면 그 주소를 답변에 함께 적는다 (부르는 쪽이 넘기는 규칙에 있다.
 * 사이트에서는 `src/data/chat.yaml`의 "Page paths…" 줄). 그래서 같은 주제로 이어 물으면 답변마다 같은 주소가 붙는다.
 *
 * 모델을 한 번 더 부르지 않고, 답변을 고치지도 않는다. 지시문에 목록을 적어 준다.
 *   1. 요청에 실려 온 지난 답변에서 페이지 주소를 찾는다 (givenLinks).
 *   2. 찾은 것이 있으면 지시문 맨 끝에 그 목록과 "다시 적지 말라"는 글을 붙인다 (givenLinksInstructions. 붙이는 곳은 config.ts의 buildSystemPrompt).
 *
 * 규칙에 "이미 준 링크는 다시 적지 말라"는 문장만 두지 않는 이유: 그렇게 하면 모델이 지난 답변을 스스로 찾아봐야 하는데,
 * 실제 모델로 재 보니 10번에 3번만 따랐다 (2026-12-10). 지난 답변이 모두 링크 문장으로 끝나 있어서 그 모양을 따라 쓴다.
 * 주소를 짚어서 적어 주면 찾아볼 것이 없다.
 *
 * 실제 모델(gpt-6-luna)로 잰 값 (2026-12-10. 같은 주제로 이어 묻는 대화에서, 링크를 이미 받은 뒤의 답변):
 *   - 이 목록이 없을 때: 14개 중 14개가 같은 링크를 다시 적었다.
 *   - 지금의 글: 14개 중 0개. 방문자가 "그 링크 다시 줘"라고 하면 다시 적었다 (문구를 바꿔 가며 잰 7번 모두).
 *     주제가 다른 페이지로 넘어가면 그 페이지의 링크는 전처럼 나왔다 (8번에 8번).
 *   - 주소 없이 말로만 "앞서 안내한 … 페이지에서 볼 수 있어요", "소개 자료에서 더 살펴볼 수 있어요"처럼 끝내는 답이 남는다 (14개 중 3개).
 *   - 이 글을 붙이면 후속 질문 묶음을 빼먹는 답이 조금 생긴다 (followUps.ts의 FOLLOW_UP_REMINDER 참고).
 *
 * 막는 것은 모델에 주는 지시뿐이다. 모델이 어기고 다시 적으면 그대로 방문자에게 간다 (답변 글을 서버가 지우지 않는다).
 *
 * "지난 답변"은 요청에 실려 온 것까지다. 대화가 길어지면 위젯이 오래된 메시지부터 빼고 보내므로
 * (contract.ts의 CHAT_LIMITS), 그렇게 빠진 답변에서 준 링크는 다시 나올 수 있다.
 *
 * 페이지 안의 한 곳을 가리키는 주소(/research/topics/#jepa. 연구 키워드의 설명 창)는 그 페이지의 주소(/research/topics/)와 다른 링크로 센다.
 * 대화창에서도 서로 다른 칩이고 (키워드 이름이 적힌 칩과 페이지 이름이 적힌 칩), 누르면 열리는 것도 다르다.
 * 그래서 Topics 페이지 링크를 받은 뒤에 JEPA를 물으면 JEPA 창의 링크는 나올 수 있고, JEPA를 이어 물으면 그 링크는 다시 나오지 않는다.
 */

// 경로의 한 구간에 쓰이는 글자. 한글은 들어 있지 않아서 "…/에서 볼 수 있어요"처럼 조사가 바로 붙어도 경로가 거기서 끝난다.
const SEGMENT = '[A-Za-z0-9._~%-]+';
// 끝의 "#이름"은 페이지 안의 한 곳이다 (/research/topics/#jepa). 있으면 함께 읽는다.
const PATH_PATTERN = new RegExp(`/${SEGMENT}(?:/${SEGMENT})*/?(?:#${SEGMENT})?`, 'g');

/** 경로 바로 앞에 이런 글자가 있으면 다른 주소나 낱말의 일부다 (https://github.com/…, TCP/IP). 경로로 치지 않는다. */
const GLUED_BEFORE = /[A-Za-z0-9_.\-~/:@%#?=&]/;

/** 글에 적힌 경로 하나: 페이지(끝의 "/" 없이)와, 있으면 그 안의 한 곳("#" 없이) */
type PagePath = { page: string; anchor: string };

/**
 * 글에 적힌 경로들. 끝의 "/"와 마침표는 뗀다 ("/research/topics/." → "/research/topics", "/research/topics/#jepa." → 그 페이지의 "jepa").
 * 같은 주소를 한 가지 모양으로 견주기 위해서다 ("/research/topics#jepa"와 "/research/topics/#jepa"는 같은 곳이다).
 */
function pathsIn(text: string): PagePath[] {
  const paths: PagePath[] = [];
  for (const match of text.matchAll(PATH_PATTERN)) {
    const start = match.index ?? 0;
    if (start > 0 && GLUED_BEFORE.test(text[start - 1])) continue;
    const [before, after = ''] = match[0].split('#');
    const page = before.replace(/[/.]+$/, '');
    if (page) paths.push({ page, anchor: after.replace(/\.+$/, '') });
  }
  return paths;
}

/** 견줄 때 쓰는 한 줄 모양이자 지시문에 적는 모양: "/research/topics/", "/research/topics/#jepa" (연구실 정보에 적힌 모양) */
const written = ({ page, anchor }: PagePath) => (anchor ? `${page}/#${anchor}` : `${page}/`);

/**
 * 지시문에 적는 주소의 최대 개수. 넘으면 가장 나중에 나온 것들을 남긴다.
 * 요청 하나에 실리는 지난 답변은 많아야 8개(CHAT_LIMITS.maxMessages의 절반)이고 답변마다 새 링크가 붙는 일은 드물어서, 보통은 닿지 않는다.
 */
const MAX_GIVEN_LINKS = 12;

/**
 * 이 대화의 지난 답변에서 이미 준 페이지 주소. 처음 나온 순서대로이고, 끝에 "/"를 붙인 모양이다 (연구실 정보에 적힌 모양).
 *
 * 주소로 치는 것은 지시문의 재료(규칙과 연구실 정보)에 적혀 있는 경로뿐이다. 챗봇이 줄 수 있는 페이지 주소는 모두 거기서 온 것이라
 * 그것으로 충분하고, 사이트의 폴더 이름을 이 폴더가 따로 알 필요가 없다. 또 지난 답변은 요청을 보낸 쪽이 적어 보내는 값인데,
 * 이렇게 하면 지시문에 이미 있는 글자만 다시 적히므로 요청에 무엇을 적어 보내도 지시문에 새 글이 들어가지 않는다.
 * 바깥 주소(https://…)는 넣지 않는다. GitHub 주소처럼 방문자가 물어서 답한 내용이지 덧붙인 안내가 아니다.
 *
 * "#" 뒤가 재료에 없는 이름이면 (모델이 없는 키워드 주소를 지어 적은 경우) 그 페이지의 주소를 준 것으로 친다:
 * 대화창이 그것을 페이지 칩으로 보여 주고, 누르면 그 페이지가 열리기 때문이다 (src/components/Chat/LinkedText.tsx의 describePath).
 *
 * @param messages 요청에 실려 온 대화 (이번 질문 포함)
 * @param known 지시문의 재료가 되는 글들. 여기에 적힌 경로만 주소로 친다
 */
export function givenLinks(messages: readonly ChatMessage[], known: readonly (string | null | undefined)[]): string[] {
  const answers = messages.filter((message) => message.role === 'assistant');
  if (answers.length === 0) return [];

  const knownPaths = new Set(known.flatMap((text) => (text ? pathsIn(text).map(written) : [])));
  const given = new Set<string>();
  for (const answer of answers) {
    for (const path of pathsIn(answer.content)) {
      const whole = written(path);
      const pageOnly = written({ page: path.page, anchor: '' });
      if (knownPaths.has(whole)) given.add(whole);
      else if (knownPaths.has(pageOnly)) given.add(pageOnly);
    }
  }
  return [...given].slice(-MAX_GIVEN_LINKS);
}

/**
 * 지시문 맨 끝에 붙이는 글: 이미 준 주소의 목록과, 그것을 다시 적지 말라는 지시.
 * 부르는 쪽의 규칙에는 "관련 있으면 링크를 적으라"는 줄이 있으므로, 이 글이 그보다 앞선다고 밝혀 적는다.
 * 아래 말들은 실제 모델로 재 보며 넣었다 (2026-12-10).
 *   - "even when this answer is again about that same page or member": 없을 때는 링크가 다시 붙는 답이 36개 중 4개였다
 *     (그 가운데 둘은 그 페이지의 내용을 바로 묻는 "연구실의 연구 분야는 뭐야?"였다). 넣은 뒤에는 44개 중 0개.
 *   - "whether it names the path or only the page" + "The one case where you may mention such a page…": 없을 때는 주소만 빼고
 *     "앞서 안내한 연구 주제 페이지에서 볼 수 있어요"로 끝내는 답이 16개 중 4개였다 (넣은 뒤 28개 중 4개). 자료가 연결되지 않아
 *     답하지 못할 때에만 ("최근 논문 하나만 알려줘") 그 페이지를 말로 가리키게 한다.
 *   - "Do not put another link in its place…": 없을 때는 같은 자리에 다른 링크(교수님의 프로필)를 대신 넣은 답이 한 번 있었다.
 *     주제가 다른 페이지나 다른 멤버로 넘어가면 그 링크는 전처럼 적는다.
 *   - "A path that ends in #name…" (2026-12-13): 연구 키워드의 설명 창 주소(/research/topics/#jepa)를 그 페이지의 주소와 다른 링크로 보게 한다.
 *     없을 때는 Topics 페이지 링크를 받은 뒤에 JEPA를 물으면 JEPA 창의 링크가 2번에 1번만 나왔다 (모델이 같은 페이지로 보았다). 넣은 뒤에는 3번에 3번.
 *     그 뒤에 같은 키워드를 이어 물으면 다시 적지 않았다 (5번에 5번). 키워드 링크 뒤에 다른 키워드를 물으면 그 키워드의 링크가 나왔다 (2번에 2번. 이것은 이 문장을 넣기 전에 잰 값이다).
 *   - "Exception: …": 방문자가 링크를 달라고 하거나 어디서 볼 수 있는지 물으면 다시 적는다.
 * 지시문의 맨 끝에 둔다: 후속 질문 규칙 앞에 두었을 때는 링크가 다시 붙는 답이 한 번 나왔고 (14개 중 1개), 프롬프트 캐시에도 맨 끝이 낫다.
 *
 * @param links givenLinks가 돌려준 목록. 비어 있으면 이 글을 붙이지 않는다 (buildSystemPrompt가 가린다)
 */
export function givenLinksInstructions(links: readonly string[]): string {
  return [
    '# Links already given',
    `Your earlier answers in this conversation already gave these links: ${links.join(', ')}`,
    'The visitor already has them. This takes priority over every rule above that adds a link or points to a page: do not write any of these paths again, even when this answer is again about that same page or member, and do not end the answer with a sentence that sends the visitor to one of those pages, whether it names the path or only the page (such as 자세한 내용은 … 에서 볼 수 있어요). The one case where you may mention such a page, in words and without the path, is when you cannot answer because its content is not connected to you.',
    'Do not put another link in its place. A link that is not in this list is added only when this answer is about a different page or a different member than the earlier answers.',
    'A path that ends in #name (one item on a page) counts as a different link from the page itself and from the other items on it: when this answer is about that item and its path is not in this list, add it.',
    "Exception: when the visitor's latest message asks for the link itself or asks where something can be found, give the link again.",
  ].join('\n');
}
