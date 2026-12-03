// v0.1.1 | 2026-12-03 | 格式錯誤訊息冠詞修正（a Newegg）
// v0.1.0 | 2026-12-01 | 全球保固表單的欄位規則：前端（GlobalForms）與伺服器（globalWarranty）共用同一份，避免前端放行、後端退回
// 依《第二輪調整說明》第 12、13 節：訂單編號依購買通路檢查格式、寬容整理輸入、儲存標準格式；日期一律用 YYYY-MM-DD 字串（UTC）計算。
// 不可加 'server-only'（瀏覽器也要用）。

export const EMAIL_RE = /^[^\s@,;<>"'()]+@[^\s@,;<>"'()]+\.[^\s@,;<>"'()]{2,}$/
export const okEmail = (s: string) => s.length >= 3 && s.length <= 254 && EMAIL_RE.test(s)

export const ORDER_MAX = 64
export const MIN_DATE = '2000-01-01'
export const WARRANTY_DAYS = 365

// ---------- 訂單編號 ----------
interface OrderRule { label: string; example: string; hint: string; test: (s: string) => boolean; hyphenate?: (s: string) => string | null }

const RULES: Record<string, OrderRule> = {
  Amazon: {
    label: 'Amazon', example: '112-1234567-1234567',
    hint: 'Amazon order numbers look like 112-1234567-1234567.',
    test: s => /^\d{3}-\d{7}-\d{7}$/.test(s),
    hyphenate: s => (/^\d{17}$/.test(s) ? `${s.slice(0, 3)}-${s.slice(3, 10)}-${s.slice(10)}` : null),
  },
  eBay: {
    label: 'eBay', example: '12-34567-89012',
    hint: 'eBay order numbers look like 12-34567-89012.',
    // 新格式 2-5-5；舊格式 10–14 位純數字（12 位數同時是舊格式，不自動補連字號）
    test: s => /^\d{2}-\d{5}-\d{5}$/.test(s) || /^\d{10,14}$/.test(s),
  },
  Newegg: {
    label: 'Newegg', example: '451304212',
    hint: 'Newegg order numbers are usually 9 digits.',
    test: s => /^\d{8,12}$/.test(s),
  },
}
export const DEFAULT_ORDER_HINT = 'You can find it in your order confirmation email or receipt.'

/** 整理客人輸入：去掉所有空白、開頭的 #，轉大寫 */
export const tidyOrderNo = (raw: string) => raw.replace(/\s+/g, '').replace(/^#+/, '').toUpperCase()

/** 依通路整理成要儲存的標準格式（Amazon 17 位純數字自動補連字號） */
export function normalizeOrderNo(raw: string, channel: string): string {
  const s = tidyOrderNo(raw)
  return RULES[channel]?.hyphenate?.(s) ?? s
}

export const orderHint = (channel: string) => RULES[channel]?.hint ?? DEFAULT_ORDER_HINT
export const orderPlaceholder = (channel: string) => RULES[channel]?.example ?? ''

/** 檢查訂單編號；回傳 null = 通過，否則是錯誤代碼 */
export function orderNoError(raw: string, channel: string): 'required' | 'format' | null {
  const s = normalizeOrderNo(raw, channel)
  if (!s) return 'required'
  if (s.length > ORDER_MAX) return 'format'
  const rule = RULES[channel]
  return rule && !rule.test(s) ? 'format' : null
}

export function orderFormatMessage(channel: string): string {
  const rule = RULES[channel]
  return rule
    ? `This doesn't look like ${/^[aeio]/i.test(rule.label) ? 'an' : 'a'} ${rule.label} order number. It should look like ${rule.example}.`
    : 'Please enter your order number.'
}

/** 查詢與比對用：不知道通路時，列出同一個編號可能被存成的樣子（有連字號、沒連字號） */
export function orderNoCandidates(raw: string): string[] {
  const s = tidyOrderNo(raw)
  if (!s || s.length > ORDER_MAX) return []
  const out = new Set<string>([s])
  const bare = s.replace(/-/g, '')
  if (bare) out.add(bare)
  if (/^\d{17}$/.test(bare)) out.add(`${bare.slice(0, 3)}-${bare.slice(3, 10)}-${bare.slice(10)}`)
  if (/^\d{12}$/.test(bare)) out.add(`${bare.slice(0, 2)}-${bare.slice(2, 7)}-${bare.slice(7)}`)
  return [...out]
}

// ---------- 日期（全部用 YYYY-MM-DD 字串，以 UTC 計算，避免時區造成差一天） ----------
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

export function isRealDate(s: string): boolean {
  if (!DATE_RE.test(s)) return false
  const d = new Date(`${s}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s
}

/** 收到日：真實日期、不早於 2000-01-01、不晚於「今天」。today 由呼叫端給（伺服器用 UTC 明天，容許時區差一天） */
export const okReceivedDate = (s: string, today: string) => isRealDate(s) && s >= MIN_DATE && s <= today

export function addDays(s: string, days: number): string {
  const d = new Date(`${s}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}
export const warrantyUntil = (received: string) => addDays(received, WARRANTY_DAYS)

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
/** 2027-10-01 → 1 October 2027（不用 toLocaleDateString，避免時區與月日順序造成誤讀） */
export function fmtDate(s: string | null | undefined): string {
  if (!s || !isRealDate(s)) return ''
  const [y, m, d] = s.split('-').map(Number)
  return `${d} ${MONTHS[m - 1]} ${y}`
}

// ---------- API 錯誤格式 ----------
export interface FieldError { field: string; code: string }
