// v0.4.0 | 2026-12-01 | 產品依國家檢查（產品總覽：說明書指定的國家）
// v0.3.0 | 2026-12-01 | 第二輪調整：收到產品日、不寄信、不回傳編號（只回到期日）；欄位錯誤回傳欄位名稱
// v0.2.0 | 2026-11-26 | 產品清單改讀資料庫（業務在 ERP 維護）
// v0.1.0 | 2026-11-25 | 全球保固登錄 API：驗證 → 防濫用 → 寫入 warranty_registrations
import { NextResponse } from 'next/server'
import { clientIp, createRegistration, parseRegistration, tooManyFromIp, tooManyGlobal } from '@/lib/globalWarranty'
import { productNamesFor } from '@/lib/globalWarrantyProducts'
import { addDays, warrantyUntil } from '@/lib/gwRules'

export async function POST(req: Request) {
  let body: unknown
  try { body = await req.json() } catch { return NextResponse.json({ ok: false, error: 'bad_request' }, { status: 400 }) }
  // 防機器人：隱藏欄位有值就假裝成功（不寫入），回應格式與真的成功相同
  if (typeof body === 'object' && body !== null && (body as { website?: unknown }).website) {
    const d = (body as { receivedDate?: unknown }).receivedDate
    const base = typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : addDays(new Date().toISOString().slice(0, 10), 0)
    return NextResponse.json({ ok: true, warranty_until: warrantyUntil(base) })
  }
  // 產品要在所選國家的清單裡（與表單同一份清單）
  const country = typeof body === 'object' && body !== null ? String((body as { country?: unknown }).country ?? '') : ''
  const products = await productNamesFor(country)
  const input = parseRegistration(body, products)
  if (!input.ok) return NextResponse.json({ ok: false, errors: input.errors }, { status: 400 })
  try {
    if (tooManyFromIp('reg', clientIp(req.headers), 10) || await tooManyGlobal('warranty_registrations', 60)) {
      return NextResponse.json({ ok: false, error: 'rate' }, { status: 429 })
    }
    return NextResponse.json(await createRegistration(input.value))
  } catch (e) {
    console.error('global register failed:', String((e as Error)?.message ?? e).replace(/[^\s@]+@[^\s@]+/g, '<email>'))
    return NextResponse.json({ ok: false, error: 'server' }, { status: 500 })
  }
}
