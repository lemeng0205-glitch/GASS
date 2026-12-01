// v0.1.0 | 2026-12-01 | 查詢保固 API（Email＋訂單編號）
// 安全：只用 POST（不放網址）；兩個都對才回傳；只回產品、收到日、到期日、狀態（＋通路給帶入用）；
//       查不到只有一種回應（不分 Email 有沒有登錄過，都是同一個查詢）；同來源 10 分鐘 10 次、全站 10 分鐘 300 次；log 不印 Email 與訂單編號。
import { NextResponse } from 'next/server'
import { clientIp, lookupWarranty, parseLookup, tooManyFromIp } from '@/lib/globalWarranty'

const TEN_MIN = 600_000

export async function POST(req: Request) {
  let body: unknown
  try { body = await req.json() } catch { return NextResponse.json({ ok: false, error: 'bad_request' }, { status: 400 }) }
  const input = parseLookup(body)
  if (!input.ok) return NextResponse.json({ ok: false, errors: input.errors }, { status: 400 })
  if (tooManyFromIp('lookup', clientIp(req.headers), 10, TEN_MIN) || tooManyFromIp('lookup', '*', 300, TEN_MIN)) {
    return NextResponse.json({ ok: false, error: 'rate' }, { status: 429 })
  }
  try {
    const items = await lookupWarranty(input.value)
    return NextResponse.json({ ok: true, items }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (e) {
    console.error('global lookup failed:', String((e as Error)?.message ?? e).replace(/[^\s@]+@[^\s@]+/g, '<email>'))
    return NextResponse.json({ ok: false, error: 'server' }, { status: 500 })
  }
}
