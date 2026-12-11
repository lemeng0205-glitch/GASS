// v0.2.0 | 2026-12-11 | 嵌入框加 credentialless：不帶 Google 登入身分（登入多個帳號的瀏覽器原本會顯示「無法開啟這個檔案」）
// v0.1.0 | 2026-12-11 | 好學生獎勵活動：比照 /tw/warranty，只換網址（取代 WordPress 活動頁），內容是原本的 Google Apps Script 表單，嵌在本站
// 資料與功能都不變。Apps Script 的 doGet 必須設 XFrameOptionsMode.ALLOWALL，否則嵌入框是空白。
// 這一頁的 CSP 只多放行 Google 兩個網域的 iframe（next.config.mjs）。
import PortalHeader from '@/components/PortalHeader'
import { getLang } from '@/lib/serverLang'
import { TW_REWARD_FORM } from '@/lib/portalConfig'

export const metadata = { title: '好學生獎勵活動' }

export default async function Page() {
  const lang = await getLang()
  return (
    <div className="fixed inset-0 flex flex-col bg-[#f9f9f9]">
      <PortalHeader lang={lang} path="/tw/reward" solid hideLang back={{ href: '/tw', label: '回上一頁' }} />
      <main className="relative flex-1 overflow-hidden">
        <h1 className="sr-only">eiP 好學生獎勵計畫</h1>
        {/* 有滑鼠的裝置：寬度多 18px，把嵌入框右側捲軸裁掉（滾輪照常可捲）；手機捲軸本來就是隱藏式 */}
        <iframe src={TW_REWARD_FORM} title="好學生獎勵領取表單" {...{ credentialless: '' }}
          className="absolute left-0 top-0 h-full w-full border-0 [@media(pointer:fine)]:w-[calc(100%+18px)]" />
      </main>
    </div>
  )
}
