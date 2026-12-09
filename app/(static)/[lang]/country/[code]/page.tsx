// v0.4.0 | 2026-12-09 | 改為靜態產生＋快取（ISR）：語言從網址 /[lang]/country/<代碼> 取得（middleware 把 /country/<代碼> 內部 rewrite 過來，對外網址不變）。不再讀請求標頭，所以沒有冷啟動、切語言直接拿現成頁面
//   ERP 改資料時，lib/publicCache 的 revalidateTag 會一併讓這些頁面失效；5 分鐘是保底。
// v0.3.0 | 2026-11-26 | 保固登錄／諮詢維修表單直接嵌在頁面內（產品清單讀 warranty_products）
// v0.2.0 | 2026-11-26 | 資料改用 lib/publicCache 的快取版本、並行查詢（原本開頁 4～5 秒）
// v0.1.0 | 2026-11-18 | 各國服務頁 /country/<代碼>：顯示專員指定給該國的說明書（沒有專屬版本的產品用「全部海外」版）
// /country/intl = 地圖上沒列出的其他國家，只顯示「全部海外」的說明書。
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import RegionPage from '@/components/RegionPage'
import { COPY, US_LINKS, type L10n } from '@/lib/portalConfig'
import { INTL, countryName, isCountryPage, type Country } from '@/lib/countries'
import { cachedCatalog, cachedCountries, cachedTemplates } from '@/lib/publicCache'
import { getFormProducts } from '@/lib/globalWarrantyProducts'

type Props = { params: Promise<{ lang: string; code: string }> }

export const revalidate = 300

// 建置時不預先產生（避免建置當下資料庫連不上或超量就讓整個部署失敗）：每個國家×語言第一次被開啟時產生並快取，之後都是現成頁面。
// 部署後跑一次暖機（逐一開啟各國中英頁）即可讓第一位訪客也不用等。
export function generateStaticParams() { return [] }

function titleFor(code: string, list: Country[]): L10n {
  const n = countryName(code, list)
  if (code === INTL || !n) return COPY.usTitle
  return { zh: `${n.zh}${COPY.countrySuffix.zh}`, en: `${n.en} ${COPY.countrySuffix.en}` }
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { code } = await params
  const list = await cachedCountries()
  return isCountryPage(code, list) ? { title: `${titleFor(code, list).en} | eiP` } : {}
}

export default async function Page({ params }: Props) {
  const { lang: rawLang, code } = await params
  if (rawLang !== 'zh' && rawLang !== 'en') notFound()
  const lang = rawLang
  const list = await cachedCountries()
  if (!isCountryPage(code, list)) notFound()
  const [groups, templates, products] = await Promise.all([cachedCatalog(code, lang), cachedTemplates(code), getFormProducts()])
  const warranty = { products: products.all, byCountry: products.byCountry, country: code, supportEmail: process.env.WARRANTY_SUPPORT_EMAIL?.trim() || undefined }
  return <RegionPage lang={lang} path={`/country/${code}`} title={titleFor(code, list)} sub={COPY.usSub} links={US_LINKS} groups={groups} templates={templates} warranty={warranty} />
}
