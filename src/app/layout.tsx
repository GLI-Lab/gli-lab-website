import "./globals.css";
import {Metadata} from "next";

export const generateMetadata = async (): Promise<Metadata> => {
    return getMetadata({
        title: `Home`,
        asPath: '/',
    });
};

import {pretendard} from "./fonts"
import { Analytics } from "@vercel/analytics/next"
import { SpeedInsights } from "@vercel/speed-insights/next"
import { getMetadata } from "@/lib/GetMetadata";
import Header from "@/components/Header";
import ScrollToTop from "@/components/ScrollToTop";
import ScrollResetOnNavigate from "@/components/ScrollResetOnNavigate";
import Footer from "@/components/Footer";
import ChatWidget from "@/components/Chat/ChatWidget";
import { getChatExamples, getChatProfilePages } from "@/data/loaders";

// min-h-screen: 클래스를 사용해 최소 높이를 브라우저 창의 높이와 같게 설정
// flex-grow   : <main>이 부모 컨테이너 <body>의 여유 공간을 모두 차지하도록 함
//               (<Footer/>가 맨 아래에 붙어있게 됨)
export default async function RootLayout({children,}:
    Readonly<{children: React.ReactNode;}>) {
    // 챗봇 대화창의 예시 질문 풀 (src/data/chat-examples.yaml). 서버에서 읽어 넘기고, 그중 무엇을 보여 줄지는 브라우저의 ChatWidget이 고른다.
    // 읽지 못하면 빈 목록이 오고 (예외를 던지지 않는다), 그때 ChatWidget은 코드에 적힌 예시 질문을 보여 준다.
    // 멤버 프로필 페이지의 경로와 이름. 대화창이 답변 속의 프로필 링크를 "아이콘 + 그 멤버의 이름"으로 그리는 데 쓴다 (LinkedText.tsx).
    // 이것도 읽지 못하면 빈 목록이 오고, 그때 프로필 링크에는 "Members"가 적힌다.
    const [chatExamples, chatProfilePages] = await Promise.all([getChatExamples(), getChatProfilePages()]);
    return (
        <html lang="en" className={`${pretendard.variable}`}>
            {/* <body className={`flex flex-col min-h-screen min-w-[370px] text-body`}> */}
            <body className={`flex flex-col min-h-screen text-body`}>
                <Analytics/>
                <SpeedInsights/>
                <Header/>
                <ScrollToTop />
                <main className="flex-grow pb-40">
                    {children}
                </main>
                <ScrollResetOnNavigate />
                <Footer/>
                <ChatWidget examples={chatExamples} profilePages={chatProfilePages}/>
            </body>
        </html>
    );
}
