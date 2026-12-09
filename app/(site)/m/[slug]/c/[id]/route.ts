// v0.1.0 | 2026-12-01 | 說明書／模板主圖（公開）：每次請求重新簽名再轉址
// 頁面會被快取很久，直接放簽名連結 1 小時後就破圖；這個網址固定不變。只給「已上架」文件的主圖，其餘 404。
import { NextRequest, NextResponse } from 'next/server'
import { MEDIA_BUCKET } from '@/lib/mediaConfig'
import { publishedCoverPath } from '@/lib/mediaDb'
import { storageSignedUrl } from '@/lib/supabaseRest'

export const dynamic = 'force-dynamic'

type Ctx = { params: Promise<{ slug: string; id: string }> }
const notFound = () => new NextResponse('Not Found', { status: 404 })

export async function GET(_req: NextRequest, { params }: Ctx) {
  const { slug: raw, id } = await params
  let slug: string
  try { slug = decodeURIComponent(raw).toLowerCase() } catch { return notFound() }

  const path = await publishedCoverPath(slug, id)
  if (!path) return notFound()
  const signed = await storageSignedUrl(MEDIA_BUCKET, path, 3600)
  if (!signed) return notFound()

  // 轉址本身可快取 10 分鐘（遠短於簽名的 1 小時），減少重簽次數
  const res = NextResponse.redirect(signed, 302)
  res.headers.set('Cache-Control', 'public, max-age=600, s-maxage=600')
  return res
}
