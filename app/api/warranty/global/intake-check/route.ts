// 暫時的連線檢查（排錯用，確認後刪除）：只回報卡在哪一步，不顯示任何設定值
import { NextResponse } from 'next/server'
import { createHmac } from 'node:crypto'

export const dynamic = 'force-dynamic'

export async function GET() {
  let url = (process.env.ERP_INTAKE_URL ?? '').trim().replace(/\/+$/, '')
  if (url && !/^https?:\/\//i.test(url)) url = `https://${url}`
  const secret = (process.env.PORTAL_INTAKE_SECRET ?? '').trim()
  const out: Record<string, unknown> = { url_set: !!url, url_host: url ? new URL(url).host : null, secret_len: secret.length }
  if (!url || secret.length < 32) return NextResponse.json({ ...out, stage: 'config' })
  const raw = JSON.stringify({ op: 'find', email: 'probe@example.com', order_nos: ['PROBE-0'], product: '', limit: 1 })
  const ts = Math.floor(Date.now() / 1000)
  const sig = createHmac('sha256', secret).update(`${ts}.${raw}`).digest('hex')
  try {
    const r = await fetch(`${url}/api/intake/warranty`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-intake-ts': String(ts), 'x-intake-sig': sig }, body: raw, cache: 'no-store' })
    const text = (await r.text()).slice(0, 120)
    return NextResponse.json({ ...out, stage: 'erp', status: r.status, body: text })
  } catch (e) {
    return NextResponse.json({ ...out, stage: 'network', error: String((e as Error).message).slice(0, 120) })
  }
}
