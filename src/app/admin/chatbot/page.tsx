import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';

import { ChatLogAdmin } from '@/components/Admin/ChatLogAdmin';
import { ADMIN_PASSWORD_MIN_LENGTH, isAdminAuthorization, isAdminConfigured } from '@/lib/adminAuth';
import { CURRENT_DATASET } from '@/lib/chat/store';
import { readChatAdminData, readChatAdminSettings } from '@/lib/chatAdmin';
import { isChatDataset, isLogDay } from '@/lib/chatAdminShared';
import { IS_DEV_SERVER } from '@/lib/viewStore';

/**
 * 관리자용 챗봇 화면. 방문자가 챗봇에 한 질문과 답변을 날짜별로 읽고, 지운다.
 *   - 주소: /admin/chatbot/  (메뉴에는 연결하지 않는다)
 *   - 접근: 관리자 아이디와 비밀번호가 필요하다. 로그인 창은 `src/proxy.ts`가 띄우고, 여기서 한 번 더 확인한다.
 *   - 데이터: 운영 기록과 개발용 기록 중 하나를 골라 본다 (?data=production | development).
 *     주소에 없으면 이 서버가 쌓는 쪽을 보여 준다. 배포된 사이트는 운영, 로컬 개발 서버는 개발용이다.
 *     두 기록이 같은 Redis에 있어서 어느 쪽에서든 둘 다 볼 수 있다.
 *   - 날짜: 한 번에 하루치를 펼쳐 본다 (?day=2026-11-30, 한국 날짜). 주소에 없으면 오늘이다.
 * 기록이 어떻게 쌓이는지는 `src/lib/chat/log.ts`에 있다.
 */

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Chatbot | Admin',
  // 검색엔진이 수집하지 않게 한다 (비밀번호로 막혀 있지만 겹쳐 둔다)
  robots: { index: false, follow: false, nocache: true },
};

interface AdminChatbotPageProps {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}

export default async function AdminChatbotPage({ searchParams }: AdminChatbotPageProps) {
  if (!isAdminConfigured()) {
    // 운영에서는 페이지가 없는 것처럼 답한다. 로컬 개발 서버에서만 무엇을 설정해야 하는지 알려 준다.
    if (!IS_DEV_SERVER) notFound();
    return (
      <div className="max-w-screen-md mx-auto px-4 pt-12">
        <h1 className="text-2xl font-medium mb-4">관리자 로그인이 설정되지 않았습니다</h1>
        <p className="leading-relaxed">
          <code>.env.local</code>에 <code>ADMIN_USERNAME</code>(아이디)과 <code>ADMIN_PASSWORD</code>(비밀번호,{' '}
          {ADMIN_PASSWORD_MIN_LENGTH}자 이상)를 모두 넣으면 이 화면이 열립니다. 배포된 사이트에서 쓰려면 Vercel의 Environment
          Variables에도 같은 이름으로 추가해야 합니다.
        </p>
      </div>
    );
  }

  const requestHeaders = await headers();
  if (!isAdminAuthorization(requestHeaders.get('authorization'))) notFound();

  const { data: dataParam, day: dayParam } = await searchParams;
  const dataset = isChatDataset(dataParam) ? dataParam : CURRENT_DATASET;

  const data = await readChatAdminData(dataset, isLogDay(dayParam) ? dayParam : null);

  if (!data) {
    return (
      <div className="max-w-screen-md mx-auto px-4 pt-12">
        <h1 className="text-2xl font-medium mb-4">기록 저장소를 읽지 못했습니다</h1>
        <p className="leading-relaxed">
          환경변수 <code>UPSTASH_REDIS_REST_URL</code>, <code>UPSTASH_REDIS_REST_TOKEN</code>이 설정되어 있는지 확인하고
          다시 열어 보세요. 이 값이 없으면 대화 기록이 남지 않고, 사용 한도도 걸리지 않습니다.
        </p>
      </div>
    );
  }

  // key: 데이터나 날짜를 바꾸면 열려 있던 확인 창·검색어·알림을 버리고 새로 그린다 (다른 기록에 대한 것이므로)
  return (
    <ChatLogAdmin key={`${dataset}/${data.day}`} data={data} settings={readChatAdminSettings()} />
  );
}
