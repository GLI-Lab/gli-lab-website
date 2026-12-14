/**
 * 연구 키워드 12가지. Topics 페이지와 메인 페이지의 Approaches 카드에서 키워드를 누르면 뜨는 설명 창(TopicKeywordDialog.tsx)이 이 목록을 보여 준다.
 *
 * - id: 주소 끝에 붙는 이름이다 (/research/topics/#jepa, 메인 페이지에서는 /#jepa). 두 페이지의 키워드 링크가 이 id로 창을 연다:
 *   src/app/research/topics/page.tsx의 KeywordLink, src/app/page.tsx의 RESEARCH_TOPIC_GROUPS(explained). 바꾸면 두 페이지의 링크도 함께 바꾼다.
 * - core: 그 키워드로 얻으려는 능력을 한 줄로 적은 것 (교수님 글의 "핵심"). general: 일반적인 뜻 ("개념"). lab: 연구실에서 그것을 어떻게 활용하는지 ("GLI 연구").
 *   2026-12-13에 교수님이 고쳐 준 글 그대로이고, 문장 끝만 "~임 / ~함"에서 "~입니다 / ~합니다"로 바꿨다.
 *   같은 글이 src/data/chat.yaml의 "Keywords (연구 키워드) 12가지"에도 있다 (거기는 문장 끝이 "~임 / ~함"이고, 순서는 교수님 글의 순서다). 고칠 때는 두 곳을 함께 고친다.
 * - conceptFigure, labFigure: 키워드마다 그림이 두 장이다. 개념 그림(그 방법이 어떻게 작동하는지)과 GLI 연구 그림(연구실이 그것을 어떻게 쓰는지).
 *   교수님이 만든 "핵심 주제 그림" 모음(연구주제_261213)의 svg_outlined 폴더에 있는 SVG를 그대로 옮긴 것이다 (2026-12-14):
 *   svg_outlined/concept/02_JEPA.svg → public/images/topic/keywords/jepa-concept.svg, svg_outlined/gli/02_JEPA.svg → jepa-gli.svg.
 *   글자가 도형으로 바뀌어 있어서 방문자 컴퓨터에 글꼴이 없어도 같게 보인다. 옅은 바탕과 둥근 테두리도 그림 안에 그려져 있다.
 *   폭은 모두 760이고 높이는 그림마다 다르다 (SVG 파일 첫 줄의 height). 그림을 바꿔 넣으면 아래의 높이도 맞춘다.
 *   그림은 여기서 고치지 않는다: 그 모음의 build.py를 고쳐 다시 만든 뒤 옮긴다 (그림 속 글이 이 파일의 문장을 따르므로, 문장을 고치면 그림도 다시 만든다).
 *   배포한 뒤에 그림을 고칠 때는 파일 이름을 바꾼다: 배포된 사이트는 /images/ 아래 파일을 브라우저에 1년 동안 그대로 두게 한다 (next.config.ts의 headers).
 * - 순서는 두 페이지의 카드에 적힌 순서다 (Graph Intelligence 4, Language Intelligence 4, Graph-Language Fusion 4). 창의 이전·다음 버튼이 이 순서로 넘긴다.
 * - 이름(name)은 창의 제목이다. 카드에 적힌 낱말과 다를 수 있다 (카드의 "Graph and KG Foundation Models", 메인 페이지의 "뉴로심볼릭 추론").
 *   이름은 topicKeywordNames.ts에 있다 (대화창의 링크 칩도 그 목록을 쓴다). id를 더하거나 바꾸면 거기도 고친다.
 */
import { TOPIC_KEYWORD_NAMES, type TopicKeywordId } from "./topicKeywordNames";

export type TopicKeyword = {
    id: TopicKeywordId;
    name: string;
    core: string;
    general: string;
    lab: string;
    conceptFigure: TopicKeywordFigure;
    labFigure: TopicKeywordFigure;
};

/** 그림 한 장: 주소와 크기 (SVG의 width, height) */
export type TopicKeywordFigure = { src: string; width: number; height: number };

/** public/images/topic/keywords/ 아래의 그림. 폭은 모두 760이다 */
const figure = (file: string, height: number): TopicKeywordFigure => ({ src: `/images/topic/keywords/${file}.svg`, width: 760, height });

export const TOPIC_KEYWORDS: TopicKeyword[] = [
    {
        id: "kgfm",
        name: TOPIC_KEYWORD_NAMES["kgfm"],
        core: "처음 보는 지식그래프에서도 관계를 추론하는 능력",
        general: "특정 지식그래프의 엔티티와 관계에 종속된 표현을 학습하는 기존 방식과 달리, 서로 다른 지식그래프에서 공통으로 나타나는 구조적·의미적 관계 패턴을 학습하여 처음 보는 지식그래프와 새로운 엔티티 및 관계에도 일반화할 수 있는 범용 파운데이션 모델을 개발하기 위한 연구 방향입니다.",
        lab: "도메인마다 엔티티와 관계의 종류가 다르고 새로운 지식이 계속 추가되는 환경에서, 그래프별 재학습을 최소화하면서 링크 예측과 지식그래프 완성·검증을 수행하는 범용 모델을 개발하고, GraphRAG와 지식그래프 질의응답의 추론 기반으로 활용합니다.",
        conceptFigure: figure("kgfm-concept", 434),
        labFigure: figure("kgfm-gli", 382),
    },
    {
        id: "pfn",
        name: TOPIC_KEYWORD_NAMES["pfn"],
        core: "재학습 없이 새로운 데이터셋을 문맥 기반으로 예측하는 능력",
        general: "다양한 데이터 생성 과정을 사전분포로 정의하고, 이로부터 생성한 합성 데이터셋을 활용하여 베이지안 사후 예측분포를 근사하도록 사전학습하는 범용 학습 패러다임입니다. 새로운 데이터셋에서도 별도의 파라미터 업데이트 없이 주어진 문맥을 바탕으로 예측할 수 있습니다.",
        lab: "그래프의 구조적·시간적 특성과 다양한 지식 및 추론 패턴을 반영한 합성 데이터를 생성하고, 이를 기반으로 새로운 데이터와 학습 문제에 일반화할 수 있는 파운데이션 모델을 개발하여 그래프 예측, 라벨이 부족한 이상탐지, 언어모델의 지식·규칙 기반 추론 등에 활용합니다.",
        conceptFigure: figure("pfn-concept", 404),
        labFigure: figure("pfn-gli", 422),
    },
    {
        id: "jepa",
        name: TOPIC_KEYWORD_NAMES["jepa"],
        core: "잠재 표현 예측을 통해 데이터의 의미와 변화 원리를 학습하는 능력",
        general: "원본 데이터를 직접 복원하는 대신, 관측된 정보로부터 가려진 부분이나 미래 상태의 잠재 표현을 예측하는 자기지도학습 방법론으로, 데이터의 핵심 의미와 변화의 원리를 학습하여 미래 예측과 계획을 지원하는 World Model의 기반이 됩니다.",
        lab: "그래프와 지식그래프의 구조 및 미래 상태를 잠재 표현 공간에서 예측하도록 학습함으로써, 관계가 형성되고 변화하는 원리를 파악하고, 동적 그래프 예측과 사용자 행동 모델링에 활용합니다.",
        conceptFigure: figure("jepa-concept", 326),
        labFigure: figure("jepa-gli", 396),
    },
    {
        id: "ttt",
        name: TOPIC_KEYWORD_NAMES["ttt"],
        core: "추론 시점에 새로운 환경에 적응하는 능력",
        general: "사전학습 이후 모델을 고정하는 기존 방식과 달리, 추론 시점에 입력되는 데이터로부터 추가적인 학습 신호를 얻어 모델의 파라미터나 학습 가능한 내부 상태를 갱신함으로써, 새로운 데이터와 변화하는 환경에 적응하는 학습 패러다임입니다.",
        lab: "시간에 따라 변하는 그래프 구조와 관계, 새롭게 등장하는 이상 패턴, 달라지는 사용자 선호에 대응하기 위해, 그래프 및 언어 파운데이션 모델이 별도의 대규모 재학습 없이 추론 과정에서 새로운 환경에 적응하도록 하는 데 활용합니다.",
        conceptFigure: figure("ttt-concept", 404),
        labFigure: figure("ttt-gli", 342),
    },
    {
        id: "opd",
        name: TOPIC_KEYWORD_NAMES["opd"],
        core: "자신의 추론 과정에서 교사 모델에게 배우는 능력",
        general: "교사 모델이 미리 생성한 정적인 학습 데이터를 모방하는 기존 지식 증류 방식과 달리, 학생 모델이 직접 생성한 응답이나 추론 경로에 대해 교사 모델의 학습 신호를 제공함으로써, 학습과 추론 간의 분포 차이를 줄이고 지식과 추론 능력을 효과적으로 전이하는 지식 증류 방법론입니다.",
        lab: "학생 모델이 직접 수행한 그래프 탐색·검색·추론 과정에 교사 모델의 지식과 평가 신호를 제공하여, 실제 추론 과정에서 발생하는 오류를 줄이고, 경량 그래프 모델과 언어모델의 추론 능력 및 일반화 성능을 향상하는 데 활용합니다.",
        conceptFigure: figure("opd-concept", 470),
        labFigure: figure("opd-gli", 356),
    },
    {
        id: "neuro-symbolic-reasoning",
        name: TOPIC_KEYWORD_NAMES["neuro-symbolic-reasoning"],
        core: "지식과 논리 규칙을 바탕으로 일관된 추론을 수행하는 능력",
        general: "데이터로부터 복잡한 패턴을 학습하는 신경망과 명시적인 지식 및 논리 규칙을 다루는 기호적 추론을 결합함으로써, 신경망의 유연한 학습 능력과 기호 추론의 논리적 엄밀성·일관성·해석 가능성을 함께 확보하기 위한 연구 방향입니다.",
        lab: "지식그래프의 사실과 논리 규칙을 그래프 모델과 언어모델의 학습 및 추론 과정에 결합하여, 새로운 지식을 도출하고 추론 결과가 규칙에 부합하는지 검증하며, 지식그래프 질의응답과 LLM 에이전트의 논리적 일관성과 신뢰성을 높이는 데 활용합니다.",
        conceptFigure: figure("neuro-symbolic-reasoning-concept", 488),
        labFigure: figure("neuro-symbolic-reasoning-gli", 472),
    },
    {
        id: "latent-reasoning",
        name: TOPIC_KEYWORD_NAMES["latent-reasoning"],
        core: "잠재 공간에서 복잡한 추론을 효율적으로 수행하는 능력",
        general: "중간 추론 과정을 자연어로 표현하는 Chain-of-Thought 방식과 달리, 모델 내부의 잠재 표현 공간에서 직접 다단계 추론을 수행함으로써, 언어 표현의 제약을 줄이고 더욱 효율적이고 유연한 추론 능력을 구현하기 위한 연구 방향입니다.",
        lab: "그래프의 관계 구조를 바탕으로 잠재 표현 공간에서 다중 홉 추론을 수행하도록 학습하여, 긴 자연어 추론에 드는 계산 비용을 줄이고, 지식그래프 질의응답과 GraphRAG의 복잡한 관계 추론 능력을 높이는 데 활용합니다.",
        conceptFigure: figure("latent-reasoning-concept", 400),
        labFigure: figure("latent-reasoning-gli", 468),
    },
    {
        id: "self-evolving-agents",
        name: TOPIC_KEYWORD_NAMES["self-evolving-agents"],
        core: "경험을 통해 문제 해결 전략을 스스로 개선하는 능력",
        general: "고정된 지식과 행동 전략을 사용하는 기존 에이전트와 달리, 환경과의 상호작용에서 얻은 경험과 피드백을 바탕으로 자신의 지식, 기억, 기술 및 문제 해결 전략을 지속적으로 개선하는 자율 지능 연구 방향입니다.",
        lab: "에이전트가 자신의 추론 및 실행 결과를 평가하고, 성공·실패 경험으로부터 효과적인 그래프 탐색·검색·추론 전략을 스스로 학습하도록 하여, 지식그래프 질의응답, GraphRAG 및 추천 에이전트의 문제 해결 능력을 지속적으로 발전시키는 데 활용합니다.",
        conceptFigure: figure("self-evolving-agents-concept", 440),
        labFigure: figure("self-evolving-agents-gli", 380),
    },
    {
        id: "dfm",
        name: TOPIC_KEYWORD_NAMES["dfm"],
        core: "복잡한 이산 구조를 생성하는 능력",
        general: "초기 확률분포에서 목표 데이터 분포로 이어지는 이산 상태 간의 확률적 전이 과정을 학습하는 생성 모델링 방법론으로, 그래프, 텍스트, 분자와 같은 이산적인 데이터를 생성할 때 순차적인 토큰 생성의 제약을 줄이고 전체 구조를 효과적으로 생성하는 데 활용됩니다.",
        lab: "그래프와 텍스트의 구조적·의미적 관계를 반영하는 생성 모델을 개발하여, 지식그래프 및 서브그래프 생성, Text-to-Graph, 자연어 기반 그래프 질의 생성에 적용하고, 생성형 추천에서 사용자 선호에 맞는 아이템의 Semantic ID를 생성하는 데 활용합니다.",
        conceptFigure: figure("dfm-concept", 452),
        labFigure: figure("dfm-gli", 464),
    },
    {
        id: "graph-tokenization",
        name: TOPIC_KEYWORD_NAMES["graph-tokenization"],
        core: "그래프의 구조와 의미를 토큰으로 표현하는 능력",
        general: "복잡한 그래프의 노드, 관계 및 구조적 패턴을 의미 있는 토큰 단위로 변환하여, 그래프의 구조적·의미적 정보를 보존하면서 Transformer와 대형 언어모델이 그래프 정보를 효과적으로 학습하고 추론할 수 있도록 하는 연구 방향입니다.",
        lab: "그래프의 구조와 의미를 효율적으로 토큰화하여 그래프와 언어를 하나의 모델에서 통합적으로 처리하고, 그래프 파운데이션 모델과 GraphRAG의 입력 표현을 개선하며, 생성형 추천에서 사용자와 아이템의 관계 정보를 반영한 Semantic ID를 학습하는 데 활용합니다.",
        conceptFigure: figure("graph-tokenization-concept", 346),
        labFigure: figure("graph-tokenization-gli", 424),
    },
    {
        id: "graphrag-agentic-rag",
        name: TOPIC_KEYWORD_NAMES["graphrag-agentic-rag"],
        core: "외부 지식을 능동적으로 탐색하고 근거 있는 응답을 생성하는 능력",
        general: "외부 지식을 검색하여 응답을 생성하는 RAG를 확장하여, 그래프의 관계 구조를 활용해 지식을 검색·추론하는 GraphRAG와 에이전트가 검색 계획을 세우고 검색·추론·검증을 반복하는 Agentic RAG를 통해, 복잡한 질문에도 근거를 갖춘 응답을 생성하기 위한 연구 방향입니다.",
        lab: "지식그래프의 관계 구조를 활용해 필요한 지식을 탐색하고, 에이전트가 검색 근거의 충분성을 판단하여 추가 검색과 추론을 수행하는 RAG 시스템을 개발하며, 지식그래프 질의응답, 멀티턴 질의응답 및 대화형 추천에서 근거에 기반한 일관된 응답을 생성하는 데 활용합니다.",
        conceptFigure: figure("graphrag-agentic-rag-concept", 478),
        labFigure: figure("graphrag-agentic-rag-gli", 468),
    },
    {
        id: "agentic-memory",
        name: TOPIC_KEYWORD_NAMES["agentic-memory"],
        core: "지식과 경험을 스스로 관리하고 활용하는 능력",
        general: "AI 에이전트가 과거 지식과 경험을 단순히 저장하고 검색하는 것을 넘어, 필요한 정보를 스스로 선별·구조화·연결·갱신함으로써 장기적인 맥락을 이해하고 이전 경험을 새로운 문제 해결에 활용할 수 있도록 하는 연구 방향입니다.",
        lab: "에이전트의 지식과 상호작용 경험을 지식그래프로 구조화하고 지속적으로 갱신하여, 축적된 지식과 경험 간의 관계를 추론하고 이를 Agentic RAG, 멀티턴 질의응답 및 대화형 추천에 일관되게 활용하도록 합니다.",
        conceptFigure: figure("agentic-memory-concept", 350),
        labFigure: figure("agentic-memory-gli", 390),
    },
];
