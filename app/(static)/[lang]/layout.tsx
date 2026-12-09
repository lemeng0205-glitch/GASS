// v0.1.0 | 2026-12-09 | 靜態頁面外框：語言來自網址 /zh、/en（由 middleware 內部 rewrite 過來，對外網址不變），不讀請求標頭 → 可預先產生並快取（ISR）
// 語言是否為 zh／en 由各頁面自己檢查（page 內 notFound）。
// 與 app/(site)/layout.tsx 是兩個獨立的根外框；這裡的頁面絕對不能呼叫 headers()／cookies()／getLang()，否則整頁又變回動態。
import type { Metadata, Viewport } from 'next'
import '../../globals.css'

type Props = { children: React.ReactNode; params: Promise<{ lang: string }> }

export async function generateMetadata({ params }: Pick<Props, 'params'>): Promise<Metadata> {
  const { lang } = await params
  return {
    title: 'eiP 全球服務中心 | Global Service Center',
    description: lang === 'en'
      ? 'eiP product manuals, warranty registration and support'
      : 'eiP 產品說明書、保固登錄與售後服務',
  }
}
export const viewport: Viewport = { width: 'device-width', initialScale: 1 }

export default async function StaticRootLayout({ children, params }: Props) {
  const { lang } = await params
  return (
    <html lang={lang === 'en' ? 'en' : 'zh-Hant'}>
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  )
}
