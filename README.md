<p align="center">
  <a href="https://gli.konkuk.ac.kr/"><img src="public/images/logo/GLI_opengraph_2000x1050-trim.jpg" alt="GLI Lab, Konkuk University" width="300"></a>
</p>

# Graph & Language Intelligence (GLI) Lab

건국대학교 컴퓨터공학부 **GLI Lab**의 홈페이지 **[gli.konkuk.ac.kr](https://gli.konkuk.ac.kr/)** 를 만드는 저장소입니다.

> Unifying Graph & Language Intelligence toward knowledge-driven AI, enabling human-like reasoning for the future of AGI.

[연구실 소개](#연구실-소개) · [연구 주제](#연구-주제) · [홈페이지 소개](#홈페이지-소개) · [English](#english)

## 연구실 소개

GLI Lab은 그래프와 텍스트 기반의 인공지능 기술을 연구개발하고 새로운 응용방법(언어모델·그래프 융합, 그래프 예측·분석, 자연어처리, 추천시스템, 이상탐지 등)을 찾아내는 것을 목적으로 합니다.

- **그래프**는 다출처 실세계 데이터(real-world data) 속 엔티티 간의 관계, 규칙, 제약사항 등을 명확하게 구조화하고 잠재적 지식을 탐색할 수 있습니다.
- **텍스트**는 인간의 방대한 지식과 정보를 담고 있으며, 이로부터 맥락, 의도, 뉘앙스 등 인간 언어 고유의 통찰(human language insight)을 추출·분석할 수 있습니다.

그래프 지능(Graph Intelligence)을 통해 실세계 데이터의 구조와 관계를 체계적으로 포착하고, 언어 지능(Language Intelligence)을 통해 인간의 의미 해석과 맥락 이해를 결합함으로써, 기존 딥러닝 방법론에 Graph-Language Intelligence를 융합하여, 지식 중심의 추론 가능한 Knowledge-driven AI를 구현하기 위한 그래프 기반 딥러닝의 원천기술을 다방면으로 연구개발하는 것을 목표로 합니다.

## 연구 주제

### Approaches (방법론)

| 주제 | 내용 | 연구 키워드 |
| --- | --- | --- |
| **Graph Intelligence**<br>그래프 표현학습 | 노드, 엣지, 서브그래프 등 다양한 레벨에서 복잡한 관계와 구조를 표현하고 분석합니다. 이를 위해, 그래프 신경망(GNN), 지식그래프 임베딩 등 딥러닝 기반 그래프 표현학습 방법론을 심층 탐구합니다. | [Knowledge Graph Foundation Model (KGFM)](https://gli.konkuk.ac.kr/research/topics/#kgfm)<br>[Prior-Fitted Networks (PFN)](https://gli.konkuk.ac.kr/research/topics/#pfn)<br>[Joint Embedding Predictive Architecture (JEPA)](https://gli.konkuk.ac.kr/research/topics/#jepa)<br>[Test-Time Training (TTT)](https://gli.konkuk.ac.kr/research/topics/#ttt) |
| **Language Intelligence**<br>대형 언어모델 | 대규모 텍스트로부터 언어의 의미와 맥락을 깊이 이해하고, 일관된 추론과 생성을 가능하게 합니다. 이를 위해, LLM 에이전트의 지식 통합과 뉴로심볼릭 추론, 지식 증류, 스스로 진화하는 에이전트를 연구합니다. | [On-Policy Distillation (OPD)](https://gli.konkuk.ac.kr/research/topics/#opd)<br>[Neuro-Symbolic Reasoning](https://gli.konkuk.ac.kr/research/topics/#neuro-symbolic-reasoning)<br>[Latent Reasoning](https://gli.konkuk.ac.kr/research/topics/#latent-reasoning)<br>[Self-Evolving Agents](https://gli.konkuk.ac.kr/research/topics/#self-evolving-agents) |
| **Graph-Language Fusion**<br>그래프·언어모델 통합 | 그래프의 구조적 지식과 언어모델의 생성·추론 능력을 결합하여, 외부 지식을 활용하고 도메인에 적응하는 더 신뢰할 수 있는 AI를 구현합니다. 이를 위해, GraphRAG, Graph Agent 등 그래프 구조를 활용한 LLM 상호작용과 지식 기반 응답 생성 방법론을 연구합니다. | [Discrete Flow Matching (DFM)](https://gli.konkuk.ac.kr/research/topics/#dfm)<br>[Graph Tokenization](https://gli.konkuk.ac.kr/research/topics/#graph-tokenization)<br>[GraphRAG & Agentic RAG](https://gli.konkuk.ac.kr/research/topics/#graphrag-agentic-rag)<br>[Agentic Memory](https://gli.konkuk.ac.kr/research/topics/#agentic-memory) |

연구 키워드의 이름을 누르면 홈페이지에서 그 키워드의 설명(핵심, 개념, GLI 연구)과 그림이 열립니다.

### Applications (응용)

| 주제 | 내용 |
| --- | --- |
| **Graph-Centric AI**<br>그래프 분석·예측 | 노드·링크·그래프 수준의 분류와 예측을 통해 복잡한 네트워크 데이터를 실제 문제에 적용합니다. 지식그래프 구축·검증·확장 및 다양한 딥러닝 모델과의 통합을 통해 관계 기반 의사결정을 지원합니다. |
| **Language-Centric AI**<br>자연어처리 | 질의응답, 정보 검색·추출, 문서 분석 등 핵심 자연어처리 태스크를 다양한 도메인에 적용합니다. 그래프 지식을 결합해 LLM의 환각을 줄이고 일관되고 근거 있는 응답을 생성하기 위한 지식 증강 및 모델 경량화 기법을 함께 탐구합니다. |
| **Recommender Systems**<br>추천시스템 | 사용자–아이템–지식 그래프를 확장해 사용자의 의도와 맥락을 반영하여 설명 가능하고 정확한 추천을 구현합니다. 멀티모달 정보와 대화형 인터페이스를 활용해 사용자 선호를 보다 깊이 이해하는 추천시스템을 연구합니다. |
| **Anomaly Detection**<br>이상탐지 | 네트워크 구조, 사용자 행동, 멀티모달 데이터 등 다양한 소스를 그래프로 모델링하여 이상 패턴을 탐지합니다. 행위 간 상관관계와 맥락 정보를 반영함으로써 기존 방법으로는 포착하기 어려운 복합적 이상을 식별합니다. |

주제별 세부 항목은 [Vision and Topics](https://gli.konkuk.ac.kr/research/topics/) 페이지에 있습니다.

## 홈페이지 소개

[gli.konkuk.ac.kr](https://gli.konkuk.ac.kr/)에서 연구실의 사람, 연구, 성과, 소식을 볼 수 있습니다.

| 메뉴 | 볼 수 있는 것 |
| --- | --- |
| People | [Members](https://gli.konkuk.ac.kr/people/members/) 현재 멤버 · [Alumni](https://gli.konkuk.ac.kr/people/alumni/) 졸업생 · [Directory](https://gli.konkuk.ac.kr/people/directory/) 전체 명단 |
| Research | [Vision and Topics](https://gli.konkuk.ac.kr/research/topics/) 연구 비전과 주제 · [Projects](https://gli.konkuk.ac.kr/research/projects/) 연구 과제 |
| Publications | [Papers](https://gli.konkuk.ac.kr/publications/papers/) 논문 · [Patents](https://gli.konkuk.ac.kr/publications/patents/) 특허 |
| Board | [News](https://gli.konkuk.ac.kr/board/news/) 연구실 소식 · [Seminar](https://gli.konkuk.ac.kr/board/seminar/) 세미나 발표와 발표 자료 · [Gallery](https://gli.konkuk.ac.kr/board/gallery/) 연구실 사진 · [Study](https://gli.konkuk.ac.kr/board/study/) 논문 읽기와 스터디 모임 · [Lectures](https://gli.konkuk.ac.kr/board/lectures/) 학기별 강의 · [Resources](https://gli.konkuk.ac.kr/board/resources/) 참고 사이트 모음 |
| Contact | [Hiring](https://gli.konkuk.ac.kr/contact/hiring/) 모집 안내와 Q&A · [Email & Location](https://gli.konkuk.ac.kr/contact/information/) 이메일과 위치 |

홈페이지에서 눈여겨볼 것:

- **챗봇 "수리"**: 화면 오른쪽 아래에 있는 독수리입니다. 연구실에 대해 물으면 답하고, 관련된 페이지의 링크를 함께 알려 줍니다. 교수의 좌우명 "날뛰어라"를 담은 캐릭터입니다.
- **연구 키워드 설명 창**: Topics 페이지와 메인 페이지에서 ⓘ가 붙은 키워드를 누르면 설명과 그림 두 장이 뜹니다.
- **항목마다 있는 주소**: 멤버 프로필, 갤러리 앨범, 논문과 특허는 하나하나에 주소가 있습니다. 링크를 메신저에 붙이면 그 항목의 제목과 설명이 카드로 보입니다.

만든 방법:

- Next.js, React, TypeScript, Tailwind CSS로 만들었습니다. 멤버, 논문, 소식 같은 내용은 YAML 파일로 관리하고, 코드를 GitHub에 올리면 Vercel이 자동으로 배포합니다.
- 챗봇은 OpenAI의 모델을 API로 불러서 답합니다. 검색(RAG)을 쓰지 않고, 연구실 정보를 정리한 글을 지시문에 통째로 넣는 방식입니다.
- 개발과 업데이트는 오병국 교수가 직접 맡고 있습니다.

내용을 고치는 방법과 실행·배포 방법은 **[README-Guide.md](README-Guide.md)** 에 있습니다.

## English

**Graph & Language Intelligence (GLI) Lab**, Computer Science & Engineering, Konkuk University: [gli.konkuk.ac.kr](https://gli.konkuk.ac.kr/)

We aim to overcome the limitations of conventional deep learning by unifying Graph Intelligence and Language Intelligence — structuring real-world data through graphs and capturing human language insight through language models.

We strive for technological innovation across various real-world applications such as explainable and conversational recommendations, information retrieval and extraction, and trustworthy response generation. To achieve this, we actively research and develop advanced methods including Graph Neural Networks (GNNs), multimodal and knowledge-enhanced Large Language Models (LLMs), Synergizing LLMs and Graphs techniques, GraphRAG, and LLM-based agents, aiming toward knowledge-enhanced intelligent systems.

- **Approaches**: Graph Intelligence · Language Intelligence · Graph-Language Fusion
- **Applications**: Graph-Centric AI · Language-Centric AI · Recommender Systems · Anomaly Detection

This repository holds the code and the content of the lab's website. The maintenance guide ([README-Guide.md](README-Guide.md)) is written in Korean.
