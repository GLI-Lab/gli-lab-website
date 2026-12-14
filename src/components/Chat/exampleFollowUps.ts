/**
 * 후속 질문의 빈자리를 채울 예시 질문을 고른다.
 *
 * 답변 아래의 후속 질문은 모델이 답변과 함께 적는다 (`src/lib/chat/followUps.ts`). 그런데 가끔 하나도 오지 않는다:
 *   - 모델이 질문 묶음을 적지 않았다. 지난 답변에서 이미 링크를 준 대화에서 조금 더 자주 그런다 (`src/lib/chat/followUps.ts`의 FOLLOW_UP_REMINDER에 잰 값이 있다).
 *   - 모델은 적었는데, 앞에서 물었거나 제안했던 질문과 글자가 같아서 서버가 모두 버렸다.
 * 그때 답변 아래가 비지 않도록, 대화창이 예시 질문(전구 버튼이 보여 주는 것과 같은 질문들)에서 골라 그 자리에 버튼으로 보여 준다
 * (2026-12-14, 교수님 결정). 모델을 한 번 더 부르지 않고 서버 요청도 늘지 않는다. 고르는 일은 브라우저에서 끝난다.
 * 대신 이 질문들은 방금 나눈 이야기와 이어지지 않는다.
 *
 * 모델이 하나라도 제안했으면 채우지 않는다 (버튼이 하나만 뜬다). 방문자가 멈춘 답변과 실패한 답변에도 채우지 않는다 (useChat의 send).
 * 이렇게 채운 질문은 서버에 "지난 제안"으로 돌려보내지 않는다 (UiMessage의 exampleFollowUps). 모델이 제안한 것이 아니어서
 * 모델에 주는 글은 전과 같다. 누르면 기록에는 "예시 질문"으로 남는다 (후속 질문이 아니다. ChatWidget의 MessageBubble).
 */

/** 예시 질문을 몇 번까지 새로 받아 볼지. 받은 것이 모두 이미 나온 질문이면 다시 받는다 */
const MAX_DEALS = 3;

/** 두 질문이 같은지 볼 때 쓰는 꼴: 띄어쓰기·문장 부호·기호를 빼고 소문자로 (서버가 후속 질문의 겹침을 볼 때와 같다. followUps.ts의 comparable) */
function comparable(text: string): string {
  return text.toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, '');
}

/**
 * @param deal 예시 질문 한 화면을 돌려주는 함수 (전구 버튼을 누를 때 보여 주는 것과 같은 목록. ChatWidget의 dealExamples나 문구 묶음의 suggestions).
 *   부를 때마다 다른 질문이 올 수 있다
 * @param raised 이 대화에서 이미 나온 질문: 방문자가 보낸 질문과, 답변 아래에 보여 주었던 질문(모델의 제안과 앞서 채운 예시 질문). 이것과 같은 질문은 고르지 않는다
 * @param count 고를 개수 (CHAT_FOLLOW_UPS.count). 0이면 고르지 않는다
 * @param random 0 이상 1 미만의 수를 돌려주는 함수. 시험할 때 정해진 순서를 넣으려고 받는다
 * @returns 고른 질문. 받은 목록 안에서의 순서를 지킨다. 쓸 만한 질문이 모자라면 count보다 적거나 비어 있다
 */
export function pickExampleFollowUps(
  deal: () => readonly string[],
  raised: readonly string[],
  count: number,
  random: () => number = Math.random
): string[] {
  const seen = new Set(raised.map(comparable));
  const picked: string[] = [];

  for (let round = 0; round < MAX_DEALS && picked.length < count; round++) {
    // 이번에 받은 것 가운데 아직 나오지 않은 질문
    const fresh: string[] = [];
    for (const question of deal()) {
      const key = comparable(question);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      fresh.push(question);
    }
    // 그 가운데 필요한 만큼을 무작위로 고른다. 한 화면의 질문은 분류마다 하나씩이라, 앞에서부터 고르면 늘 같은 분류만 나온다.
    const drop = fresh.length - (count - picked.length);
    for (let dropped = 0; dropped < drop; dropped++) fresh.splice(Math.floor(random() * fresh.length), 1);
    picked.push(...fresh);
  }
  return picked;
}
