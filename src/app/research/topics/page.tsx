import React from "react";
import {getMetadata} from "@/lib/GetMetadata";
import { SubCover } from "@/components/Covers";
import SectionHeader from "@/components/ui/SectionHeader";
import { TopicKeywordDialog } from "@/components/Research/TopicKeywordDialog";
import { TopicKeywordIcon } from "@/components/Research/TopicKeywordIcon";

const TITLE = `Vision and Topics`
const PATHNAME = '/research/topics'

export async function generateMetadata() {
    return getMetadata({
        title: TITLE,
        description: "Research vision and areas from GLI Lab - Knowledge-driven AI, Neuro-Symbolic AI, and Graph-Language fusion for the future of AGI",
        asPath: '/research/topics'
    });
};

/**
 * 이 페이지에서 눈에 띄게 할 낱말에 긋는 얇은 노란 형광 밑줄. 글자색과 굵기는 정하지 않는다 (쓰는 곳이 정한다).
 * 형광 밑줄은 글자 뒤에 까는 배경이다: 글자 상자 높이의 위 70%는 비우고 그 아래를 노란색(#ffe95c)으로 칠한다.
 * 글자 장식 밑줄(underline)과 달리 링크 끝의 아이콘 아래까지 이어지고, 낱말이 두 줄로 나뉘면 줄마다 그려진다.
 * 띠의 두께를 바꾸려면 70%를 고친다 (숫자가 클수록 띠가 얇아진다. 띠의 아래 끝은 늘 글자 상자의 아래 끝이다). 좌우 여백은 두지 않는다.
 * 전에는 사이트의 노란 칸(globals.css의 .highlight: 옅은 노란 바탕, 굵은 글자, 좌우 여백)을 썼다. 카드마다 노란 칸이 여럿이라 무거워서 2026-12-13에 바꿨다.
 * 쓰는 곳은 둘이다: 카드의 항목(아래의 MARKER_CLASS)과 Vision 문장의 "knowledge-driven AI"(그 문장의 하나뿐인 강조라서 굵은 글자는 그대로 둔다).
 * 다른 페이지(메인 페이지 소개글, Hiring 페이지 등)의 .highlight는 그대로다.
 */
const MARKER_BAND_CLASS = "box-decoration-clone [background-image:linear-gradient(transparent_70%,#ffe95c_70%)]";

/**
 * 카드의 항목 안에서 눈에 띄게 할 낱말의 모양: 짙은 글자(둘레는 text-gray-600)에 형광 밑줄. 글씨는 보통 굵기다. Mark와 KeywordLink가 같이 쓴다.
 */
const MARKER_CLASS = `text-gray-800 ${MARKER_BAND_CLASS}`;

/**
 * 항목 안에서 눈에 띄게 할 낱말에 형광 밑줄(MARKER_CLASS)을 긋는다.
 * 표시하는 것은 연구실이 최근에 더한 주제와 중심 주제다. 주제가 바뀌면 표시도 함께 옮긴다 (메인 페이지 src/app/page.tsx의 표시와 맞춘다).
 * Approaches 카드의 표시 가운데 연구 키워드 12가지는 눌러서 설명을 볼 수 있다: 그것들은 Mark가 아니라 아래의 KeywordLink로 적는다.
 */
function Mark({ children }: { children: React.ReactNode }) {
    return <span className={MARKER_CLASS}>{children}</span>;
}

/**
 * 눌러서 설명 창을 여는 연구 키워드. 모양은 Mark와 같은 형광 밑줄에 초록 선으로 그린 (i) 아이콘(TopicKeywordIcon)이 붙은 것이고,
 * 마우스를 올리면 글자가 초록이 되고 형광 밑줄이 짙은 노란색(#facc15)이 된다 (누를 수 없는 표시와 구별하는 표시가 아이콘이다).
 * 밑줄의 색은 배경 그림이라 서서히 바뀌지 않고 바로 바뀐다. 짙은 색을 바꾸려면 아래 className의 hover:[background-image:…]를 고친다 (70%는 MARKER_BAND_CLASS와 같게 둔다).
 * 메인 페이지(src/app/page.tsx)의 Approaches 카드에도 같은 키워드 링크가 있다 (거기는 형광 밑줄 대신 회색 점선 밑줄이다). 키워드를 더하거나 빼면 거기도 맞춘다.
 * 보통의 링크다: 누르면 주소 끝에 #id가 붙고, 설명 창(src/components/Research/TopicKeywordDialog.tsx)이 그 주소를 보고 열린다.
 * id는 src/components/Research/topicKeywords.ts에 적힌 것이어야 한다 (뜻, 연구실에서의 활용, 그림이 거기 있다).
 * 키워드를 더하거나 빼면 그 파일과 src/data/chat.yaml의 "Keywords (연구 키워드) 12가지"도 맞춘다.
 * 마지막 낱말과 아이콘은 한 덩어리로 묶는다: 줄 끝에서 아이콘만 다음 줄로 떨어지지 않게 한다.
 * 약어가 있는 키워드는 "전체 이름 (약어)"로 적는다: PFN, JEPA, TTT, OPD, DFM (2026-12-13에 맞춤). 창의 제목(topicKeywords.ts의 name)과 같은 표기다.
 * 예외는 "Graph and KG Foundation Models"다: 그래프 파운데이션 모델까지 아우르는 이름이라 창의 제목 "Knowledge Graph Foundation Model (KGFM)"과 다르다.
 */
function KeywordLink({ id, children }: { id: string; children: string }) {
    const cut = children.lastIndexOf(" ");
    const head = cut < 0 ? "" : children.slice(0, cut + 1);
    const tail = cut < 0 ? children : children.slice(cut + 1);
    return (
        <a
            href={`#${id}`}
            aria-haspopup="dialog"
            className={`${MARKER_CLASS} cursor-pointer transition-colors hover:text-brand-primary hover:[background-image:linear-gradient(transparent_70%,#facc15_70%)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary`}
        >
            {head}
            <span className="whitespace-nowrap">
                {tail}
                <TopicKeywordIcon />
            </span>
        </a>
    );
}

// 항목은 "묶는 이름: 낱말, 낱말" 꼴로 적지 않고 낱말을 그대로 나열한다 (2026-12-13). 묶는 이름이 그 자체로 연구 주제이면 목록의 첫 낱말로 둔다.
// description(카드 아래의 한글 설명글)은 항목에 있는 주제만 말한다. 항목을 바꾸면 설명글과 src/data/chat.yaml의 "Approaches (방법론) 3가지"도 맞춘다.
// "Hindsight Skills"가 Neuro-Symbolic Reasoning 줄에 있는 것은 연구실이 그것을 neuro-symbolic 접근으로 하기 때문이다 (교수님 설명).
const researchData = {
    approaches: [
        {
            title: "Graph Intelligence (그래프 표현학습)",
            items: [
                "Graph Neural Networks for Node, Edge, and Graph-level Representation",
                "Knowledge Graph Completion, Validation, and Construction",
                <><Mark>Continuous-Time Dynamic Graphs</Mark> and Temporal/Hyper-relational KGs</>,
                <><KeywordLink id="kgfm">Graph and KG Foundation Models</KeywordLink>, <KeywordLink id="pfn">Prior-Fitted Networks (PFN)</KeywordLink></>,
                // 전체 이름이 길어 넓은 화면에서도 두 줄이 된다. "Test-Time Training (TTT)"가 줄 끝에서 둘로 갈리지 않게 한 덩어리로 묶는다.
                <><KeywordLink id="jepa">Joint Embedding Predictive Architecture (JEPA)</KeywordLink> and <span className="whitespace-nowrap"><KeywordLink id="ttt">Test-Time Training (TTT)</KeywordLink></span></>
            ],
            description: "Graph Intelligence는 노드, 엣지, 서브그래프 등 다양한 레벨에서 복잡한 관계와 구조를 표현하고 분석합니다. 이를 위해, 그래프 신경망(GNN), 지식그래프 임베딩 등 딥러닝 기반 그래프 표현학습 방법론을 심층 탐구합니다."
        },
        {
            title: "Language Intelligence (대형 언어모델)",
            items: [
                "Knowledge Integration and Reasoning Capabilities of LLM Agents",
                <>Knowledge &amp; LLM Distillation, <KeywordLink id="opd">On-Policy Distillation (OPD)</KeywordLink></>,
                <><KeywordLink id="neuro-symbolic-reasoning">Neuro-Symbolic Reasoning</KeywordLink>, Logic Rules, Consistency, Hindsight Skills</>,
                <><KeywordLink id="latent-reasoning">Latent Reasoning</KeywordLink> and <KeywordLink id="self-evolving-agents">Self-Evolving Agents</KeywordLink></>
            ],
            description: "Language Intelligence는 대규모 텍스트로부터 언어의 의미와 맥락을 깊이 이해하고, 일관된 추론과 생성을 가능하게 합니다. 이를 위해, LLM 에이전트의 지식 통합과 뉴로심볼릭 추론, 지식 증류, 스스로 진화하는 에이전트를 연구합니다."
        },
        {
            title: "Graph-Language Fusion (그래프·언어모델 통합)",
            items: [
                <>Text-to-Graph and Graph-to-Text Generation with <KeywordLink id="dfm">Discrete Flow Matching (DFM)</KeywordLink></>,
                <><KeywordLink id="graph-tokenization">Graph Tokenization</KeywordLink>, <KeywordLink id="graphrag-agentic-rag">GraphRAG & Agentic RAG</KeywordLink></>,
                "Knowledge-Grounded and Context-Aware Response Generation",
                <>LLM-Powered Graph Agents with <KeywordLink id="agentic-memory">Agentic Memory</KeywordLink>, NL-to-Graph Query</>
            ],
            description: "Graph-Language Fusion은 그래프의 구조적 지식과 언어모델의 생성·추론 능력을 결합하여, 외부 지식을 활용하고 도메인에 적응하는 더 신뢰할 수 있는 AI를 구현합니다. 이를 위해, GraphRAG, Graph Agent 등 그래프 구조를 활용한 LLM 상호작용과 지식 기반 응답 생성 방법론을 연구합니다."
        }
    ],
    applications: [
        {
            title: "Graph-Centric AI (그래프 분석·예측)",
            items: [
                <>Node and Graph Classification, <Mark>Link Prediction</Mark>, and Graph Generation</>,
                "Knowledge Graph Construction and Quality Assurance",
                "Predictive Analytics and Intelligent Monitoring on Graph-Structured Data"
            ],
            description: "노드·링크·그래프 수준의 분류와 예측을 통해 복잡한 네트워크 데이터를 실제 문제에 적용합니다. 지식그래프 구축·검증·확장 및 다양한 딥러닝 모델과의 통합을 통해 관계 기반 의사결정을 지원합니다."
        },
        {
            title: "Language-Centric AI (자연어처리)",
            items: [
                "Question Answering, Information Retrieval, and Extraction",
                <><Mark>Knowledge Graph Question Answering</Mark> (Multi-turn, Temporal)</>,
                "LLM-Driven Insight Discovery and Automated Decision Making"
            ],
            description: "질의응답, 정보 검색·추출, 문서 분석 등 핵심 자연어처리 태스크를 다양한 도메인에 적용합니다. 그래프 지식을 결합해 LLM의 환각을 줄이고 일관되고 근거 있는 응답을 생성하기 위한 지식 증강 및 모델 경량화 기법을 함께 탐구합니다."
        },
        {
            title: "Recommender Systems (추천시스템)",
            items: [
                <><Mark>Generative and LLM-based Recommendation</Mark> (Semantic IDs, Recommendation Agents)</>,
                "Knowledge-enhanced and Explainable Recommendations",
                "Multimodal and Conversational Recommendations",
            ],
            description: "사용자–아이템–지식 그래프를 확장해 사용자의 의도와 맥락을 반영하여 설명 가능하고 정확한 추천을 구현합니다. 멀티모달 정보와 대화형 인터페이스를 활용해 사용자 선호를 보다 깊이 이해하는 추천시스템을 연구합니다."
        },
        {
            title: "Anomaly Detection (이상탐지)",
            items: [
                <Mark>Network and Graph-based Anomaly Detection</Mark>,
                "User Behavior Modeling and Profiling for Anomaly Identification",
                <>Multimodal Anomaly Detection and <Mark>Fake News Detection</Mark></>
            ],
            description: "네트워크 구조, 사용자 행동, 멀티모달 데이터 등 다양한 소스를 그래프로 모델링하여 이상 패턴을 탐지합니다. 행위 간 상관관계와 맥락 정보를 반영함으로써 기존 방법으로는 포착하기 어려운 복합적 이상을 식별합니다."
        }
    ]
};

// 연구 항목 컴포넌트
/** 제목에서 ( ) 부분을 한 덩어리로 묶어 줄바꿈 시 통째로 다음 줄로 넘어가게 함 */
function titleWithNowrapParens(title: string) {
    const parts = title.split(/(\([^)]*\))/g);
    return parts.map((part, i) =>
        part.startsWith("(") ? (
            <span key={i} className="whitespace-nowrap">{part}</span>
        ) : (
            part
        )
    );
}

const ResearchSection = ({ 
    title, 
    items, 
    description,
    children,
    wide = false,
    emphasized = false,
    bgColor = "bg-white" 
}: { 
    title: string; 
    items: React.ReactNode[]; 
    description?: string;
    children?: React.ReactNode;
    wide?: boolean;
    emphasized?: boolean;
    bgColor?: string; 
}) => (
    <div className={`${emphasized ? "bg-brand-primary/[0.04]" : bgColor} p-4 md:p-5 overflow-hidden h-full flex flex-col rounded-xl border border-gray-200 shadow-sm hover:border-brand-primary hover:shadow-md transition-all duration-200}`}>
        <div className={`flex flex-col items-center text-center mx-auto w-full ${wide ? "max-w-2xl" : "max-w-xl"}`}>
            <p className={`text-lg md:text-xl font-semibold leading-snug break-words mb-4 md:mb-5 w-full text-brand-primary `}>
                {titleWithNowrapParens(title)}
            </p>
            <ul className="grid gap-2 text-[14.5px] md:text-[16.5px] text-gray-600 leading-normal flex-1 w-full text-left list-none pl-0">
                {items.map((item, index) => (
                    <li key={index} className="break-words flex gap-2">
                        <span className="text-border-accent flex-shrink-0">•</span>
                        <span>{item}</span> 
                    </li>
                ))}
            </ul>
            {description && (
                // break-keep: 한글 설명글의 줄을 띄어쓰기 자리에서만 바꾼다 ("딥러닝 기 / 반"처럼 낱말 가운데에서 끊기지 않게). 메인 페이지의 카드와 같다.
                <p className="mt-3 pt-3 md:mt-4 md:pt-4 border-t border-gray-200 text-[14.5px] md:text-[16.5px] text-gray-600 leading-normal w-full text-left break-keep">
                    {description}
                </p>
            )}
            {children && (
                <div className="mt-3 pt-3 md:mt-4 md:pt-4 border-t border-gray-200 w-full">
                    {children}
                </div>
            )}
        </div>
    </div>
);

export default function Page() {
    return (
        <>
            <div className="max-w-screen-2xl mx-auto">
                <SubCover title={TITLE} pathname={PATHNAME} pattern="diagonal-lines" colorVariant="sage" showBreadcrumb={false} />
            </div>

            <div className="max-w-screen-xl mx-auto px-3 md:px-5 py-8 md:py-12">
                <div className="mb-12">
                    <SectionHeader title="Vision" underline={true} size="small" />

                    <div className="mx-auto text-center">
                        <blockquote className="text-lg md:text-xl font-normal text-gray-900 italic leading-relaxed tracking-tight mb-6">
                            Unifying Graph & Language Intelligence toward <span className={`font-semibold ${MARKER_BAND_CLASS}`}>knowledge-driven AI</span>, enabling human-like reasoning for the future of AGI.
                        </blockquote>
                        <div className="w-12 h-0.5 bg-brand-primary mx-auto my-6" />
                        <p className="text-[16px] md:text-[18px] text-gray-800 tracking-tight leading-relaxed max-w-5xl mx-auto">
                            We aim to overcome the limitations of conventional deep learning by unifying Graph Intelligence and Language Intelligence 
                            <br className="hidden md:block" /> — structuring real-world data through graphs and capturing human language insight through language models.
                        </p>
                    </div>
                </div>

                {/* Approaches Section */}
                <div className="mb-12">
                    <SectionHeader title="Approaches" underline={true} size="small" />

                    <div className="space-y-4 md:space-y-5">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 md:gap-5">
                            {researchData.approaches.slice(0, 2).map((approach, index) => (
                                <ResearchSection
                                    key={index}
                                    title={approach.title}
                                    items={approach.items}
                                    description={approach.description}
                                />
                            ))}
                        </div>
                        <div className="max-w-[50rem] mx-auto">
                            <ResearchSection
                                title={researchData.approaches[2].title}
                                items={researchData.approaches[2].items}
                                description={researchData.approaches[2].description}
                                wide
                                emphasized
                            >
                                <div className="flex flex-col sm:flex-row gap-2 flex-wrap justify-center items-center">
                                    <a
                                        href="/pdf/Graph-based AI_part1_v251028.pdf"
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center gap-1 px-3 py-2 bg-white text-sm md:text-base font-medium hover:bg-gray-50 border border-gray-200 hover:border-gray-300 text-gray-600 hover:text-gray-800 rounded-lg shadow hover:shadow-md transition duration-200"
                                    >
                                        <svg className="w-5 h-5 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                                        </svg>
                                        Graph-based AI (Part 1)
                                    </a>
                                    <a
                                        href="/pdf/Graph-based AI_part2_v251104.pdf"
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center gap-1 px-3 py-2 bg-white text-sm md:text-base font-medium hover:bg-gray-50 border border-gray-200 hover:border-gray-300 text-gray-600 hover:text-gray-800 rounded-lg shadow hover:shadow-md transition duration-200"
                                    >
                                        <svg className="w-5 h-5 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                                        </svg>
                                        Graph-based AI (Part 2)
                                    </a>
                                </div>
                            </ResearchSection>
                        </div>
                    </div>
                </div>

                {/* Applications Section */}
                <div className="mb-12">
                    <SectionHeader title="Applications" underline={true} size="small" />

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 md:gap-5">
                        {researchData.applications.map((application, index) => (
                            <ResearchSection
                                key={index}
                                title={application.title}
                                items={application.items}
                                description={application.description}
                            />
                        ))}
                    </div>
                </div>
            </div>

            {/* 연구 키워드 설명 창. 위 카드의 키워드 링크(#id)를 누르면 열린다. */}
            <TopicKeywordDialog />
        </>
    )
}