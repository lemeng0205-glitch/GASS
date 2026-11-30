// v0.1.0 | 2026-11-30 | 各國說明書顯示順序（warranty_display_order）：讀取、一次寫多國、恢復預設
// 讀取失敗（例如 015 還沒執行）一律當作「沒有自訂順序」，網站照原本的順序顯示，不會壞。
// 只能在伺服器端使用。放進網址的值都先驗證格式。
import 'server-only'
import { rest } from './supabaseRest'

const TABLE = 'warranty_display_order'
export const COUNTRY_RE = /^[a-z]{2,8}$/
const KEY_RE = /^[a-z0-9][a-z0-9-]{0,79}$/   // 類別 key 與說明書 slug 共用的安全格式

export interface DisplayOrder { country: string; catOrder: string[]; productOrder: string[]; updatedBy: string | null; updatedAt: string }
interface Row { country: string; cat_order: string[]; product_order: string[]; updated_by: string | null; updated_at: string }
const fromRow = (r: Row): DisplayOrder => ({
  country: r.country, catOrder: r.cat_order ?? [], productOrder: r.product_order ?? [], updatedBy: r.updated_by, updatedAt: r.updated_at,
})

export async function getOrder(country: string): Promise<DisplayOrder | null> {
  if (!COUNTRY_RE.test(country)) return null
  try {
    const r = await rest<Row[]>(`${TABLE}?select=*&country=eq.${country}`)
    return r.ok && r.data?.[0] ? fromRow(r.data[0]) : null
  } catch { return null }
}

export async function getAllOrders(): Promise<Map<string, DisplayOrder>> {
  try {
    const r = await rest<Row[]>(`${TABLE}?select=*`)
    if (r.ok && Array.isArray(r.data)) return new Map(r.data.map(x => [x.country, fromRow(x)]))
  } catch { /* 表不存在等：當作都沒有自訂 */ }
  return new Map()
}

/** 整理一串 key：去重、去空白、驗證格式；不合法回 null */
export function cleanKeys(v: unknown, max: number): string[] | null {
  if (!Array.isArray(v) || v.length > max) return null
  const out = [...new Set(v.map(x => (typeof x === 'string' ? x.trim() : '')))]
  return out.every(k => KEY_RE.test(k)) ? out : null
}

type Result = { error?: string; status?: number }

export async function setOrders(countries: string[], catOrder: string[], productOrder: string[], actor: string): Promise<Result> {
  const now = new Date().toISOString()
  const rows = countries.map(country => ({ country, cat_order: catOrder, product_order: productOrder, updated_by: actor.slice(0, 64), updated_at: now }))
  const r = await rest(TABLE, { method: 'POST', upsert: true, body: rows })
  if (!r.ok) return { error: r.status === 404 || r.code === '42P01' ? '排序表還沒建立（請先執行 015_display_order.sql）' : '儲存失敗', status: 502 }
  return {}
}

export async function resetOrders(countries: string[]): Promise<Result> {
  const r = await rest(`${TABLE}?country=in.(${countries.join(',')})`, { method: 'DELETE' })
  return r.ok ? {} : { error: '恢復失敗', status: 502 }
}

/** 依自訂順序排列：有列在順序裡的照順序，沒列到的維持原本的相對順序、排在後面 */
export function byOrder<T>(list: T[], keyOf: (x: T) => string, order: string[] | undefined): T[] {
  if (!order?.length) return list
  const idx = new Map(order.map((k, i) => [k, i]))
  return list
    .map((x, i) => ({ x, i, o: idx.get(keyOf(x)) ?? Number.MAX_SAFE_INTEGER }))
    .sort((a, b) => a.o - b.o || a.i - b.i)
    .map(({ x }) => x)
}
