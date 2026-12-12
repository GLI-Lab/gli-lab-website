import { koreaDay } from '@/lib/chat/contract';
import {
  conversationKeyOf,
  DATASET_LABEL,
  RATING_LABEL,
  SOURCE_LABEL,
  STATUS_LABEL,
  type ChatDataset,
  type ChatLogEntry,
  type ChatRating,
} from '@/lib/chatAdminShared';

/**
 * 대화 기록을 글 한 편(Markdown)으로 만든다. 관리자 챗봇 화면의 "추출" 버튼들이 내려받는 파일의 내용이다.
 * 버튼은 셋이고 형식은 같다: 남아 있는 기록 전부, 지금 펼친 날짜, 대화 하나. 넘겨받은 기록이 무엇이냐만 다르다.
 * 서버 전용 모듈을 쓰지 않는 순수한 함수라서 서버와 브라우저 양쪽에서 부른다: 전부는 서버 액션이 기록을 읽어서 만들고,
 * 날짜와 대화는 화면에 이미 있는 기록으로 브라우저가 만든다 (Redis 명령이 들지 않는다).
 *
 * LLM에 통째로 넣어 챗봇의 답변을 검토받는 데 쓰려고 만든 형식이다. 관리자 화면의 "검토"도 같은 글을 모델에 보낸다
 * (`src/lib/chatReview.ts`). 그래서 여기에 넣는 것이 곧 모델 API로 나가는 것이다.
 *   - 맨 위에 요약(기간, 건수, 질문을 보낸 방법, 실패, 평가, 모델)과 읽는 법이 있어서, 파일만 넣어도 무엇인지 알 수 있다.
 *   - 날짜 → 대화 → 질문과 답변 순이고, 시간순이다 (오래된 것이 앞). 자정을 넘긴 대화는 시작한 날짜에 통째로 둔다.
 *   - 질문마다 번호가 붙는다 ("질문 8"). 파일의 처음부터 끝까지 이어서 세고, 날짜나 대화가 바뀌어도 다시 1부터 세지 않는다.
 *     검토하는 모델이 질문을 옮겨 적지 않고 이 번호로만 가리키게 하려고 붙인다 (검토 글이 짧아진다).
 *     번호가 가리키는 기록은 ChatExport.order에 있다.
 *   - 질문 머리의 괄호에 시각, 보고 있던 페이지, 질문을 보낸 방법(직접 입력, 예시 질문, 후속 질문)을 적는다.
 *     보낸 방법은 관리자 화면이 질문 옆에 붙이는 표시와 같은 값이고 같은 이름이다 (SOURCE_LABEL). 그 값이 없는 기록에는 적지 않는다.
 *     챗봇이 스스로 제안한 질문(후속 질문)이나 사이트가 보여 준 질문(예시 질문)에 제대로 답했는지를 가려 볼 수 있게 넣는다.
 *   - 답변이 정상으로 끝나지 않았거나 방문자가 평가를 남겼으면 답변 머리에 대괄호로 적는다.
 *
 * 넣지 않는 것: 방문자 해시와 위치(IP에서 나온 값), 기록 id, 응답 시간. 답변을 검토하는 데 필요하지 않고,
 * 파일이 사이트 밖(LLM 서비스)으로 나가기 때문이다. 방문자는 이 파일 안에서만 통하는 번호로 적는다.
 */

export interface ChatExport {
  /**
   * 내려받을 파일 이름. 기록의 기간을 적는다: "gli-chatbot-production-2026-11-06_2026-12-05.md".
   * 하루치면 날짜 하나만 ("…-2026-12-05.md"), 대화가 하나뿐이면 시작 시각까지 적는다 ("…-2026-12-05-114501.md").
   */
  filename: string;
  text: string;
  conversations: number;
  questions: number;
  /** 글에 적힌 순서대로의 기록. order[0]이 "질문 1"이다 */
  order: ChatLogEntry[];
}

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
const pad = (value: number) => String(value).padStart(2, '0');

/** 시각을 한국 시간으로 "08:59:07"처럼 적는다 */
function clock(at: number): string {
  const kst = new Date(at + KST_OFFSET_MS);
  return `${pad(kst.getUTCHours())}:${pad(kst.getUTCMinutes())}:${pad(kst.getUTCSeconds())}`;
}

/** 날짜("2026-11-30")에 요일을 붙인다: "2026-11-30 (월)" */
const withWeekday = (day: string) => `${day} (${WEEKDAYS[new Date(`${day}T00:00:00Z`).getUTCDay()]})`;

/**
 * "모델 호출 실패 2건, 중단됨 1건"처럼 적는다. 하나도 없으면 "없음".
 * @param labels 이름표. 적는 순서도 여기서 정한다 (기록에 나온 순서와 상관없이 늘 같다)
 */
function tally(counts: Map<string, number>, labels: Record<string, string>): string {
  const parts = Object.entries(labels).flatMap(([key, label]) => (counts.has(key) ? [`${label} ${counts.get(key)}건`] : []));
  return parts.length > 0 ? parts.join(', ') : '없음';
}

const bump = (counts: Map<string, number>, key: string) => counts.set(key, (counts.get(key) ?? 0) + 1);

/** 답변 머리에 붙는 대괄호들: 정상으로 끝나지 않은 사정과 방문자의 평가 */
function answerMarks(entry: ChatLogEntry, rating: ChatRating | undefined): string {
  const marks: string[] = [];
  if (entry.status !== 'ok') {
    const detail =
      entry.status === 'upstream_error' && entry.upstream != null
        ? entry.upstream === 0
          ? ' (연결 실패)'
          : ` (HTTP ${entry.upstream})`
        : '';
    marks.push(`[${STATUS_LABEL[entry.status]}${detail}]`);
  }
  if (rating) marks.push(`[평가: ${RATING_LABEL[rating]}]`);
  return marks.length > 0 ? ` ${marks.join(' ')}` : '';
}

/** 요약에서 보낸 방법이 없는 기록을 세는 이름 (이 표시를 남기기 전의 기록, 대화창을 거치지 않은 요청) */
const UNKNOWN_SOURCE = 'unknown';
const SOURCE_TALLY_LABEL: Record<string, string> = { ...SOURCE_LABEL, [UNKNOWN_SOURCE]: '알 수 없음' };

/** 질문 머리의 괄호: 시각, 보고 있던 페이지, 질문을 보낸 방법. 모르는 것은 빼고 적는다 */
function questionMarks(entry: ChatLogEntry): string {
  return [clock(entry.at), entry.page && `페이지 ${entry.page}`, entry.source && SOURCE_LABEL[entry.source]].filter(Boolean).join(' · ');
}

/**
 * @param entries 내보낼 기록 전부. 순서는 상관없다
 * @param ratings 기록 id → 방문자의 평가
 * @param exportedAt 내보내는 시각 (ms)
 */
export function buildChatExport(
  dataset: ChatDataset,
  entries: ChatLogEntry[],
  ratings: Record<string, ChatRating>,
  exportedAt: number
): ChatExport {
  const sorted = [...entries].sort((a, b) => a.at - b.at || a.id.localeCompare(b.id));

  // 대화로 묶는다. 관리자 화면과 같은 기준이고(conversationKeyOf), 여기서는 날짜를 가리지 않고 묶는다.
  const byKey = new Map<string, ChatLogEntry[]>();
  for (const entry of sorted) {
    const key = conversationKeyOf(entry);
    byKey.set(key, [...(byKey.get(key) ?? []), entry]);
  }
  // 기록이 시간순이라, 대화도 첫 질문의 시간순으로 들어 있다.
  const conversations = [...byKey.values()];

  const visitorNumbers = new Map<string, number>();
  const visitorNumber = (visitor: string) => {
    if (!visitorNumbers.has(visitor)) visitorNumbers.set(visitor, visitorNumbers.size + 1);
    return visitorNumbers.get(visitor);
  };
  for (const conversation of conversations) visitorNumber(conversation[0].visitor);

  const sources = new Map<string, number>();
  const unfinished = new Map<string, number>();
  const rated = new Map<string, number>();
  const models = new Map<string, number>();
  for (const entry of sorted) {
    // 세 값 밖의 것이 들어 있어도(있을 수 없는 일이지만) 건수가 맞도록 "알 수 없음"으로 센다
    bump(sources, entry.source && SOURCE_LABEL[entry.source] ? entry.source : UNKNOWN_SOURCE);
    if (entry.status !== 'ok') bump(unfinished, entry.status);
    const rating = ratings[entry.id];
    if (rating) bump(rated, rating);
    if (entry.model) bump(models, entry.model);
  }

  const firstDay = sorted.length > 0 ? koreaDay(sorted[0].at) : koreaDay(exportedAt);
  const lastDay = sorted.length > 0 ? koreaDay(sorted[sorted.length - 1].at) : firstDay;

  const lines: string[] = [
    `# GLI Lab 웹사이트 챗봇의 대화 기록 (${DATASET_LABEL[dataset]} 데이터)`,
    '',
    `- 내보낸 때: ${koreaDay(exportedAt)} ${clock(exportedAt).slice(0, 5)} (한국 시간. 아래의 날짜와 시각도 모두 한국 시간이다)`,
    firstDay === lastDay ? `- 날짜: ${firstDay}` : `- 기간: ${firstDay} ~ ${lastDay}`,
    `- 대화 ${conversations.length}개, 질문 ${sorted.length}건, 방문자 ${visitorNumbers.size}명`,
    `- 질문을 보낸 방법: ${tally(sources, SOURCE_TALLY_LABEL)}`,
    `- 정상으로 끝나지 않은 답변: ${tally(unfinished, STATUS_LABEL)}`,
    `- 방문자 평가: ${tally(rated, RATING_LABEL)}`,
    `- 답변 모델: ${models.size > 0 ? [...models].map(([model, count]) => `${model} (${count}건)`).join(', ') : '알 수 없음'}`,
    '',
    '읽는 법:',
    '',
    '- 대화 하나는 방문자 한 명이 대화창에서 이어서 한 질문들이다. 챗봇은 같은 대화의 앞 질문과 답변을 함께 받아서 답한다.',
    '- "방문자 3"의 번호는 이 파일 안에서만 쓰는 번호다. 번호가 같으면 같은 방문자(같은 IP)다.',
    '- "질문 8"의 번호는 이 파일 안에서만 쓰는 번호다. 날짜나 대화가 바뀌어도 처음부터 끝까지 이어서 센다.',
    '- "페이지"는 질문할 때 방문자가 보고 있던 사이트 경로다.',
    `- 질문 머리의 "${SOURCE_LABEL.typed}", "${SOURCE_LABEL.example}", "${SOURCE_LABEL.followUp}"은 방문자가 그 질문을 어떻게 보냈는지다. "${SOURCE_LABEL.typed}"은 방문자가 입력칸에 직접 적은 질문이다. "${SOURCE_LABEL.example}"은 대화창이 보여 주는 예시 질문 가운데 하나를 누른 것이고, 그 예시는 사이트 운영자가 적어 둔 것이다. "${SOURCE_LABEL.followUp}"은 챗봇이 앞 답변 뒤에 제안한 질문 버튼을 누른 것이라, 챗봇이 스스로 권한 질문이다. 아무것도 적혀 있지 않으면 알 수 없는 것이다 (이 표시를 남기기 전의 기록, 대화창을 거치지 않은 요청).`,
    `- 답변 머리의 대괄호는 그 답변에 일어난 일이다: [${STATUS_LABEL.upstream_error}], [${STATUS_LABEL.timeout}], [${STATUS_LABEL.empty}]은 답변을 만들지 못한 것이고, [${STATUS_LABEL.stopped}]은 방문자가 답변을 멈춘 것이다. [평가: ${RATING_LABEL.up}], [평가: ${RATING_LABEL.down}]은 방문자가 그 답변에 누른 평가다.`,
    '',
    '---',
  ];

  /** 글에 적은 순서대로의 기록. 질문의 번호는 여기서의 순서다 */
  const order: ChatLogEntry[] = [];
  let day = '';
  conversations.forEach((conversation, index) => {
    const first = conversation[0];
    const last = conversation[conversation.length - 1];
    const startDay = koreaDay(first.at);
    if (startDay !== day) {
      day = startDay;
      lines.push('', `## ${withWeekday(day)}`);
    }

    // 자정을 넘긴 대화면 끝 시각에 날짜를 붙인다
    const endDay = koreaDay(last.at);
    const span =
      conversation.length === 1 ? clock(first.at) : `${clock(first.at)} ~ ${endDay === startDay ? '' : `${endDay} `}${clock(last.at)}`;
    lines.push(
      '',
      `### 대화 ${index + 1} · 방문자 ${visitorNumber(first.visitor)} · ${span} · 질문 ${conversation.length}개${
        first.conversation ? '' : ' · 대화창 밖에서 온 요청'
      }`
    );

    for (const entry of conversation) {
      order.push(entry);
      lines.push(
        '',
        `**질문 ${order.length}** (${questionMarks(entry)})`,
        '',
        entry.question.trim() || '(내용 없음)',
        '',
        `**답변**${answerMarks(entry, ratings[entry.id])}`,
        '',
        entry.answer.trim() || '(답변 없음)'
      );
    }
  });

  const period = firstDay === lastDay ? firstDay : `${firstDay}_${lastDay}`;
  const startClock = conversations.length === 1 ? `-${clock(conversations[0][0].at).replaceAll(':', '')}` : '';

  return {
    filename: `gli-chatbot-${dataset}-${period}${startClock}.md`,
    text: `${lines.join('\n')}\n`,
    conversations: conversations.length,
    questions: sorted.length,
    order,
  };
}

/** 내보낸 뒤 화면에 띄우는 알림 */
export const exportNotice = (file: ChatExport) =>
  `대화 ${file.conversations.toLocaleString('en-US')}개(질문 ${file.questions.toLocaleString('en-US')}건)를 ${file.filename} 파일로 내보냈습니다.`;
