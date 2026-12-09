// v0.3.0 | 2026-12-03 | 頁首右側加「返回」按鈕（回台灣服務中心）
// v0.2.0 | 2026-12-03 | 看起來像同一個網頁：表單滿版、整頁只有一層捲動、桌機把嵌入框的捲軸裁到畫面外
// v0.1.0 | 2026-12-03 | 台灣保固登錄：先只換網址（取代 WordPress 頁），內容仍是原本的 Google Apps Script 表單，嵌在本站
// 資料與功能都不變（仍寫入原 Google 試算表）。之後改成自建表單時，網址 /tw/warranty 不用換。
// 嵌入框高度＝畫面扣掉頁首（不能設得比畫面高，表單裡的確認／查詢彈窗是以嵌入框置中）。
// 這一頁的 CSP 只多放行 Google 兩個網域的 iframe（next.config.mjs）。
import PortalHeader from '@/components/PortalHeader'
import { getLang } from '@/lib/serverLang'
import { TW_WARRANTY_FORM } from '@/lib/portalConfig'

export const metadata = { title: '保固登錄' }

export default async function Page() {
  const lang = await getLang()
  return (
    <div className="fixed inset-0 flex flex-col bg-[#f9f9f9]">
      <PortalHeader lang={lang} path="/tw/warranty" solid hideLang back={{ href: '/tw', label: '回上一頁' }} />
      <main className="relative flex-1 overflow-hidden">
        <h1 className="sr-only">eiP 產品保固登錄</h1>
        {/* 有滑鼠的裝置：寬度多 18px，把嵌入框右側捲軸裁掉（滾輪照常可捲）；手機捲軸本來就是隱藏式 */}
        <iframe src={TW_WARRANTY_FORM} title="產品保固服務系統"
          className="absolute left-0 top-0 h-full w-full border-0 [@media(pointer:fine)]:w-[calc(100%+18px)]" />
      </main>
    </div>
  )
}
