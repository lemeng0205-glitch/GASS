// v0.7.0 | 2026-12-11 | /tw/reward 好學生領獎表單：與 /tw/warranty 一樣放行 Google 兩個網域的 iframe
// v0.6.0 | 2026-12-03 | /tw/warranty 嵌入台灣保固 Google 表單：只有這一頁放行 Google 兩個網域的 iframe
// v0.5.0 | 2026-11-25 | 移除 /warranty/ 舊版靜態頁的專用 CSP 與轉址（業務決定舊版作廢）
// v0.4.0 | 2026-11-24 | /warranty/（海外保固登錄靜態頁）專用 CSP：connect-src 只在這裡多放行 Google Apps Script 兩個網址；/warranty 轉址到 /warranty/index.html
// v0.3.0 | 2026-11-19 | img-src 放行本站 Supabase 來源（電子模板預覽圖）
// v0.2.0 | 2026-11-18 | /m/<編號>/f/<id>（說明書檔案）不疊本站 CSP，由該路由自己加隔離標頭
// v0.1.0 | 2026-11-04 | 安全標頭（僅正式環境；開發模式 Next 需要 eval）
const isProd = process.env.NODE_ENV === 'production'

// 電子模板預覽圖用本站資料庫的簽名連結顯示 → 只放行這一個來源（不用萬用字元）
let supabaseOrigin = ''
try { supabaseOrigin = process.env.NEXT_PUBLIC_SUPABASE_URL ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).origin : '' } catch {}

const buildCsp = (connectSrc) => [
  "default-src 'self'",
  `img-src 'self' data:${supabaseOrigin ? ' ' + supabaseOrigin : ''}`,
  "style-src 'self' 'unsafe-inline'",
  "script-src 'self' 'unsafe-inline'",
  `connect-src ${connectSrc}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ')
const csp = buildCsp("'self'")
// 台灣保固頁：多放行 Apps Script 表單的 iframe（script.google.com 會再導到 *.googleusercontent.com）
const twWarrantyCsp = `${csp}; frame-src https://script.google.com https://*.googleusercontent.com`

/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  async headers() {
    if (!isProd) return []
    return [
      {
        // 一般頁面：完整的安全標頭。說明書檔案路徑 /m/<編號>/f/<id> 除外（見下一條）
        source: '/((?!m/[^/]+/f/).*)',
        headers: [
          { key: 'Content-Security-Policy', value: csp },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
          { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
        ],
      },
      {
        // 產品圖、logo（檔名不含版本碼，所以不設 immutable）：瀏覽器快取 1 天，之後 7 天內先用舊的、背景更新
        source: '/portal/:path*',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=86400, stale-while-revalidate=604800' }],
      },
      {
        // 放在一般規則之後：同名標頭以後者為準，只覆蓋這一頁的 CSP
        source: '/tw/warranty',
        headers: [{ key: 'Content-Security-Policy', value: twWarrantyCsp }],
      },
      {
        source: '/tw/reward',
        headers: [{ key: 'Content-Security-Policy', value: twWarrantyCsp }],
      },
      {
        // 說明書檔案：HTML 線上說明書由該路由自己加 CSP sandbox（隔離、無身分）、nosniff、Referrer-Policy，
        // 這裡不能再疊一層本站的 CSP，否則會擋掉說明書裡的外部圖片與腳本。其餘標頭照常。
        source: '/m/:slug/f/:id',
        headers: [
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
          { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
        ],
      },
    ]
  },
}
export default nextConfig
