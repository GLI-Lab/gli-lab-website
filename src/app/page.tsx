// import Image from "next/image";
import { Fragment } from 'react';
import Link from 'next/link';

import { MainCover } from "@/components/Covers";
import { NewsList } from "@/components/Board/NewsList";
import { SeminarList } from "@/components/Board/SeminarList";
import { GalleryGrid, getGalleryItems } from "@/components/Gallery";
import { getNews, getPapers, getPatents, getProfileLinks, getProjects, getSeminars } from "@/data/loaders";
import { buildPublicationPreviews } from "@/components/Publication/publicationPreview";
import { buildProjectPreviews } from "@/components/Research/projectPreview";
import { TopicKeywordDialog } from "@/components/Research/TopicKeywordDialog";
import { TopicKeywordIcon } from "@/components/Research/TopicKeywordIcon";
import NewsPopup from "@/components/NewsPopup";
import { getNewsMarkupAlerts } from "@/lib/newsPaper";

/**
 * 메인 페이지 "Explore Our Research Topics"에 보여 주는 연구 주제의 두 묶음: 방법론(Approaches) 셋과 응용(Applications) 넷.
 * 이름과 묶는 방식은 Topics 페이지(src/app/research/topics/page.tsx)와 같다. 그 페이지의 주제를 바꾸면 여기도 맞춘다.
 * 항목마다 영문 이름과 핵심 낱말만 적는다. 한글 풀이(그래프 표현학습 등)와 풀어 쓴 설명은 Topics 페이지에 있다 (목록 아래의 Read More).
 * 낱말은 Topics 페이지의 항목에서 가져온다. 자연스러운 우리말 이름이 있는 것만 한글로 쓰고, 없는 것은 억지로 옮기지 않고 Topics의 영어 표현 그대로 쓴다.
 * highlighted에 적은 낱말은 짙은 글자로 적는다 (나머지 낱말은 회색이다). Topics 페이지에서 표시한 항목(최근에 더한 주제와 중심 주제)과 같은 것을 고른다.
 * Topics 페이지는 같은 항목에 얇은 노란 형광 밑줄을 긋는다 (그 파일의 MARKER_CLASS). 여기는 좁은 카드에 낱말이 몰려 있어 표시가 많으면 어수선해서 글자색만 달리한다 (아래의 HIGHLIGHTED_CLASS).
 * explained에 적은 낱말은 연구 키워드 12가지다 (낱말 → src/components/Research/topicKeywords.ts의 id). 짙은 글자에 회색 점선 밑줄과 (i) 아이콘이 붙고,
 * 누르면 Topics 페이지와 같은 설명 창이 이 페이지 위에 뜬다 (아래의 ExplainedKeyword와 페이지 끝의 TopicKeywordDialog).
 * 점선 밑줄은 이 사이트에서 "눌린다"는 표시다 (뉴스 제목, 구성원 이름, 논문 링크). 그래서 눌리지 않는 highlighted 낱말에는 밑줄을 긋지 않는다.
 * 두 가지 모두 노란 형광 밑줄을 쓰다가 2026-12-13에 지금 모양으로 바꿨다: 카드가 노란색으로 덮여 어수선했고, 다른 링크들과 모양이 달랐다.
 * 어느 쪽도 굵게 하지 않는다 (2026-12-13): 한 카드에 열 개 넘게 몰려 있어 모두 굵으면 카드가 무거워진다.
 * 이 낱말들은 Topics 페이지의 Approaches 카드에 적힌 이름 그대로이고 순서도 그 카드와 같다 (창의 이전·다음이 그 순서로 넘긴다). 거기서 키워드를 더하거나 빼거나 이름이나 순서를 고치면 여기도 맞춘다.
 * 하나만 한글이다: "뉴로심볼릭 추론"(Topics의 Neuro-Symbolic Reasoning). 연구실이 쓰는 우리말 이름이 있어서 위의 규칙대로 한글로 적는다.
 * Topics 카드는 Test-Time Training (TTT), On-Policy Distillation (OPD), Discrete Flow Matching (DFM)에 약어를 붙이지만 여기는 붙이지 않는다:
 * 붙이면 넓은 화면에서 Graph Intelligence가 3줄에서 4줄이 되고 휴대폰에서도 한 줄씩 늘어난다 (2026-12-13에 재 봄).
 */
const RESEARCH_TOPIC_GROUPS: { name: string; topics: { name: string; keywords: string[]; highlighted?: string[]; explained?: Record<string, string> }[] }[] = [
    {
        name: "Approaches",
        topics: [
            {
                name: "Graph Intelligence",
                keywords: ["그래프 신경망", "지식그래프 완성·구축", "동적 그래프", "Graph and KG Foundation Models", "Prior-Fitted Networks (PFN)", "Joint Embedding Predictive Architecture (JEPA)", "Test-Time Training"],
                highlighted: ["동적 그래프"],
                explained: {
                    "Graph and KG Foundation Models": "kgfm",
                    "Prior-Fitted Networks (PFN)": "pfn",
                    "Joint Embedding Predictive Architecture (JEPA)": "jepa",
                    "Test-Time Training": "ttt",
                },
            },
            {
                name: "Language Intelligence",
                keywords: ["LLM 에이전트의 지식 통합·추론", "지식·LLM 증류", "On-Policy Distillation", "뉴로심볼릭 추론", "Latent Reasoning", "Self-Evolving Agents"],
                explained: {
                    "On-Policy Distillation": "opd",
                    "뉴로심볼릭 추론": "neuro-symbolic-reasoning",
                    "Latent Reasoning": "latent-reasoning",
                    "Self-Evolving Agents": "self-evolving-agents",
                },
            },
            {
                name: "Graph-Language Fusion",
                keywords: ["텍스트-그래프 변환", "Discrete Flow Matching", "Graph Tokenization", "GraphRAG & Agentic RAG", "Agentic Memory", "NL-to-Graph Query"],
                explained: {
                    "Discrete Flow Matching": "dfm",
                    "Graph Tokenization": "graph-tokenization",
                    "GraphRAG & Agentic RAG": "graphrag-agentic-rag",
                    "Agentic Memory": "agentic-memory",
                },
            },
        ],
    },
    {
        name: "Applications",
        topics: [
            { name: "Graph-Centric AI", keywords: ["노드·그래프 분류", "링크 예측", "Graph Generation", "지식그래프 구축·검증"], highlighted: ["링크 예측"] },
            {
                name: "Language-Centric AI",
                keywords: ["질의응답", "정보 검색/추출", "지식그래프 질의응답", "문서 분석", "지식·LLM 증류 및 응용"],
                highlighted: ["지식그래프 질의응답"],
            },
            {
                name: "Recommender Systems",
                keywords: ["생성형·LLM 기반 추천", "지식기반/설명가능한 추천", "멀티모달/대화형 추천"],
                highlighted: ["생성형·LLM 기반 추천"],
            },
            {
                name: "Anomaly Detection",
                keywords: ["네트워크/그래프 이상탐지", "사용자 행동 모델링", "멀티모달 이상탐지", "가짜뉴스 탐지"],
                highlighted: ["네트워크/그래프 이상탐지", "가짜뉴스 탐지"],
            },
        ],
    },
];

/**
 * 눈에 띄게 할 낱말(highlighted)과 눌러서 설명을 보는 낱말(explained)의 글자색 (글씨는 보통 굵기). 둘레의 다른 낱말은 text-gray-600이다.
 */
const HIGHLIGHTED_CLASS = "text-gray-800";

/**
 * 눌러서 설명 창을 여는 연구 키워드 (RESEARCH_TOPIC_GROUPS의 explained): 짙은 글자, 회색 점선 밑줄, 끝에 (i) 아이콘.
 * 마우스를 올리면 글자가 초록이 되고 밑줄이 초록 실선이 된다. 뉴스 제목이나 구성원 이름 링크(src/components/Board/NewsList.tsx 등)와 같은 모양이다.
 * 다만 그 링크들이 쓰는 글자 장식 밑줄(underline decoration-dotted)은 끝의 아이콘 아래로 이어지지 않아서, 여기서는 아래쪽 테두리로 선을 긋는다:
 * 선이 아이콘 아래까지 가고, 낱말이 두 줄로 나뉘면 줄마다 그려진다. 글자 안 요소의 위아래 테두리와 여백은 줄 높이에 들지 않으므로 줄 수는 그대로다.
 * 선의 높이를 바꾸려면 pb-px(글자 상자와 선 사이)를, 굵기를 바꾸려면 border-b-[1.5px]를 고친다. 좌우 여백은 두지 않는다: 여백을 주면 낱말이 넓어져 줄 수가 달라진다.
 * 보통의 링크다: 누르면 주소 끝에 #id가 붙고(/#jepa), 페이지 끝에 둔 설명 창(TopicKeywordDialog)이 그 주소를 보고 열린다. Topics 페이지의 KeywordLink와 같은 방식이다.
 * 마지막 낱말과 아이콘은 한 덩어리로 묶는다: 줄 끝에서 아이콘만 다음 줄로 떨어지지 않게 한다.
 */
function ExplainedKeyword({ id, children }: { id: string; children: string }) {
    const cut = children.lastIndexOf(" ");
    const head = cut < 0 ? "" : children.slice(0, cut + 1);
    const tail = cut < 0 ? children : children.slice(cut + 1);
    return (
        <a
            href={`#${id}`}
            aria-haspopup="dialog"
            className={`${HIGHLIGHTED_CLASS} box-decoration-clone border-b-[1.5px] border-dotted border-gray-400 pb-px cursor-pointer transition-colors hover:border-solid hover:border-brand-primary hover:text-brand-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary`}
        >
            {head}
            <span className="whitespace-nowrap">
                {tail}
                <TopicKeywordIcon />
            </span>
        </a>
    );
}

export default async function Page() {
    const [newsItems, profileLinks, seminars, galleryItems, papers, patents, projects] = await Promise.all([
        getNews(),
        getProfileLinks(),
        getSeminars({ count: 6 }),
        getGalleryItems({ count: 3 }),
        getPapers(),
        getPatents(),
        getProjects(),
    ]);
    const publicationPreviews = buildPublicationPreviews(papers, patents);
    const projectPreviews = buildProjectPreviews(projects);

    const paperNewsAlerts = getNewsMarkupAlerts(newsItems, {
        // kinds: ["paper", "project"],
        kinds: ["paper"],
        max: 4,
    });

    return (
        <>
            <NewsPopup alerts={paperNewsAlerts} publicationPreviews={publicationPreviews} projectPreviews={projectPreviews} />
            <div className="max-w-screen-2xl mx-auto">
                <MainCover/>
            </div>

            {/* =============================== */}
            {/*              개요               */}
            {/* =============================== */}
            <div className="max-w-screen-2xl mx-auto bg-white">
                <div className="max-w-screen-xl mx-auto flex flex-col items-center justify-center text-center space-y-8
                                py-8 md:py-16 px-3 md:px-5">
                    <h2 className="font-bold tracking-tighter text-[28px] md:text-[36px]">
                        About GLI Lab.
                    </h2>
                    <div className="md:py-4 text-center">
                        <div className="inline-block relative">
                            <div className="absolute -inset-1 bg-gradient-to-r from-green-600 to-emerald-600 rounded-lg blur opacity-25 transition-opacity duration-300"></div>
                            <div className="relative bg-white px-4 py-3 md:px-8 md:py-6 rounded-lg border border-gray-200 shadow-sm hover:shadow-lg hover:border-green-300 transition-all duration-300">
                                <p className="text-[17px] sm:text-[18px] md:text-[18.5px] lg:text-[19px] xl:text-[20px] font-medium italic">
                                    " Unifying Graph & Language Intelligence toward <Link href="https://www.youtube.com/watch?v=y7sXDpffzQQ&ab_channel=IBMTechnology" 
                                    className="group text-brand-primary underline-offset-4 hover:underline transition-colors">knowledge<svg className="w-[0.66em] h-[0.66em] ml-0.5 inline opacity-60 group-hover:opacity-100" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                                </svg></Link>-driven AI, enabling human-like reasoning for the future of AGI "
                                </p>
                            </div>
                        </div>
                    </div>
                    {/* <p className="text-[16px] md:text-[18px] font-normal text-gray-800 leading-relaxed tracking-normal">
                        We strive for technological innovation across various real-world applications 
                        such as explainable and conversational recommendations, information retrieval and extraction, and trustworthy response generation.
                        To achieve this, we actively research and develop advanced methods including Graph Neural Networks (GNNs),
                        multimodal and knowledge-enhanced Large Language Models (LLMs), Synergizing LLMs and Graphs techniques,
                        GraphRAG, and LLM-based agents, aiming toward knowledge-enhanced intelligent systems.
                    </p> */}
                    <p className="text-[16px] md:text-[18px] font-normal text-gray-800 leading-relaxed tracking-normal">
                        <span className="underline underline-offset-4"><span className="highlight">그래프</span>는 다출처 실세계 데이터(real-world data) 속 엔티티 간의 관계, 규칙, 제약사항 등을 명확하게 구조화하고 잠재적 지식을 탐색</span>할 수 있습니다. 
                        <br />
                        <span className="underline underline-offset-4"><span className="highlight">텍스트</span>는 인간의 방대한 지식과 정보를 담고 있으며, 이로부터 맥락, 의도, 뉘앙스 등 인간 언어 고유의 통찰(human language insight)을 추출·분석</span>할 수 있습니다.
                        <br />
                        이미 글로벌 빅테크 기업들은 자사의 핵심 사업 분야인 검색/추천/개인화/추론/탐지 서비스 고도화를 위해 그래프와 텍스트 데이터를 유기적으로 융합하여 활용하고 있습니다.
                    </p>
                    <p className="text-[16px] md:text-[18px] font-normal text-gray-800 leading-relaxed tracking-normal">
                        이에 본 연구실에서는 자연어처리, 컴퓨터비전, 이상탐지 등 분야의 전통적인 딥러닝 모델이 가지는 한계점을 극복하고자 합니다. 
                        그래프 지능(Graph Intelligence)을 통해 실세계 데이터의 구조와 관계를 체계적으로 포착하고, 
                        언어 지능(Language Intelligence)을 통해 인간의 의미 해석과 맥락 이해를 결합함으로써, <span className="underline underline-offset-4">기존 딥러닝 방법론에 Graph-Language Intelligence를 융합하여, 
                        지식 중심의 추론 가능한 Knowledge-driven AI를 구현</span>하기 위한 그래프 기반 딥러닝의 원천기술을 다방면으로 연구개발하는 것을 목표로 합니다.
                    </p>
                    <p className="text-[16px] md:text-[18px] font-normal text-gray-800 leading-relaxed tracking-normal">
                        구체적으로, 텍스트와 이미지 같은 비정형 멀티모달 데이터뿐만 아니라, 행렬, 시계열, 그래프 등 다양한 데이터로부터 
                        아이템 속성, 사용자 프로필, 도메인 지식, 상식, 제약 정보 등의 관계지식을 그래프 형태로 구조화하고, 이를 지속적으로 확장합니다. 
                        또한, 언어모델(LLMs), 추천시스템, 이상탐지 등 다양한 딥러닝 기술에 그래프 기반 딥러닝을 융합하여, 
                        실세계 데이터에 근거한(grounded) 사실 정보와 인간 언어의 의미적 통찰을 정밀하게 반영하고, 높은 신뢰성, 유연한 확장성, 설명 가능성을 갖춘 기술을 연구개발하고자 합니다.
                    </p>
                </div>
            </div>

            {/* =============================== */}
            {/*            연구 영역            */}
            {/* =============================== */}
            <div className="max-w-screen-2xl mx-auto bg-gray-100">
                <div className="max-w-screen-xl mx-auto flex flex-col items-center justify-center text-center space-y-8
                                py-8 md:py-16 px-3 md:px-5">
                    <h2 className="font-bold tracking-tighter text-[28px] md:text-[36px]">
                        Explore Our Research Topics
                    </h2>

                    <p className="break-keep text-pretty text-[16px] md:text-[18px] font-normal text-gray-800 leading-relaxed tracking-normal">
                        본 연구실은 궁극적으로 Graph Intelligence와 Language Intelligence를 융합하고(Graph-Language Fusion), 이를 Graph-Centric AI, Language-Centric AI, Recommender Systems, Anomaly Detection 등에 적용하는 것을 목적으로 하고 있으며, 다음과 같은 최신 기술들을 연구개발하고 있습니다.
                    </p>

                    <div className="flex flex-col md:flex-row gap-4 md:gap-6 items-center justify-center !mt-6">
                        <a 
                            href="/pdf/Graph-based AI_part1_v251028.pdf" 
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-4 py-2 bg-white rounded-lg hover:bg-gray-50 border border-gray-200 hover:border-gray-300 text-gray-600 hover:text-gray-800 shadow hover:shadow-md transition duration-200 font-medium flex items-center gap-2"
                        >
                            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                            </svg>
                            Graph-based AI (Part 1)
                        </a>
                        <a 
                            href="/pdf/Graph-based AI_part2_v251104.pdf" 
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-4 py-2 bg-white rounded-lg hover:bg-gray-50 border border-gray-200 hover:border-gray-300 text-gray-600 hover:text-gray-800 shadow hover:shadow-md transition duration-200 font-medium flex items-center gap-2"
                        >
                            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                            </svg>
                            Graph-based AI (Part 2)
                        </a>
                    </div>

                    {/* 연구 주제의 두 묶음을 카드 둘로 보여 준다 (RESEARCH_TOPIC_GROUPS). 카드의 테두리와 본문 글자 크기는 사이트의 다른 카드와 같은 값이다 (tailwind.config.ts 머리말).
                        md 이상에서는 두 카드가 나란히, 그보다 좁으면 위아래로 놓인다. 두 카드의 높이는 같고, 항목이 적은 쪽은 항목마다 위아래 여백이 조금 넓어진다.
                        색은 Topics 페이지와 같은 역할로 쓴다: 묶음 이름(Approaches, Applications)은 그 페이지의 구역 제목처럼 짙은 글자에 초록 밑줄을 가운데에 두고,
                        주제 이름은 그 페이지의 카드 제목처럼 초록색이다. 항목 하나는 이름 줄(영문 이름)과 낱말 줄이다.
                        낱말 하나하나는 줄 중간에서 끊기지 않는다 (줄은 낱말과 낱말 사이에서만 바뀐다). 낱말 줄은 첫 줄을 채운 뒤에 다음 줄로 넘어간다.
                        다만 낱말 하나가 카드 폭보다 길면(좁은 화면의 "Joint Embedding Predictive Architecture (JEPA)") 그 낱말 안에서 줄이 바뀐다 (max-w-full).
                        넓은 화면(xl 이상, 카드 안쪽 폭 570px)에서 Approaches의 낱말 줄은 Graph Intelligence만 세 줄이고 나머지는 두 줄, Applications는 되도록 한 줄이다.
                        연구 키워드를 전체 이름으로 적느라 Graph Intelligence가 세 줄이 되었다 (2026-12-13). 두 카드의 높이는 같게 늘어나고 Applications 쪽 항목 사이가 그만큼 넓어진다.
                        낱말을 고칠 때 이 줄 수가 유지되는지 본다. */}
                    <div className="w-full grid grid-cols-1 md:grid-cols-2 gap-3 md:gap-5 break-keep text-left">
                        {RESEARCH_TOPIC_GROUPS.map((group) => (
                            <section key={group.name} className="flex flex-col bg-white px-4 md:px-5 pt-3 md:pt-3.5 pb-1 rounded-xl border border-gray-200 hover:border-brand-primary shadow-sm hover:shadow-md transition-all duration-200">
                                <h3 className="text-center text-[20px] md:text-[22px] font-medium tracking-tight text-gray-900 leading-snug">
                                    {group.name}
                                </h3>
                                <div className="mx-auto mt-1 w-12 border-b-4 border-border-accent" />
                                <ul className="flex flex-1 flex-col list-none divide-y divide-gray-100">
                                    {group.topics.map((topic) => (
                                        <li key={topic.name} className="flex flex-1 flex-col justify-center py-2 md:py-2.5">
                                            <p className="text-[16px] md:text-[18px] font-semibold text-brand-primary leading-snug">
                                                {topic.name}
                                            </p>
                                            <p className="mt-0.5 text-[14.5px] md:text-[16.5px] text-gray-600 leading-snug">
                                                {topic.keywords.map((keyword, index) => {
                                                    const explainedId = topic.explained?.[keyword];
                                                    return (
                                                        <Fragment key={keyword}>
                                                            <span className="inline-block max-w-full">
                                                                {explainedId
                                                                    ? <ExplainedKeyword id={explainedId}>{keyword}</ExplainedKeyword>
                                                                    : topic.highlighted?.includes(keyword) ? <span className={HIGHLIGHTED_CLASS}>{keyword}</span> : keyword}
                                                                {index < topic.keywords.length - 1 && ','}
                                                            </span>{' '}
                                                        </Fragment>
                                                    );
                                                })}
                                            </p>
                                        </li>
                                    ))}
                                </ul>
                            </section>
                        ))}
                    </div>
                    <Link href='/research/topics'
                          className="px-6 py-2 mt-12 bg-green-800 hover:bg-[#f4f4f4] border-2 border-green-800 hover:text-green-800 text-white font-semibold rounded-lg shadow-lg transition duration-300">
                        Read More
                    </Link>
                </div>
            </div>

            {/* =============================== */}
            {/*           Latest Seminar       */}
            {/* =============================== */}
            <div className="max-w-screen-2xl mx-auto bg-white">
                <div className="max-w-screen-xl mx-auto flex flex-col items-center text-center space-y-8
                                py-8 md:py-16 px-3 md:px-5">
                    <p className="font-bold tracking-tighter text-[28px] md:text-[36px]">
                        Latest Seminar
                    </p>
                    <SeminarList
                        className="w-full"
                        layout="card"
                        visibleByBreakpoint={{ base: 3, md: 4, lg: 6 }}
                        seminarItems={seminars}
                        profileLinks={profileLinks}
                    />
                    <Link href="/board/seminar"
                        className="px-6 py-2 mt-4 bg-green-800 hover:bg-[#f4f4f4] border-2 border-green-800 hover:text-green-800 text-white font-semibold rounded-lg shadow-lg transition duration-300">
                        Read More
                    </Link>
                </div>
            </div>

            {/* =============================== */}
            {/*           Latest Gallery       */}
            {/* =============================== */}
            <div className="max-w-screen-2xl mx-auto bg-gray-100">
                <div className="max-w-screen-xl mx-auto flex flex-col items-center text-center px-3 md:px-5 py-8 md:py-16 space-y-8">
                    <p className="font-bold tracking-tighter text-[28px] md:text-[36px]">
                        Latest Gallery
                    </p>
                    <GalleryGrid
                        className="w-full [&>*:nth-child(3)]:hidden lg:[&>*:nth-child(3)]:block"
                        items={galleryItems}
                        count={3}
                        syncUrl={false}
                    />
                    <Link href="/board/gallery"
                        className="px-6 py-2 mt-4 bg-green-800 hover:bg-[#f4f4f4] border-2 border-green-800 hover:text-green-800 text-white font-semibold rounded-lg shadow-lg transition duration-300">
                        Read More
                    </Link>
                </div>
            </div>

            {/* =============================== */}
            {/*                뉴스             */}
            {/* =============================== */}
            <div className="max-w-screen-2xl mx-auto bg-white">
                <div className="max-w-screen-xl mx-auto flex flex-col items-center text-center space-y-8
                                py-8 md:py-16 px-3 md:px-5">  
                    <p className="font-bold tracking-tighter text-[28px] md:text-[36px]">
                        Latest News
                    </p>
                    {/* <NewsList 
                        className="w-full text-home text-left"
                        count={30}
                        newsItems={newsItems}
                        profileLinks={profileLinks}
                    /> */}
                    <NewsList 
                        className="w-full text-left"
                        count={20}
                        newsItems={newsItems}
                        profileLinks={profileLinks}
                        publicationPreviews={publicationPreviews}
                        projectPreviews={projectPreviews}
                    />
                    <Link href='/board/news'
                        className="px-6 py-2 mt-12 bg-green-800 hover:bg-[#f4f4f4] border-2 border-green-800 hover:text-green-800 text-white font-semibold rounded-lg shadow-lg transition duration-300">
                        Read More
                    </Link>
                </div>
            </div>

            {/* =============================== */}
            {/*               채용              */}
            {/* =============================== */}
            <div className="max-w-screen-2xl mx-auto bg-gray-100">
                <div className="max-w-screen-xl mx-auto flex flex-col items-center justify-center text-center space-y-8
                                py-8 md:py-16 px-3 md:px-5">
                    <h2 className="font-bold tracking-tighter text-[28px] md:text-[36px]">
                        ✨ Now Hiring (Q&A) ✨
                    </h2>
                    <p className="text-[16px] md:text-[18px] font-normal text-gray-800 leading-relaxed tracking-normal">
                        We are currently seeking talented and passionate students (MS/PhD) as well as undergraduate research interns.
                        <br />
                        Please feel free to contact us at <span className="font-semibold">bkoh@konkuk.ac.kr (오병국 교수)</span> if you are interested in joining our team.
                    </p>
                    <p className="text-[16px] md:text-[18px] font-normal text-gray-800 leading-relaxed tracking-normal">
                        본 연구실은 <span className="highlight">그래프를 활용한 지식기반 지능형 시스템</span>을 핵심적으로 연구하고 있습니다.
                        <br />
                        하나의 도메인만 깊이 파기보다는, 자연어처리, 추천시스템, 이상탐지 등 다양한 분야에 knowledge-driven 방법론을 폭넓게 적용하는 것을 지향합니다.
                        <br />
                        각 구성원과 주 1~2회 개별 랩미팅을 통해 밀착 지도를 제공하며, 규모 대비 우수한 연구실적을 꾸준히 달성하고 있습니다.
                        <br />
                        개발과 연구의 균형 잡힌 성장을 통해 WWW, CIKM, WSDM, KDD, AAAI, ACL, EMNLP 등 탑티어 학회 논문 게재를 목표로 합니다.
                    </p>
                    <p className="text-[16px] md:text-[18px] font-normal text-gray-800 leading-relaxed tracking-normal">
                        해당 주제에 관심 있는 대학원 지망생과 학부 연구생은 언제든지 <span className="font-semibold">bkoh@konkuk.ac.kr (오병국 교수)</span>로 문의해 주세요.
                        <br />
                        체계적인 연구역량 향상을 위해 선별된 핵심 논문 <Link href="/board/study" className="group text-brand-primary underline-offset-4 hover:underline hover:decoration-1">
                            스터디
                            <svg className="w-[0.66em] h-[0.66em] ml-0.5 inline opacity-60 group-hover:opacity-100" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                            </svg>
                        </Link>를 통해 충분히 성장할 수 있는 기회를 제공합니다.
                    </p>
                    <Link href='/contact/hiring'
                        className="px-6 py-2 bg-green-800 hover:bg-[#f4f4f4] border-2 border-green-800 hover:text-green-800 text-white font-semibold rounded-lg shadow-lg transition duration-300">
                        Read More
                    </Link>
                </div>
            </div>
            {/* <div className="max-w-screen-2xl mx-auto bg-gray-100">
                <div className="max-w-screen-xl mx-auto flex flex-col items-center justify-center text-center space-y-8
                                py-8 md:py-16 px-3 md:px-5">
                    <p className="font-bold tracking-tighter text-[28px] md:text-[36px]">
                        ✨ Now Hiring (Q&A) ✨
                    </p>

                    <p className="text-[16px] md:text-[18px] font-normal text-gray-800 leading-[1.8] tracking-normal">
                        We are currently seeking <span className="highlight">talented and passionate students (MS/PhD) as well as undergraduate research interns.</span> 
                        {' '}<br className="hidden md:inline" />
                        Please feel free to contact us at <span className="font-semibold">bkoh@konkuk.ac.kr (오병국 교수)</span> if you are interested in joining our team.
                    </p>

                    <p className="text-[16px] md:text-[18px] font-normal text-gray-800 leading-[1.8] tracking-normal">
                        본 연구실은 <span className="highlight">그래프를 활용한 지식기반 지능형 시스템</span>을 핵심적으로 연구하고 있습니다. 
                        {' '}<br className="hidden md:inline" />
                        그래프는 복잡한 데이터와 지식 간의 관계/규칙/제약사항 등을 명확하게 표현하고 탐색하는 핵심 기술로, 
                        {' '}<br className="hidden md:inline" />
                        딥러닝 모델의 해석 가능성과 신뢰성을 크게 향상시킬 수 있습니다.
                        {' '}<br className="hidden md:inline" />
                        이를 통해 <span className="highlight">자연어처리, 추천시스템, 이상탐지 등 다양한 딥러닝 응용 분야</span>에서 기존 기술의 한계를 극복하고,
                        {' '}<br className="hidden md:inline" />
                        데이터와 지식을 효과적으로 통합하여 보다 정교하고 제어 가능한 추론과 의사결정 능력을 제공합니다.
                    </p>

                    <p className="text-[16px] md:text-[18px] font-normal text-gray-800 leading-[1.8] tracking-normal">
                        해당 주제에 관심 있는 대학원 지망생과 학부 연구생은 언제든지 <span className="font-semibold">bkoh@konkuk.ac.kr (오병국 교수)</span>로 문의해 주세요.
                        {' '}<br className="hidden md:inline" />
                        체계적인 연구역량 향상을 위해 선별된 핵심 논문 <Link href="/board/study" className="group text-brand-primary underline-offset-4 hover:underline hover:decoration-1">
                            스터디
                            <svg className="w-[0.66em] h-[0.66em] ml-0.5 inline opacity-60 group-hover:opacity-100" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                            </svg>
                        </Link>를 통해 충분히 성장할 수 있는 기회를 제공합니다.
                    </p>

                    <div className="text-[16px] md:text-[18px] font-normal text-gray-800 leading-[1.8] tracking-normal flex flex-col text-left mb-6">
                        <p className="font-semibold mb-2">
                            [연구지원]
                        </p>
                        <ul className="list-disc ml-6 space-y-2">
                            <li>최신 연구 주제 중심의 정기적인 논문 스터디 운영</li>
                            <li>연구 주제 참여 및 우수 논문 공동 저자 기회 제공</li>
                            <li>연구 성과에 따른 장려금 및 인센티브 지원</li>
                            <li>국내외 학술대회 발표 및 논문 게재 시 등록비, 출장비 지원</li>
                            <li>고성능 컴퓨팅 장비, GPU 서버, 연구용 소프트웨어 등 인프라 제공</li>
                            <li>진로 탐색 및 연구 역량 향상을 위한 맞춤형 멘토링</li>
                        </ul>
                    </div>

                    <Link href='/contact/hiring'
                        className="px-6 py-2 bg-green-800 hover:bg-[#f4f4f4] border-2 border-green-800 hover:text-green-800 text-white font-semibold rounded-lg shadow-lg transition duration-300">
                        Read More
                    </Link>
                </div>
            </div> */}

            {/* 연구 키워드 설명 창. "Explore Our Research Topics"의 Approaches 카드에서 (i)가 붙은 낱말(#id)을 누르면 열린다. Topics 페이지와 같은 창이다. */}
            <TopicKeywordDialog />
        </>
    )
}
