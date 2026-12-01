// v0.1.1 | 2026-12-01 | ERP_INTAKE_URL 只填網域時自動補 https://
// v0.1.0 | 2026-12-01 | 客人資料改存 ERP：呼叫 ERP 的專用窗口 /api/intake/warranty（簽章），本站不再把客人資料寫進自己的資料庫
// 環境變數（伺服器端）：ERP_INTAKE_URL（ERP 網址，例 https://xxx.vercel.app）、PORTAL_INTAKE_SECRET（與 ERP 相同，至少 32 字）
// 本站不持有 ERP 任何金鑰。只能在伺服器端使用。
import 'server-only'
import { createHmac } from 'node:crypto'

export class IntakeError extends Error {
  constructor(public code: 'rate' | 'invalid' | 'server' | 'config') { super(code) }
}

function cfg() {
  let url = (process.env.ERP_INTAKE_URL ?? '').trim().replace(/\/+$/, '')
  if (url && !/^https?:\/\//i.test(url)) url = `https://${url}`   // 只填網域（例 lemeng-erp.vercel.app）時自動補 https://
  const secret = (process.env.PORTAL_INTAKE_SECRET ?? '').trim()
  if (!/^https:\/\//i.test(url) && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(url)) return null
  return secret.length >= 32 ? { url, secret } : null
}

export async function intake<T = unknown>(op: string, payload: Record<string, unknown>): Promise<T> {
  const c = cfg()
  if (!c) throw new IntakeError('config')
  const raw = JSON.stringify({ op, ...payload })
  const ts = Math.floor(Date.now() / 1000)
  const sig = createHmac('sha256', c.secret).update(`${ts}.${raw}`).digest('hex')
  let res: Response
  try {
    res = await fetch(`${c.url}/api/intake/warranty`, {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-intake-ts': String(ts), 'x-intake-sig': sig },
      body: raw, cache: 'no-store', signal: AbortSignal.timeout(15_000),
    })
  } catch { throw new IntakeError('server') }
  const j = await res.json().catch(() => null) as { ok?: boolean; data?: T; error?: string } | null
  if (res.status === 429) throw new IntakeError('rate')
  if (!j?.ok) throw new IntakeError(j?.error === 'invalid' ? 'invalid' : 'server')
  return j.data as T
}
