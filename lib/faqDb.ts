// v0.1.0 | 2026-12-01 | 各產品的 FAQ 網址（warranty_faq_links，以說明書 slug 為主鍵，各語言共用）
// 讀取失敗（例如 018 還沒執行）一律當作「都沒有設定」，網站照常顯示（只是沒有 FAQ 按鈕）。
// 只接受 https:// 開頭：儲存時檢查、輸出時再檢查一次。只能在伺服器端使用。
import 'server-only'
import { rest } from './supabaseRest'
import { isSlug } from './mediaConfig'

const TABLE = 'warranty_faq_links'
export const FAQ_MAX = 500

/** 合法的 FAQ 網址：https://、沒有空白與控制字元、長度上限；不合法回 null */
export function safeFaqUrl(v: unknown): string | null {
  if (typeof v !== 'string') return null
  const s = v.trim()
  if (!s || s.length > FAQ_MAX || /[\s\u0000-\u001f\u007f]/.test(s)) return null
  try {
    const u = new URL(s)
    return u.protocol === 'https:' && u.hostname ? s : null
  } catch { return null }
}

export interface FaqLink { slug: string; faqUrl: string; updatedBy: string | null; updatedAt: string }

export async function getFaqLinks(): Promise<Map<string, FaqLink>> {
  try {
    const r = await rest<Array<{ slug: string; faq_url: string; updated_by: string | null; updated_at: string }>>(`${TABLE}?select=slug,faq_url,updated_by,updated_at`)
    if (r.ok && Array.isArray(r.data)) {
      return new Map(r.data.filter(x => safeFaqUrl(x.faq_url)).map(x => [x.slug, { slug: x.slug, faqUrl: x.faq_url, updatedBy: x.updated_by, updatedAt: x.updated_at }]))
    }
  } catch { /* 表不存在等：當作都沒有 */ }
  return new Map()
}

type Result = { error?: string; status?: number }
const missing = (r: { status: number; code?: string }) => r.status === 404 || r.code === '42P01' || r.code === 'PGRST205'

/** 設定（url 有值）或清空（url 空白）某產品的 FAQ 網址 */
export async function setFaqLink(slug: string, url: string, actor: string): Promise<Result> {
  if (!isSlug(slug)) return { error: '產品編號不正確', status: 400 }
  if (!url.trim()) {
    const r = await rest(`${TABLE}?slug=eq.${slug}`, { method: 'DELETE' })
    return r.ok ? {} : { error: missing(r) ? 'FAQ 表還沒建立（請先執行 018_warranty_faq_links.sql）' : '清空失敗', status: 502 }
  }
  const safe = safeFaqUrl(url)
  if (!safe) return { error: `網址要以 https:// 開頭、不能有空白，最長 ${FAQ_MAX} 字`, status: 400 }
  const r = await rest(TABLE, {
    method: 'POST', upsert: true,
    body: { slug, faq_url: safe, updated_by: actor.slice(0, 64), updated_at: new Date().toISOString() },
  })
  return r.ok ? {} : { error: missing(r) ? 'FAQ 表還沒建立（請先執行 018_warranty_faq_links.sql）' : '儲存失敗', status: 502 }
}
