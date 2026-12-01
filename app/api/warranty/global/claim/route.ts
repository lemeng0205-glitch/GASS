// v0.6.0 | 2026-12-01 | 客人資料改存 ERP（全站每小時上限由 ERP 擋）
// v0.3.0 | 2026-12-01 | 第二輪調整：必填購買通路＋訂單編號、拿掉登錄編號；欄位錯誤回傳欄位名稱
// v0.2.0 | 2026-11-26 | 產品清單改讀資料庫（業務在 ERP 維護）
// v0.1.0 | 2026-11-25 | 諮詢維修（保固申請）API：驗證 → 防濫用 → 寫入 warranty_claims → 通知客服＋寄「已收到」信（失敗不影響申請）
// 回應不透露有沒有對應到保固登錄。
import { NextResponse } from 'next/server'
import { IntakeError } from '@/lib/erpIntake'
import { clientIp, createClaim, fakeClaimNo, parseClaim, tooManyFromIp } from '@/lib/globalWarranty'
import { getOnSaleProducts } from '@/lib/globalWarrantyProducts'

export async function POST(req: Request) {
  let body: unknown
  try { body = await req.json() } catch { return NextResponse.json({ ok: false, error: 'bad_request' }, { status: 400 }) }
  if (typeof body === 'object' && body !== null && (body as { website?: unknown }).website) {
    return NextResponse.json({ ok: true, claimNo: fakeClaimNo() })
  }
  // 諮詢維修：任何販售中的產品都收（從查詢結果帶入的產品可能不在該國清單，不能因此聯繫不到客服）
  const products = new Set((await getOnSaleProducts()).map(p => p.name))
  const input = parseClaim(body, products)
  if (!input.ok) return NextResponse.json({ ok: false, errors: input.errors }, { status: 400 })
  try {
    if (tooManyFromIp('claim', clientIp(req.headers), 5)) {
      return NextResponse.json({ ok: false, error: 'rate' }, { status: 429 })
    }
    return NextResponse.json(await createClaim(input.value))
  } catch (e) {
    if (e instanceof IntakeError && e.code === 'rate') return NextResponse.json({ ok: false, error: 'rate' }, { status: 429 })
    console.error('global claim failed:', String((e as Error)?.message ?? e).replace(/[^\s@]+@[^\s@]+/g, '<email>'))
    return NextResponse.json({ ok: false, error: 'server' }, { status: 500 })
  }
}
