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

// min-h-screen: 클래스를 사용해 최소 높이를 브라우저 창의 높이와 같게 설정
// flex-grow   : <main>이 부모 컨테이너 <body>의 여유 공간을 모두 차지하도록 함
//               (<Footer/>가 맨 아래에 붙어있게 됨)
export default function RootLayout({children,}:
    Readonly<{children: React.ReactNode;}>) {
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
                <ChatWidget/>
            </body>
        </html>
    );
}
