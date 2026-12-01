// v0.3.0 | 2026-12-01 | 第二輪調整：登錄改「收到產品日」＋保固到期日、不再產生編號給客人也不寄信、重複登錄回既有那筆；
//                       新增查詢保固（Email＋訂單編號）；諮詢維修加必填的購買通路與訂單編號、拿掉登錄編號；
//                       欄位錯誤回傳欄位名稱（前端標紅對應欄位）；規則與前端共用 lib/gwRules.ts
// v0.2.0 | 2026-11-26 | 產品清單改由呼叫端傳入（讀 warranty_products，業務在 ERP 維護）
// v0.1.0 | 2026-11-25 | 全球保固頁（海外）：欄位驗證、防濫用、寫入 warranty_registrations／warranty_claims、寄信
// 只能在伺服器端使用。依《全球保固頁_規格》與《第二輪調整說明》。
import 'server-only'
import { rest } from './supabaseRest'
import { GW_CHANNELS, GW_COUNTRIES } from './globalWarrantyLists'
import { sendWarrantyMail, warrantyMailIdentity } from './warrantyMail'
import { buildClaimReceivedEmail, buildClaimStaffNotifyEmail } from './warrantyEmailTemplates'
import {
  addDays, normalizeOrderNo, okEmail, okReceivedDate, orderNoCandidates, orderNoError, warrantyUntil,
  type FieldError,
} from './gwRules'

// ---------- 欄位整理 ----------
// 去掉控制字元（保留換行給多行欄位），頭尾空白
const clean = (v: unknown) => (typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim() : '')
const oneLine = (v: unknown) => clean(v).replace(/[\r\n\t]+/g, ' ')
const within = (s: string, min: number, max: number) => s.length >= min && s.length <= max
const COUNTRY_CODES = new Set(GW_COUNTRIES.map(c => c.code))
const optional = (s: string, min: number, max: number): string | null | false => (s ? (within(s, min, max) ? s : false) : null)
const todayUtc = () => new Date().toISOString().slice(0, 10)

type Parsed<T> = { ok: true; value: T } | { ok: false; errors: FieldError[] }
const asRecord = (raw: unknown) => (typeof raw === 'object' && raw !== null ? raw as Record<string, unknown> : null)

/** 共用欄位：姓名、Email、國家、產品、通路、訂單編號、同意 */
function common(r: Record<string, unknown>, products: Set<string>, errors: FieldError[]) {
  const v = {
    name: oneLine(r.name), email: oneLine(r.email).toLowerCase(), country: oneLine(r.country),
    product: oneLine(r.product), channel: oneLine(r.channel), orderNo: '',
  }
  if (!within(v.name, 1, 80)) errors.push({ field: 'name', code: 'required' })
  if (!okEmail(v.email)) errors.push({ field: 'email', code: 'format' })
  if (!COUNTRY_CODES.has(v.country)) errors.push({ field: 'country', code: 'required' })
  if (!products.has(v.product)) errors.push({ field: 'product', code: 'required' })
  if (!GW_CHANNELS.includes(v.channel)) errors.push({ field: 'channel', code: 'required' })
  const oe = orderNoError(oneLine(r.orderNo), v.channel)
  if (oe) errors.push({ field: 'orderNo', code: oe })
  else v.orderNo = normalizeOrderNo(oneLine(r.orderNo), v.channel)
  if (r.consent !== true) errors.push({ field: 'consent', code: 'required' })
  return v
}

export interface RegistrationInput {
  name: string; email: string; country: string; product: string; channel: string
  orderNo: string; receivedDate: string; serialNo: string | null
}

/** products = 目前販售中的產品名稱（來自 warranty_products） */
export function parseRegistration(raw: unknown, products: Set<string>): Parsed<RegistrationInput> {
  const r = asRecord(raw)
  if (!r) return { ok: false, errors: [] }
  const errors: FieldError[] = []
  const v = common(r, products, errors)
  const receivedDate = oneLine(r.receivedDate)
  // 不晚於今天（容許時區差一天）
  if (!okReceivedDate(receivedDate, addDays(todayUtc(), 1))) errors.push({ field: 'receivedDate', code: 'format' })
  const serialNo = optional(oneLine(r.serialNo), 1, 60)
  if (serialNo === false) errors.push({ field: 'serialNo', code: 'format' })
  return errors.length ? { ok: false, errors } : { ok: true, value: { ...v, receivedDate, serialNo: serialNo || null } }
}

export interface ClaimInput {
  name: string; email: string; country: string; product: string; channel: string; orderNo: string
  description: string; serialNo: string | null; phone: string | null
}

export function parseClaim(raw: unknown, products: Set<string>): Parsed<ClaimInput> {
  const r = asRecord(raw)
  if (!r) return { ok: false, errors: [] }
  const errors: FieldError[] = []
  const v = common(r, products, errors)
  const description = clean(r.description).replace(/\r\n?/g, '\n')
  if (!within(description, 1, 4000)) errors.push({ field: 'description', code: 'required' })
  const serialNo = optional(oneLine(r.serialNo), 1, 60)
  const phone = optional(oneLine(r.phone), 3, 40)
  if (serialNo === false) errors.push({ field: 'serialNo', code: 'format' })
  if (phone === false) errors.push({ field: 'phone', code: 'format' })
  return errors.length ? { ok: false, errors } : { ok: true, value: { ...v, description, serialNo: serialNo || null, phone: phone || null } }
}

export interface LookupInput { email: string; orderNos: string[] }
export function parseLookup(raw: unknown): Parsed<LookupInput> {
  const r = asRecord(raw)
  if (!r) return { ok: false, errors: [] }
  const errors: FieldError[] = []
  const email = oneLine(r.email).toLowerCase()
  const orderNos = orderNoCandidates(oneLine(r.orderNo))
  if (!okEmail(email)) errors.push({ field: 'email', code: 'format' })
  if (!orderNos.length) errors.push({ field: 'orderNo', code: 'required' })
  return errors.length ? { ok: false, errors } : { ok: true, value: { email, orderNos } }
}

// ---------- 防濫用 ----------
// 第一道：同一來源在時間窗內的上限（存在伺服器記憶體，重啟或多個實例時會重置）
const hits = new Map<string, number[]>()
export function tooManyFromIp(bucket: string, ip: string, limit: number, windowMs = 3_600_000): boolean {
  const now = Date.now(), key = `${bucket}:${ip}`
  const list = (hits.get(key) ?? []).filter(t => now - t < windowMs)
  const over = list.length >= limit
  if (!over) list.push(now)
  hits.set(key, list)
  if (hits.size > 5000) for (const [k, l] of hits) if (!l.some(t => now - t < 3_600_000)) hits.delete(k)
  return over
}
// 第二道：全站每小時上限（查資料庫最近一小時的筆數，跨實例有效）
export async function tooManyGlobal(table: 'warranty_registrations' | 'warranty_claims', limit: number): Promise<boolean> {
  const since = new Date(Date.now() - 3_600_000).toISOString()
  const r = await rest<unknown[]>(`${table}?select=id&created_at=gte.${encodeURIComponent(since)}&limit=${limit}`)
  return !r.ok || (r.data?.length ?? 0) >= limit   // 查不到時保守視為超過
}

export const clientIp = (h: Headers) => (h.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'unknown'

// ---------- 查詢（查詢保固、諮詢維修對應登錄、重複登錄共用） ----------
// PostgREST in.(...)：每個值用雙引號包起來（內部的 \ 與 " 跳脫），再整段 URL 編碼；訂單編號可能含逗號、括號
const inList = (vals: string[]) => encodeURIComponent(`(${vals.map(v => `"${v.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`).join(',')})`)
// 只查海外的新登錄（有收到日的）；台灣舊資料不在範圍內
const OVERSEAS = 'region=eq.intl&received_date=not.is.null'

interface RegRow { id: string; product: string; channel: string; received_date: string; warranty_until: string | null }

/** Email＋訂單編號都相符的海外登錄（新到舊，最多 limit 筆）。不論 Email 是否存在都只發一次同樣的查詢 */
async function findRegistrations(email: string, orderNos: string[], limit: number, product?: string): Promise<RegRow[]> {
  if (!orderNos.length) return []
  const p = product ? `&product=eq.${encodeURIComponent(product)}` : ''
  const r = await rest<RegRow[]>(
    `warranty_registrations?select=id,product,channel,received_date,warranty_until&${OVERSEAS}` +
    `&email=eq.${encodeURIComponent(email)}&order_no=in.${inList(orderNos)}${p}&order=created_at.desc&limit=${limit}`)
  if (!r.ok) throw new Error(`lookup failed: ${r.status}`)
  return r.data ?? []
}

export interface LookupItem { product: string; channel: string; receivedDate: string; warrantyUntil: string; active: boolean }

/** 查詢保固：只回傳產品、收到日、到期日、狀態（＋通路，給「聯繫客服」帶入用） */
export async function lookupWarranty(v: LookupInput): Promise<LookupItem[]> {
  const rows = await findRegistrations(v.email, v.orderNos, 20)
  const today = todayUtc()
  return rows.map(x => {
    const until = x.warranty_until ?? warrantyUntil(x.received_date)
    return { product: x.product, channel: x.channel, receivedDate: x.received_date, warrantyUntil: until, active: today <= until }
  })
}

// ---------- 寫入與寄信 ----------
/** 保固登錄：不寄信、不回傳編號。同 Email＋訂單編號＋產品已登錄過 → 不新增，回既有那筆的到期日 */
export async function createRegistration(v: RegistrationInput): Promise<{ ok: true; warranty_until: string }> {
  const dup = await findRegistrations(v.email, orderNoCandidates(v.orderNo), 1, v.product)
  if (dup[0]) return { ok: true, warranty_until: dup[0].warranty_until ?? warrantyUntil(dup[0].received_date) }

  const until = warrantyUntil(v.receivedDate)
  const r = await rest('warranty_registrations', {
    method: 'POST',
    body: {
      name: v.name, email: v.email, country: v.country, product: v.product, channel: v.channel,
      order_no: v.orderNo, received_date: v.receivedDate, warranty_until: until, serial_no: v.serialNo,
      consent_at: new Date().toISOString(), source: 'overseas-web', region: 'intl',
    },
  })
  if (!r.ok) throw new Error(`insert registration failed: ${r.status}`)
  return { ok: true, warranty_until: until }
}

export async function createClaim(v: ClaimInput): Promise<{ ok: true; claimNo: string }> {
  // 用 Email＋訂單編號找最近一筆登錄；找不到就留空，照樣收件（不告訴客人有沒有找到）
  let reg: RegRow | null = null
  try { reg = (await findRegistrations(v.email, orderNoCandidates(v.orderNo), 1))[0] ?? null } catch { reg = null }

  const r = await rest<Array<{ id: string; claim_no: string }>>('warranty_claims?select=id,claim_no', {
    method: 'POST', returning: true,
    body: {
      registration_id: reg?.id ?? null, contact_name: v.name, contact_email: v.email, country: v.country,
      product: v.product, channel: v.channel, order_no: v.orderNo, description: v.description,
      serial_no: v.serialNo, phone: v.phone,
    },
  })
  const row = r.data?.[0]
  if (!r.ok || !row) throw new Error(`insert claim failed: ${r.status}`)

  const id = warrantyMailIdentity()
  // 1. 通知客服（收件人固定是客服信箱，Reply-To = 顧客）
  await sendWarrantyMail({
    kind: 'claim_staff_notify', to: id?.supportEmail, replyTo: v.email, claimId: row.id, registrationId: reg?.id,
    mail: buildClaimStaffNotifyEmail({
      claimNo: row.claim_no,
      warranty: reg ? { receivedDate: reg.received_date, warrantyUntil: reg.warranty_until ?? warrantyUntil(reg.received_date) } : null,
      orderNo: v.orderNo, channel: v.channel, contactName: v.name, contactEmail: v.email,
      country: v.country, product: v.product, serialNo: v.serialNo, phone: v.phone, description: v.description,
    }),
  })
  // 2. 給顧客的「已收到」信（含申請編號；不含顧客輸入的文字）
  await sendWarrantyMail({
    kind: 'claim_received', to: v.email, claimId: row.id, registrationId: reg?.id,
    mail: id ? buildClaimReceivedEmail({ ...id, claimNo: row.claim_no }) : null,
  })
  return { ok: true, claimNo: row.claim_no }
}

/** 防機器人假成功用：跟真的申請編號長得一樣（EC＋8 碼） */
export function fakeClaimNo(): string {
  const A = '0123456789ABCDEF'   // 資料庫用 md5 的前 8 碼（十六進位大寫）
  return 'EC' + Array.from({ length: 8 }, () => A[Math.floor(Math.random() * A.length)]).join('')
}
