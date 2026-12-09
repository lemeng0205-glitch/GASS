// v0.2.0 | 2026-12-09 | /country/<代碼> 內部 rewrite 到靜態頁 /<語言>/country/<代碼>（ISR 快取，不經函式冷啟動）；對外網址與 ?lang= 用法不變
// v0.1.0 | 2026-11-06 | 算出本次請求的語言，放進請求標頭 x-eip-lang，讓頁面內容與 <html lang> 用同一個答案
import { NextResponse, type NextRequest } from 'next/server'
import { LANG_COOKIE, LANG_HEADER, resolveLang } from '@/lib/lang'

const COUNTRY_PATH = /^\/country\/([^/]+)\/?$/

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl
  const lang = resolveLang(
    pathname,
    req.nextUrl.searchParams.get('lang'),
    req.cookies.get(LANG_COOKIE)?.value,
    req.headers.get('accept-language'),
  )

  // 國家頁：語言在這裡決定，改成路徑交給靜態頁。快取依「改寫後的路徑」，所以中英各一份
  const m = COUNTRY_PATH.exec(pathname)
  if (m) {
    const url = req.nextUrl.clone()
    url.pathname = `/${lang}/country/${m[1]}`
    url.search = ''
    return NextResponse.rewrite(url)
  }

  const headers = new Headers(req.headers)
  headers.set(LANG_HEADER, lang)   // 一律覆寫，避免外部自行帶入
  return NextResponse.next({ request: { headers } })
}

// 只處理頁面；API、靜態檔案、Next 內部資源不經過
export const config = { matcher: ['/((?!api|_next|portal|.*\\..*).*)'] }
