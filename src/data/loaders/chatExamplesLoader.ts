import yaml from 'js-yaml';
import path from 'path';
import fs from 'fs/promises';

import { getProfilesUncached } from './profileLoader';
import type { ChatExampleCategory } from './types';

/**
 * 챗봇 대화창의 예시 질문을 읽는다: `src/data/chat-examples.yaml`. 서버 전용.
 *
 * 읽은 것은 `src/app/layout.tsx`가 ChatWidget에 넘긴다. 대화창은 전구 버튼으로 예시 목록을 펼치거나 그 옆의 새로고침 버튼을 누를 때마다
 * 분류마다 show개씩 무작위로 골라 보여 준다 (src/components/Chat/exampleDeck.ts). 고르는 일은 브라우저에서 한다.
 * 파일의 형식과 질문을 적는 규칙은 그 yaml의 머리말에 있다.
 *
 * 분류의 질문은 두 칸에 적는다: often(다른 질문보다 두 배 자주 보여 줄 것)과 questions(나머지). 돌려주는 값에서는
 * questions에 둘이 모두 들어 있고(often의 것이 앞), often에는 자주 보여 줄 것만 따로 들어 있다. 아래의 걸러 내기는 두 칸에 똑같이 한다.
 *
 * 한 질문에 표현을 여럿 묶어 적을 수 있다 (예: [한글 질문, 영어 질문]). 그 질문은 questions에 첫째 표현으로 한 번만 들어가고,
 * 모든 표현은 variants에 따로 들어간다. 대화창은 그 질문이 나올 차례마다 표현 하나를 골라 보여 준다. 아래의 걸러 내기는 표현 하나하나에 한다:
 * 틀린 표현만 빠지고, 남은 표현이 하나뿐이면 보통 질문이 된다.
 *
 * 여기서 걸러 내는 것. 하나가 틀렸다고 나머지까지 빠지지 않게, 틀린 것만 뺀다.
 *   - 글자가 아니거나 비어 있는 질문, MAX_QUESTION_CHARS보다 긴 질문
 *   - 앞에 이미 나온 질문 (분류가 달라도 뺀다. 한 화면에 같은 버튼이 둘 뜨면 안 된다)
 *   - member가 적혀 있는데 그 멤버가 현재 멤버 목록에 없는 질문 (좌우명을 빗댄 질문. 졸업하거나 떠나면 저절로 빠진다)
 *   - show가 0인 분류, 남은 질문이 없는 분류
 * 파일이 없거나 문법 오류로 읽히지 않으면 예외를 던진다. `index.ts`의 getChatExamples가 받아서 빈 목록으로 바꾸고,
 * 그때 대화창은 코드에 적힌 예시 질문을 보여 준다 (ChatWidget.tsx의 STRINGS.ko.suggestions).
 */

/** 질문 하나의 최대 글자 수. 버튼에 들어갈 한 줄짜리 질문이어야 하므로, 이보다 길면 yaml에서 줄이 잘못 이어 붙은 것으로 본다 */
const MAX_QUESTION_CHARS = 60;

export async function getChatExamplesUncached(): Promise<ChatExampleCategory[]> {
  const filePath = path.join(process.cwd(), 'src', 'data', 'chat-examples.yaml');
  const [yamlText, profiles] = await Promise.all([fs.readFile(filePath, 'utf8'), getProfilesUncached()]);
  const rawData = yaml.load(yamlText) as { categories?: unknown } | null;

  // 프로필 yaml의 id ("[2024.07] 백혜윤"). 예시 질문의 member와 이 값으로 맞춘다. 한글의 조합 방식이 달라도 같게 본다 (NFC).
  const memberIds = new Set(profiles.map((profile) => profile.yamlId.normalize('NFC').trim()));
  const seen = new Set<string>();
  const skipped: string[] = [];

  const categories = (Array.isArray(rawData?.categories) ? rawData.categories : []).flatMap(
    (rawCategory, index): ChatExampleCategory[] => {
      const { name, show, often, questions } = (rawCategory ?? {}) as { name?: unknown; show?: unknown; often?: unknown; questions?: unknown };

      // show: 적지 않았거나 숫자가 아니면 1. 0이면 이 분류를 쉰다.
      const count = typeof show === 'number' && Number.isFinite(show) ? Math.max(0, Math.floor(show)) : 1;
      if (count === 0) return [];

      /** 이 분류에서 표현이 둘 이상인 질문들. 목록 하나가 질문 하나의 표현들이다 (첫째가 그 질문) */
      const variants: string[][] = [];

      /** 한 칸(often이나 questions)에 적힌 것 가운데 쓸 수 있는 질문만. 칸이 없거나 비어 있으면(목록이 아니면) 빈 목록 */
      const keep = (items: unknown) =>
        (Array.isArray(items) ? items : []).flatMap((item) => {
          // 적는 방법은 세 가지다: 질문만("질문"), 같은 질문의 여러 표현(["한글 질문", "영어 질문"]),
          // 멤버를 함께 적은 것({ q: "질문", member: "[2024.07] 백혜윤" }. 이때 q에도 표현 여럿을 목록으로 적을 수 있다).
          const { q, member } = (typeof item === 'string' || Array.isArray(item) ? { q: item } : (item ?? {})) as { q?: unknown; member?: unknown };
          // 이 질문의 표현들. 틀린 표현만 빼고 남은 것을 쓴다. 첫째로 남은 표현이 이 질문을 가리키는 이름이 된다.
          const wordings: string[] = [];
          for (const raw of Array.isArray(q) ? q : [q]) {
            const wording = typeof raw === 'string' ? raw.replace(/\s+/g, ' ').trim() : '';
            if (wording && wording.length <= MAX_QUESTION_CHARS && !seen.has(wording) && !wordings.includes(wording)) wordings.push(wording);
          }
          if (wordings.length === 0) return [];
          if (member !== undefined && (typeof member !== 'string' || !memberIds.has(member.normalize('NFC').trim()))) {
            skipped.push(`"${wordings[0]}" (member: ${String(member)})`);
            return [];
          }
          wordings.forEach((wording) => seen.add(wording));
          if (wordings.length > 1) variants.push(wordings);
          return [wordings[0]];
        });
      // often을 먼저 읽는다. 같은 질문이 questions에도 적혀 있으면 "앞에 이미 나온 질문"으로 걸러져, 자주 보여 줄 질문으로 한 번만 남는다.
      const keptOften = keep(often);
      const kept = [...keptOften, ...keep(questions)];
      if (kept.length === 0) return [];

      return [
        {
          name: typeof name === 'string' && name.trim() ? name.trim() : `분류 ${index + 1}`,
          show: count,
          questions: kept,
          often: keptOften,
          // 표현이 여럿인 질문이 없는 분류에는 이 칸을 두지 않는다 (브라우저로 넘기는 분량을 늘리지 않는다).
          ...(variants.length > 0 ? { variants } : {}),
        },
      ];
    },
  );

  if (skipped.length > 0) {
    console.warn(`chat-examples.yaml: 현재 멤버 목록에 없는 member의 질문 ${skipped.length}개를 뺐습니다: ${skipped.join(', ')}`);
  }
  return categories;
}
