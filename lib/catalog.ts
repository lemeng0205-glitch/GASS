// v0.7.0 | 2026-12-01 | 每個產品帶 FAQ 網址（warranty_faq_links；沒設定就沒有）
// v0.6.1 | 2026-12-01 | 主圖改用固定網址 /m/<slug>/c/<id>（簽名連結 1 小時過期，頁面快取較久會破圖）
// v0.6.0 | 2026-11-30 | 套用各國自訂順序（warranty_display_order：類別順序、產品順序）；可不產生主圖連結（ERP 總覽用）
// v0.5.0 | 2026-11-20 | 說明書卡片主圖：專員上傳的主圖優先
// v0.4.0 | 2026-11-19 | 每個產品都帶語言標籤；語言名稱讀資料庫
// v0.3.0 | 2026-11-19 | 類別清單改由資料庫提供（含英文名稱，海外頁顯示英文）
// v0.2.0 | 2026-11-19 | 說明書類別：依專員指定的類別分組（觸控筆／鍵盤保護殼／自訂），未指定沿用產品設定
// v0.1.0 | 2026-11-18 | 國家頁的說明書清單：由媒體庫自動產生（專員上傳並選了國家就會出現）
// 產品名稱與圖片：portalConfig 的 PRODUCTS 有的用設定；沒有的（新產品）用文件名稱 + eiP 佔位圖。
import 'server-only'
import { COPY, PRODUCTS, manualUrl, type PortalLang } from './portalConfig'
import { getCategories } from './categoryDb'
import { countryLangsOf, docsForCountry } from './countries'
import { getAllCountries } from './countryDb'
import { getLanguages, labelMap } from './languageDb'
import { coverUrl, publishedManuals, type PublicDoc } from './mediaDb'
import { byOrder, getOrder } from './displayOrderDb'
import { getFaqLinks, safeFaqUrl } from './faqDb'
import type { ManualGroup, ManualItem } from '@/components/ManualTabs'

export async function catalogFor(country: string, ui: PortalLang, withImages = true): Promise<ManualGroup[]> {
  const bySlug = new Map<string, PublicDoc[]>()
  for (const d of await publishedManuals()) bySlug.set(d.slug, [...(bySlug.get(d.slug) ?? []), d])

  const langName = labelMap(await getLanguages())
  const langLabel = (l: string) => langName.get(l) ?? l
  const pref = countryLangsOf(country, await getAllCountries())
  const rank = (l: string) => { const i = pref.indexOf(l); return i < 0 ? 99 : i }
  const items: Array<ManualItem & { line: string; order: number }> = []

  for (const [slug, docs] of bySlug) {
    const chosen = docsForCountry(docs, country)
    if (!chosen.length) continue                       // 這個國家沒有指定這個產品 → 不顯示
    const langs = [...new Set(chosen.map(d => d.lang))].sort((a, b) => rank(a) - rank(b))
    const main = chosen.find(d => d.lang === langs[0]) ?? chosen[0]
    const meta = PRODUCTS.find(p => p.slug === slug)
    const item: ManualItem & { line: string; order: number } = {
      slug,
      name: meta ? (ui === 'en' && meta.nameEn ? meta.nameEn : meta.name) : main.title,
      url: manualUrl(slug, country, pref),
      noImage: !meta || !!meta.noImage,
      alts: langs.map(l => ({ label: langLabel(l), url: manualUrl(slug, country, pref, l) })),   // 單一語言也帶（卡片上顯示語言標籤）
      // 專員在媒體庫指定的類別優先；沒指定就用產品設定檔的分類，都沒有歸「其他」
      line: (chosen.find(d => d.category)?.category || meta?.line || 'other') as string,
      order: meta ? PRODUCTS.indexOf(meta) : 10_000,
    }
    // 主圖：專員在 ERP 上傳的優先（主要語言那份優先，沒有就用同產品其他語言的）；沒有才用內建圖片，再沒有顯示 eiP 佔位
    const cd = main.cover_path ? main : chosen.find(d => d.cover_path)
    if (cd?.cover_path && withImages) { item.image = coverUrl(cd.slug, cd.id, cd.cover_path); item.noImage = false }
    items.push(item)
  }

  // FAQ 按鈕只給海外頁（台灣頁不變）
  const [order, faqs] = await Promise.all([getOrder(country), country === 'tw' ? Promise.resolve(new Map()) : getFaqLinks()])
  for (const i of items) { const u = safeFaqUrl(faqs.get(i.slug)?.faqUrl); if (u) i.faq = u }

  // 類別清單來自資料庫（專員在 ERP「類別管理」維護，依排序）；英文介面顯示英文名稱 → 其他
  const cats = await getCategories()
  const known = new Set<string>([...cats.map(c => c.key), 'other'])
  const lines = [
    ...cats.map(c => ({ key: c.key, label: ui === 'en' ? c.nameEn : c.nameZh })),
    { key: 'other', label: COPY.otherGroup[ui] },
  ]
  for (const i of items) if (!known.has(i.line)) i.line = 'other'   // 類別已被刪除／不存在 → 其他
  // 預設順序：類別依「類別管理」的排序、產品依程式內建清單；業務在 ERP 設過該國的順序就以那個為準（沒列到的排在後面）
  return byOrder(lines, g => g.key, order?.catOrder).map(g => ({
    key: g.key,
    label: g.label,
    items: byOrder(
      items.filter(i => i.line === g.key).sort((a, b) => a.order - b.order || a.name.localeCompare(b.name)),
      i => i.slug, order?.productOrder,
    ).map(({ line: _l, order: _o, ...rest }) => rest),
  }))
}
