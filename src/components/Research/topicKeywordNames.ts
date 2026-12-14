/**
 * 연구 키워드 12가지의 id와 이름. 설명 글과 그림은 topicKeywords.ts에 있고, 거기의 name은 이 목록에서 가져온다 (이름을 두 곳에 적지 않는다).
 *
 * 따로 둔 까닭: 대화창(src/components/Chat/LinkedText.tsx)이 챗봇 답변 속의 키워드 주소(/research/topics/#jepa)를 칩으로 그릴 때 이름만 쓴다.
 * 대화창은 모든 페이지에 실리므로, 설명 글 전체(약 1만 자)가 든 topicKeywords.ts를 대화창이 가져오지 않게 한다.
 *
 * id는 주소 끝에 붙는 이름이다 (/research/topics/#jepa, 메인 페이지에서는 /#jepa).
 * 키워드를 더하거나 빼거나 id를 바꾸면 함께 고칠 곳:
 *   - topicKeywords.ts (설명 글과 그림)
 *   - 두 페이지의 키워드 링크: src/app/research/topics/page.tsx의 KeywordLink, src/app/page.tsx의 RESEARCH_TOPIC_GROUPS(explained)
 *   - src/data/chat.yaml의 "Keywords (연구 키워드) 12가지": 키워드마다 있는 page 줄(/research/topics/#id)이 이 id와 같아야 챗봇의 링크가 그 창을 연다
 */
export const TOPIC_KEYWORD_NAMES = {
    kgfm: "Knowledge Graph Foundation Model (KGFM)",
    pfn: "Prior-Fitted Networks (PFN)",
    jepa: "Joint Embedding Predictive Architecture (JEPA)",
    ttt: "Test-Time Training (TTT)",
    opd: "On-Policy Distillation (OPD)",
    "neuro-symbolic-reasoning": "Neuro-Symbolic Reasoning",
    "latent-reasoning": "Latent Reasoning",
    "self-evolving-agents": "Self-Evolving Agents",
    dfm: "Discrete Flow Matching (DFM)",
    "graph-tokenization": "Graph Tokenization",
    "graphrag-agentic-rag": "GraphRAG & Agentic RAG",
    "agentic-memory": "Agentic Memory",
} as const;

export type TopicKeywordId = keyof typeof TOPIC_KEYWORD_NAMES;

/** 글자가 키워드 id인지 */
export function isTopicKeywordId(id: string): id is TopicKeywordId {
    // Object.hasOwn 대신 이 꼴을 쓴다: 대화창은 모든 페이지에서 돌고, 오래된 Safari(15.4 이전)에는 Object.hasOwn이 없다.
    return Object.prototype.hasOwnProperty.call(TOPIC_KEYWORD_NAMES, id);
}

/**
 * 좁은 자리(대화창의 링크 칩)에 적는 짧은 이름: 이름 끝의 괄호에 약어가 있으면 그 약어(JEPA), 없으면 이름 그대로(Latent Reasoning).
 * 칩은 그 키워드를 풀어 설명한 답변 옆에 놓이므로 약어만 적어도 무엇인지 알 수 있고, 전체 이름은 휴대폰의 말풍선에서 잘린다.
 */
export function shortTopicKeywordName(id: TopicKeywordId): string {
    const name: string = TOPIC_KEYWORD_NAMES[id];
    return /\(([^()]+)\)$/.exec(name)?.[1] ?? name;
}
