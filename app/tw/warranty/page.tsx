// v0.1.0 | 2026-12-03 | 台灣保固登錄：先只換網址（取代 WordPress 頁），內容仍是原本的 Google Apps Script 表單，嵌在本站
// 資料與功能都不變（仍寫入原 Google 試算表）。之後改成自建表單時，網址 /tw/warranty 不用換。
// 這一頁的 CSP 只多放行 Google 兩個網域的 iframe（next.config.mjs）。
import PortalHeader from '@/components/PortalHeader'
import { getLang } from '@/lib/serverLang'
import { TW_WARRANTY_FORM } from '@/lib/portalConfig'

export const metadata = { title: '保固登錄' }

export default async function Page() {
  const lang = await getLang()
  return (
    <>
      <PortalHeader lang={lang} path="/tw/warranty" solid hideLang />
      <main className="mx-auto max-w-3xl px-0 sm:px-5">
        <h1 className="sr-only">eiP 產品保固登錄</h1>
        <iframe src={TW_WARRANTY_FORM} title="產品保固服務系統" className="block w-full border-0"
          style={{ height: 'calc(100dvh - 66px)', minHeight: 900 }} />
      </main>
    </>
  )
}
