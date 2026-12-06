import type { ChatExampleCategory } from '@/data/loaders/types';

/** 예시 질문을 나눠 주는 패 (createExampleDeck이 만든다) */
export interface ExampleDeck {
  /** 이번에 보여 줄 질문들. 분류 순서대로, 분류마다 show개씩 (질문 수가 그보다 적은 분류는 있는 만큼) */
  deal: () => string[];
}

/**
 * 예시 질문을 나눠 주는 패. 대화창이 예시 목록을 펼칠 때와 새로고침 버튼을 누를 때 deal()을 불러 이번에 보여 줄 질문들을 받는다.
 *
 * 분류마다 질문을 섞어 쌓아 두고, 부를 때마다 위에서 show장씩 뽑아 분류 순서대로 돌려준다.
 * 쌓아 둔 것이 떨어지면 그 분류의 질문을 다시 섞어 쌓는다. 그래서 한 분류의 질문은 모두 한 번씩 나온 뒤에야 다시 나온다
 * (부를 때마다 처음부터 무작위로 고르면, 질문이 14개인 분류에서 같은 질문이 연달아 나오는 일이 14번에 한 번꼴로 생긴다).
 * 다시 쌓을 때는 바로 앞에 보여 준 질문과 이번에 이미 뽑은 질문을 맨 뒤로 보낸다. 그래서 한 번에 뽑은 것끼리 겹치지 않고,
 * 한 번에 쌓는 질문 수가 show의 두 배 이상인 분류에서는 연달아 펼친 두 화면에 같은 질문이 나오지 않는다 (show가 1이면 둘 이상일 때).
 *
 * 자주 보여 줄 질문 (분류의 often): 다른 질문의 두 배로 나온다. 그런 질문이 있는 분류는 한 바퀴를 두 묶음으로 나누어 쌓는다.
 * often의 질문은 두 묶음에 모두 넣고, 나머지 질문은 섞어서 반씩 나눠 넣는다. 그래서 한 바퀴(두 묶음)에 often의 질문은 두 번,
 * 나머지는 한 번 나온다. 같은 질문의 두 번은 서로 다른 묶음에 있으므로 평균 반 바퀴쯤 떨어져 나오고, 위의 규칙대로
 * 연달아 펼친 두 화면에 함께 나오지는 않는다. often이 없는 분류는 한 바퀴가 한 묶음이고 모든 질문이 한 번씩 나온다.
 *
 * 표현이 여럿인 질문 (분류의 variants. 예: 한글 표현과 영어 표현): 쌓고 뽑을 때는 질문 하나로 치고, 뽑힌 뒤에 표현 가운데 하나를
 * 무작위로 골라 보여 준다. 그래서 나오는 횟수는 표현이 하나인 질문과 같고, 표현들은 돌아가며 나온다.
 *
 * 무작위로 섞는 일은 처음 deal()을 부를 때 한다. 만들 때는 아무것도 고르지 않으므로 화면을 그리는 도중에 만들어도 된다.
 * deal()은 부를 때마다 결과가 다르므로 버튼을 누른 때처럼 사건을 처리하는 곳에서만 부른다 (그리는 도중에 부르지 않는다).
 *
 * @param categories `chat-examples.yaml`에서 읽은 분류들 (getChatExamples). 비어 있으면 deal()은 빈 목록을 돌려준다.
 * @param random 0 이상 1 미만의 수를 돌려주는 함수. 시험할 때 정해진 순서를 넣으려고 받는다.
 */
export function createExampleDeck(categories: readonly ChatExampleCategory[], random: () => number = Math.random): ExampleDeck {
  // 분류마다 하나씩. queue는 쌓아 둔 질문들이고 끝에서부터 뽑는다. lastDealt는 바로 앞에 보여 준 질문들이다.
  const piles = categories.map((category) => {
    const marked = new Set(category.often ?? []);
    return {
      category,
      /** 자주 보여 줄 질문과 나머지. often에 적혀 있어도 questions에 없는 것은 쓰지 않는다 */
      often: category.questions.filter((question) => marked.has(question)),
      regular: category.questions.filter((question) => !marked.has(question)),
      queue: [] as string[],
      /** 이번 바퀴의 둘째 묶음에 넣으려고 남겨 둔 나머지 질문. 첫째 묶음을 쌓을 차례이면 null (often이 있는 분류에서만 쓴다) */
      secondHalf: null as string[] | null,
      lastDealt: [] as string[],
      /** 표현이 여럿인 질문 → 그 표현들 (분류의 variants). 여기에 없는 질문은 적힌 그대로 보여 준다 */
      wordings: new Map((category.variants ?? []).map((wordings) => [wordings[0], wordings] as const)),
    };
  });
  type Pile = (typeof piles)[number];

  /** 다음에 쌓을 묶음 (섞인 순서) */
  const nextRound = (pile: Pile): string[] => {
    // 자주 보여 줄 질문이 없으면 (또는 모든 질문이 그런 질문이면) 구분할 것이 없다: 한 묶음에 모든 질문을 한 번씩.
    if (pile.often.length === 0 || pile.regular.length === 0) return shuffle(pile.category.questions, random);
    if (pile.secondHalf === null) {
      const regular = shuffle(pile.regular, random);
      const half = Math.ceil(regular.length / 2);
      pile.secondHalf = regular.slice(half);
      return shuffle([...pile.often, ...regular.slice(0, half)], random);
    }
    const round = shuffle([...pile.often, ...pile.secondHalf], random);
    pile.secondHalf = null;
    return round;
  };

  return {
    deal() {
      return piles.flatMap((pile) => {
        const { questions, show } = pile.category;
        const picked: string[] = [];
        while (picked.length < Math.min(show, questions.length)) {
          if (pile.queue.length === 0) {
            // 다시 쌓는다. 끝에서부터 뽑으므로 나중에 나와야 할 것을 앞에 둔다: 맨 앞에 이번에 이미 뽑은 것(다음 화면에도 나오면 안 된다),
            // 그다음에 바로 앞 화면에서 보여 준 것, 나머지는 섞인 순서 그대로. (sort는 순위가 같은 것끼리의 순서를 바꾸지 않는다.)
            const turn = (question: string) => (picked.includes(question) ? 0 : pile.lastDealt.includes(question) ? 1 : 2);
            pile.queue = nextRound(pile).sort((a, b) => turn(a) - turn(b));
          }
          const question = pile.queue.pop() as string;
          // 이번에 이미 뽑은 것이 다시 나왔을 때를 막는다 (한 번에 여러 개를 뽑는데 쌓은 것이 그만큼 안 될 때, 자주 보여 줄 질문이 두 묶음에 걸쳐 나올 때).
          if (!picked.includes(question)) picked.push(question);
        }
        pile.lastDealt = picked;
        // 표현이 여럿인 질문은 이번에 보여 줄 표현을 하나 고른다. 위에서 겹침을 막을 때는 표현이 아니라 질문으로 따지므로,
        // 같은 질문의 두 표현이 한 화면이나 연달아 펼친 두 화면에 함께 나오지 않는다. 표현이 하나인 질문에는 무작위 수를 쓰지 않는다.
        return picked.map((question) => {
          const wordings = pile.wordings.get(question);
          return wordings && wordings.length > 1 ? wordings[Math.floor(random() * wordings.length)] : question;
        });
      });
    },
  };
}

/** 순서를 무작위로 섞은 새 배열 (Fisher-Yates). 받은 배열은 바꾸지 않는다 */
function shuffle<T>(items: readonly T[], random: () => number): T[] {
  const shuffled = [...items];
  for (let index = shuffled.length - 1; index > 0; index--) {
    const other = Math.floor(random() * (index + 1));
    [shuffled[index], shuffled[other]] = [shuffled[other], shuffled[index]];
  }
  return shuffled;
}
