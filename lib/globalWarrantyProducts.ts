// v0.2.0 | 2026-12-01 | 產品總覽：產品連到說明書（manual_slugs，019）；保固表單依國家列出產品，順序跟各國網站排序
//   規則：產品的說明書在這個國家看得到（與國家頁同一套規則 docsForCountry，含「只用 QR、不顯示在網站」的說明書）→ 該國表單列出；
//         產品沒有連任何說明書 → 所有國家都列出；某國算出來一個都沒有 → 退回全部販售中的產品（表單不會出現空選單）。
//   快取鍵換成 v2（舊鍵的資料形狀不同，避免部署後拿到舊快取）；ERP 改產品、說明書國家或排序時都會清除（兩個 tag）。
// v0.1.0 | 2026-11-26 | 全球保固頁的產品清單：讀 warranty_products（業務在 ERP 維護），快取 5 分鐘；ERP 修改時立即清除
// 表還沒建（014 未執行）或讀取失敗時，退回程式內建的清單（lib/globalWarrantyLists.ts），表單不會壞。
import 'server-only'
import { unstable_cache } from 'next/cache'
import { rest } from './supabaseRest'
import { GW_COUNTRIES, GW_PRODUCTS } from './globalWarrantyLists'
import { docsForCountry } from './countries'
import { getAllOrders } from './displayOrderDb'

export const GW_PRODUCTS_TAG = 'warranty-products'
const PORTAL_TAG = 'portal-content'   // 與 lib/publicCache.ts 相同（避免循環 import）
export interface GwProduct { category: string; name: string }
interface Row { name: string; category: string; sort: number; manual_slugs?: string[] | null }
interface Doc { slug: string; lang: string; countries: string[] | null }

async function loadRows(): Promise<Row[]> {
  try {
    let r = await rest<Row[]>('warranty_products?select=name,category,sort,manual_slugs&on_sale=eq.true&order=sort.asc,name.asc')
    if (!r.ok) r = await rest<Row[]>('warranty_products?select=name,category,sort&on_sale=eq.true&order=sort.asc,name.asc')   // 019 還沒執行
    if (r.ok && Array.isArray(r.data)) return r.data
  } catch { /* 用內建清單 */ }
  return GW_PRODUCTS.map((p, i) => ({ ...p, sort: i }))
}

export interface FormProducts { all: GwProduct[]; byCountry: Record<string, GwProduct[]> }

/** 計算各國清單（純函式，方便檢查） */
export function buildFormProducts(rows: Row[], docs: Doc[], orderOf: (code: string) => string[]): FormProducts {
  const all = rows.map(({ name, category }) => ({ name, category }))
  const bySlug = new Map<string, Doc[]>()
  for (const d of docs) bySlug.set(d.slug, [...(bySlug.get(d.slug) ?? []), d])
  const byCountry: Record<string, GwProduct[]> = {}
  for (const { code } of GW_COUNTRIES) {
    const order = orderOf(code)
    const rank = (r: Row) => Math.min(Infinity, ...(r.manual_slugs ?? []).map(s => { const i = order.indexOf(s); return i < 0 ? Infinity : i }))
    const list = rows
      .map((r, i) => ({ r, i }))
      .filter(({ r }) => {
        const slugs = (r.manual_slugs ?? []).filter(s => bySlug.has(s))
        return !slugs.length || slugs.some(s => docsForCountry(bySlug.get(s)!, code).length > 0)
      })
      .sort((a, b) => rank(a.r) - rank(b.r) || a.i - b.i)
      .map(({ r }) => ({ name: r.name, category: r.category }))
    byCountry[code] = list.length ? list : all
  }
  return { all, byCountry }
}

async function load(): Promise<FormProducts> {
  const rows = await loadRows()
  let docs: Doc[] = []
  try {
    const r = await rest<Doc[]>('warranty_media_files?select=slug,lang,countries&kind=eq.manual&scope=eq.global&is_published=eq.true&current_version_id=not.is.null')
    if (r.ok && Array.isArray(r.data)) docs = r.data
  } catch { /* 沒有說明書資料 → 全部國家都列出 */ }
  const orders = await getAllOrders()
  return buildFormProducts(rows, docs, code => (orders.get(code) ?? orders.get('intl'))?.productOrder ?? [])
}

/** 保固表單的產品：全部販售中（all）與各國清單（byCountry）。表單與伺服器端檢查共用 */
export const getFormProducts = unstable_cache(load, ['gw-form-products-v2'], { revalidate: 300, tags: [GW_PRODUCTS_TAG, PORTAL_TAG] })

/** 目前販售中的產品（不分國家） */
export const getOnSaleProducts = async (): Promise<GwProduct[]> => (await getFormProducts()).all

/** 這個國家可以選的產品名稱（伺服器端檢查用；國家不在清單時用全部） */
export async function productNamesFor(country: string): Promise<Set<string>> {
  const p = await getFormProducts()
  return new Set((p.byCountry[country] ?? p.all).map(x => x.name))
}
