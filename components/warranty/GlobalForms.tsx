'use client'
// v0.8.0 | 2026-12-03 | 業務回覆：改選別的通路時清空已填的訂單編號（舊通路的編號不適用），也清掉該欄錯誤
// v0.7.0 | 2026-12-03 | 業務複查調整：諮詢維修的產品不依國家過濾；換通路不立刻跳訂單編號錯誤；送出與帶入時訂單編號整理成標準格式；查詢結果產品名稱不重複
// v0.6.0 | 2026-12-01 | 第三輪調整：登錄不收日期，改顯示固定說明（365 天自收到產品起算）；完成畫面與查詢結果不顯示到期日／狀態，查詢改顯示登錄日期
// v0.5.0 | 2026-12-01 | 產品選單依所選國家列出、順序跟該國網站排序（byCountry）；嵌入國家頁時國家先帶好（defaultCountry）
// v0.4.0 | 2026-12-01 | 第二輪調整：
//   - 登錄：購買日期 → 收到產品日；完成畫面不顯示編號，改顯示保固到期日＋「Check my warranty」「Contact support」
//   - 新增查詢保固（lookup）：Email＋訂單編號，結果卡片（產品／收到日／到期日／Active・Expired）
//   - 諮詢維修：加必填的購買通路＋訂單編號、拿掉登錄編號、上方加 FAQ 連結
//   - 必填星號、送出失敗時最上方列出所有有問題的欄位（可點）、捲到第一個；伺服器退回的錯誤也標到對應欄位
//   - 訂單編號依通路檢查格式（規則與伺服器共用 lib/gwRules.ts），離開欄位時自動整理成標準格式
// v0.3.0 | 2026-11-26 | 可嵌入各國服務頁（onSwitch）：完成畫面的按鈕改為切換表單，不換頁
// v0.2.0 | 2026-11-26 | 產品選單改由頁面傳入（資料庫 warranty_products）
// v0.1.0 | 2026-11-25 | 全球保固頁（海外）表單：保固登錄、諮詢維修。特效移植自業務畫面參考
// 送出到本站 API（/api/warranty/global/*），瀏覽器不接觸資料庫。失敗時保留已填內容。個資帶到別的表單只用 sessionStorage，不放網址。
import Link from 'next/link'
import { useEffect, useMemo, useRef, useState } from 'react'
import { GW_CHANNELS, GW_COUNTRIES } from '@/lib/globalWarrantyLists'
import {
  DEFAULT_ORDER_HINT, MIN_DATE, fmtDate, normalizeOrderNo, okEmail, orderFormatMessage,
  orderHint, orderNoCandidates, orderNoError, orderPlaceholder, type FieldError,
} from '@/lib/gwRules'

export type Mode = 'register' | 'claim' | 'lookup'
type Kind = 'text' | 'email' | 'date' | 'tel' | 'select' | 'textarea'
interface Field {
  name: string; label: string; kind: Kind; required: boolean; max: number; min?: number
  hint?: string; err: string; options?: { value: string; label: string; group?: string }[]
  autoComplete?: string
}

const PREFILL_KEY = 'eip-gw-prefill'
export const GENERAL_FAQ = 'https://eipstore.com/blogs/guide-2026'
const localToday = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10) }
const COUNTRY_OPTS = GW_COUNTRIES.map(c => ({ value: c.code, label: c.name }))
const CHANNEL_OPTS = GW_CHANNELS.map(c => ({ value: c, label: c }))

const NAME: Field = { name: 'name', label: 'Full name', kind: 'text', required: true, max: 80, autoComplete: 'name', err: 'Please enter your name.' }
const EMAIL: Field = { name: 'email', label: 'Email', kind: 'email', required: true, max: 254, autoComplete: 'email', err: 'Please enter a valid email address.' }
const COUNTRY: Field = { name: 'country', label: 'Country / Region', kind: 'select', required: true, max: 2, options: COUNTRY_OPTS, err: 'Please select your country or region.' }
// 產品選單由頁面（伺服器端讀 warranty_products）傳入，見 GlobalForm 的 products
const PRODUCT: Field = { name: 'product', label: 'Product', kind: 'select', required: true, max: 120, options: [], err: 'Please select your product.' }
const CHANNEL: Field = { name: 'channel', label: 'Where did you buy it?', kind: 'select', required: true, max: 60, options: CHANNEL_OPTS, err: 'Please select where you bought it.' }
const ORDER: Field = { name: 'orderNo', label: 'Order number', kind: 'text', required: true, max: 64, err: 'Please enter your order number.' }
const SERIAL: Field = { name: 'serialNo', label: 'Serial number', kind: 'text', required: false, max: 60, err: 'Please check the serial number.' }

const FIELDS: Record<Mode, Field[]> = {
  register: [
    NAME, { ...EMAIL, hint: 'We use this to find your registration if you need support.' }, COUNTRY, PRODUCT, CHANNEL,
    { ...ORDER, hint: 'You will need this, together with your email, to check your warranty later.' },
    SERIAL,
  ],
  claim: [
    NAME, { ...EMAIL, hint: 'Our support team will reply to this address.' }, COUNTRY, PRODUCT, CHANNEL, ORDER,
    { name: 'description', label: 'What is the problem?', kind: 'textarea', required: true, max: 4000,
      hint: 'Please describe what happened and what you have already tried.', err: 'Please describe the problem.' },
    SERIAL,
    { name: 'phone', label: 'Phone', kind: 'tel', required: false, max: 40, min: 3, autoComplete: 'tel', err: 'Please enter a valid phone number.' },
  ],
  lookup: [
    { ...EMAIL, hint: undefined },
    { ...ORDER, hint: 'The order number you entered when you registered.' },
  ],
}

const CONF = {
  register: { api: '/api/warranty/global/register', submit: 'Register warranty', consent: true },
  claim: { api: '/api/warranty/global/claim', submit: 'Send request', consent: true },
  lookup: { api: '/api/warranty/global/lookup', submit: 'Check warranty', consent: false },
}
const HREF: Record<Mode, string> = { register: '/warranty/register', claim: '/warranty/support', lookup: '/warranty/lookup' }

/** 這一欄目前的錯誤文字；沒問題回 null */
function errorOf(f: Field, values: Record<string, string>, mode: Mode): string | null {
  const s = (values[f.name] ?? '').trim()
  if (f.name === 'orderNo') {
    if (mode === 'lookup') return orderNoCandidates(s).length ? null : f.err
    const code = orderNoError(s, values.channel ?? '')
    return code === 'format' ? orderFormatMessage(values.channel ?? '') : code ? f.err : null
  }
  if (!s) return f.required ? f.err : null
  if (s.length > f.max || (f.min && s.length < f.min)) return f.err
  if (f.kind === 'email' && !okEmail(s)) return f.err
  return null
}

/** 卡片上跟著游標的柔光 */
function glow(e: React.PointerEvent<HTMLElement>) {
  const r = e.currentTarget.getBoundingClientRect()
  e.currentTarget.style.setProperty('--mx', `${e.clientX - r.left}px`)
  e.currentTarget.style.setProperty('--my', `${e.clientY - r.top}px`)
}
const rise = (i: number) => ({ '--i': i } as React.CSSProperties)

function savePrefill(p: Record<string, string | undefined>) {
  try { sessionStorage.setItem(PREFILL_KEY, JSON.stringify(p)) } catch { /* 存不了就不帶入 */ }
}

interface LookupItem { product: string; channel: string; registeredOn: string }
const WARRANTY_NOTE = 'Your warranty covers 365 days from the date you received the product.'

type GwProduct = { category: string; name: string }

export default function GlobalForm({ mode, products, byCountry, defaultCountry, onSwitch }: {
  mode: Mode; products: GwProduct[]
  /** 各國可選的產品（順序已排好）；沒給或該國沒有就用 products */
  byCountry?: Record<string, GwProduct[]>
  /** 預先選好的國家（嵌入在國家頁時） */
  defaultCountry?: string
  /** 嵌入在各國服務頁時傳入：完成畫面的按鈕改成切換到另一個表單（不換頁） */
  onSwitch?: (to: Mode) => void
}) {
  const conf = CONF[mode]
  const [values, setValues] = useState<Record<string, string>>(() => {
    const v: Record<string, string> = Object.fromEntries(FIELDS[mode].map(f => [f.name, '']))
    if ('country' in v && defaultCountry && GW_COUNTRIES.some(c => c.code === defaultCountry)) v.country = defaultCountry
    return v
  })
  // 產品選單：所選國家的清單；帶入的產品不在清單裡時也保留（從查詢結果帶入時）
  const productList = useMemo(() => {
    // 只有「保固登錄」依國家列產品；諮詢維修一律列全部（不能因為國家清單擋住客人聯繫客服）
    const list = (mode === 'register' && values.country && byCountry?.[values.country]?.length ? byCountry[values.country] : products)
    const cur = values.product && !list.some(p => p.name === values.product) ? products.find(p => p.name === values.product) : undefined
    return cur ? [...list, cur] : list
  }, [mode, values.country, values.product, byCountry, products])
  const fields = useMemo(() => FIELDS[mode].map(f => (f.name === 'product'
    ? { ...f, options: productList.map(p => ({ value: p.name, label: p.name, group: p.category })) } : f)), [mode, productList])
  const [consent, setConsent] = useState(false)
  const [bad, setBad] = useState<Map<string, string>>(new Map())   // 欄位 → 錯誤文字
  const [tried, setTried] = useState(false)                         // 按過送出才顯示最上方的提示
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState<{ claimNo?: string } | null>(null)
  const [found, setFound] = useState<LookupItem[] | null>(null)
  const hp = useRef<HTMLInputElement>(null)
  const topRef = useRef<HTMLDivElement>(null)
  const doneRef = useRef<HTMLElement>(null)

  // 從別的表單帶過來的資料（用 sessionStorage，不放在網址上）
  useEffect(() => {
    if (mode === 'register') return
    try {
      const raw = sessionStorage.getItem(PREFILL_KEY)
      if (!raw) return
      sessionStorage.removeItem(PREFILL_KEY)
      const p = JSON.parse(raw) as Record<string, unknown>
      if (typeof p.orderNo === 'string' && typeof p.channel === 'string' && p.channel) p.orderNo = normalizeOrderNo(p.orderNo, p.channel)
      setValues(v => ({ ...v, ...Object.fromEntries(Object.entries(p).filter(([k, x]) => k in v && typeof x === 'string' && x)) as Record<string, string> }))
    } catch { /* 讀不到就不帶入 */ }
  }, [mode])

  const required = fields.filter(f => f.required)
  const progress = (required.filter(f => !errorOf(f, values, mode)).length + (conf.consent && consent ? 1 : 0)) / (required.length + (conf.consent ? 1 : 0))

  const setOne = (name: string, msg: string | null) => setBad(b => {
    if ((b.get(name) ?? null) === msg) return b
    const n = new Map(b); if (msg) n.set(name, msg); else n.delete(name); return n
  })

  const set = (name: string, v: string) => {
    const next = { ...values, [name]: v }
    // 換國家：原本選的產品不在新國家的清單裡就清掉（登錄要選該國有的產品）
    if (name === 'country' && mode === 'register' && next.product) {
      const list = v && byCountry?.[v]?.length ? byCountry[v] : products
      if (!list.some(p => p.name === next.product)) next.product = ''
    }
    // 改選別的通路：舊通路的訂單編號不適用，清空讓客人重新輸入（第一次選通路時保留已填的內容）
    const switched = name === 'channel' && mode !== 'lookup' && !!values.channel && v !== values.channel
    if (switched) { next.orderNo = ''; setOne('orderNo', null) }
    setValues(next)
    if (found) setFound(null)
    // 已經標紅的欄位：改對就立刻消失；換通路時重新檢查訂單編號
    for (const f of fields) {
      if (f.name === name && bad.has(name)) setOne(name, errorOf(f, next, mode))
      // 第一次選通路：只更新「已經顯示中」的訂單編號錯誤，不在這時候新增錯誤（離開欄位或送出時才檢查）
      if (!switched && name === 'channel' && f.name === 'orderNo' && bad.has('orderNo')) setOne('orderNo', errorOf(f, next, mode))
    }
  }
  const blur = (f: Field) => {
    let v = values[f.name]
    // 訂單編號：離開欄位時整理成標準格式（去空白、開頭 #、Amazon 補連字號）
    if (f.name === 'orderNo' && mode !== 'lookup' && v.trim()) {
      const norm = normalizeOrderNo(v, values.channel ?? '')
      if (norm !== v && !orderNoError(norm, values.channel ?? '')) { v = norm; setValues(x => ({ ...x, orderNo: norm })) }
    }
    setOne(f.name, v.trim() ? errorOf(f, { ...values, [f.name]: v }, mode) : (bad.has(f.name) ? errorOf(f, values, mode) : null))
  }

  const focusField = (name: string) => {
    const el = document.getElementById(`gw-${name}`)
    el?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    el?.focus({ preventScroll: true })
  }

  function markErrors(next: Map<string, string>) {
    setBad(next); setTried(true)
    const first = [...fields.map(f => f.name), 'consent'].find(n => next.has(n))
    if (first) setTimeout(() => focusField(first), 0)
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (sending) return
    setError(''); setFound(null)
    const wrong = new Map<string, string>()
    for (const f of fields) { const m = errorOf(f, values, mode); if (m) wrong.set(f.name, m) }
    if (conf.consent && !consent) wrong.set('consent', 'Please check the box to continue.')
    if (wrong.size) { markErrors(wrong); return }
    setBad(new Map()); setTried(false)
    // 送出前把訂單編號整理成標準格式（完成畫面顯示的跟存的一樣）
    const payload = mode !== 'lookup' && values.orderNo ? { ...values, orderNo: normalizeOrderNo(values.orderNo, values.channel ?? '') } : values
    if (payload !== values) setValues(payload)
    setSending(true)
    try {
      const res = await fetch(conf.api, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, consent: conf.consent ? true : undefined, website: hp.current?.value ?? '' }),
      })
      const out = await res.json().catch(() => null) as
        { ok?: boolean; errors?: FieldError[]; claimNo?: string; items?: LookupItem[] } | null
      if (res.status === 429) throw new Error('Too many attempts. Please wait a few minutes and try again.')
      if (res.status === 400 && out?.errors?.length) {
        // 伺服器退回：用同樣的方式標出欄位
        const m = new Map<string, string>()
        for (const x of out.errors) {
          const f = fields.find(f => f.name === x.field)
          if (f) m.set(f.name, errorOf(f, values, mode) ?? (x.field === 'orderNo' && x.code === 'format' ? orderFormatMessage(values.channel ?? '') : f.err))
          else if (x.field === 'consent') m.set('consent', 'Please check the box to continue.')
        }
        if (m.size) { markErrors(m); return }
      }
      if (!res.ok || !out?.ok) throw new Error('')
      if (mode === 'lookup') { setFound(out.items ?? []); return }
      setDone({ claimNo: out.claimNo })
    } catch (err) {
      setError((err as Error).message || 'Sorry, something went wrong on our side. Please try again in a moment.')
      setTimeout(() => topRef.current?.scrollIntoView({ block: 'center' }), 0)
    } finally {
      setSending(false)
    }
  }

  useEffect(() => {
    if (!done) return
    doneRef.current?.focus({ preventScroll: true })
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
    if (onSwitch) doneRef.current?.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' })
    else window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' })
    if (!reduce) { const t = setTimeout(confetti, 650); return () => clearTimeout(t) }
  }, [done, onSwitch])

  /** 到另一個表單（嵌入時切換分頁；獨立頁時換頁） */
  const goto = (to: Mode, prefill?: Record<string, string | undefined>) => ({
    onClick: () => { if (prefill) savePrefill(prefill); onSwitch?.(to) },
  })
  const Go = ({ to, prefill, className, children }: { to: Mode; prefill?: Record<string, string | undefined>; className: string; children: React.ReactNode }) =>
    onSwitch
      ? <button type="button" className={className} {...goto(to, prefill)}>{children}</button>
      : <Link href={HREF[to]} className={className} {...goto(to, prefill)}>{children}</Link>

  const optionLabel = (name: string, v: string) => fields.find(f => f.name === name)?.options?.find(o => o.value === v)?.label ?? v

  if (done) {
    const shown = fields.filter(f => f.name !== 'description' && values[f.name].trim())
    const rows = shown.map(f => [f.label, optionLabel(f.name, values[f.name].trim())])
    const contact = { name: values.name, email: values.email, country: values.country, product: values.product, channel: values.channel, orderNo: values.orderNo }
    return (
      <section ref={doneRef} tabIndex={-1} className="wg done rise" onPointerMove={glow} aria-live="polite">
        <svg className="check" viewBox="0 0 68 68" aria-hidden="true"><circle cx="34" cy="34" r="30" /><path d="M21 35.5l9 9 17-19" /></svg>
        {mode === 'register' ? <>
          <h2>Your warranty is registered</h2>
          <p>{WARRANTY_NOTE}</p>
          <p>You can check your registration anytime with your email and order number.</p>
        </> : <>
          <h2>We have received your request</h2>
          <p>Our support team will reply to you by email. Please check your inbox (and spam folder).</p>
          {done.claimNo && <>
            <p className="w-eyebrow">Request number</p>
            <div className="regno" aria-label={`Request number ${done.claimNo}`}>
              {[...done.claimNo].map((ch, i) => <span key={i} style={{ '--i': i } as React.CSSProperties} aria-hidden="true">{ch}</span>)}
            </div>
          </>}
        </>}
        <dl>{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
        <div className="actions">
          {mode === 'register' ? <>
            <Go to="lookup" className="wbtn" prefill={{ email: values.email, orderNo: values.orderNo }}>Check my warranty</Go>
            <Go to="claim" className="wbtn ghost" prefill={contact}>Contact support</Go>
          </> : <>
            <Go to="register" className="wbtn">Register a product</Go>
            {!onSwitch && <Link href="/warranty" className="wbtn ghost">Back to Warranty &amp; Support</Link>}
          </>}
        </div>
      </section>
    )
  }

  const today = localToday()
  const allNames = [...fields.map(f => f.name), 'consent']
  const problems = allNames.filter(n => bad.has(n))
  const labelOf = (n: string) => (n === 'consent' ? 'Privacy Policy agreement' : fields.find(f => f.name === n)?.label ?? n)

  return (
    <>
      <form className="wg rise" style={rise(3)} onSubmit={onSubmit} onPointerMove={glow} noValidate>
        <div className="progress" aria-hidden="true"><b style={{ width: `${progress * 100}%` }} /></div>
        <div ref={topRef}>
          {error && <div className="banner error" role="alert">{error}</div>}
          {tried && problems.length > 0 && (
            <div className="banner error summary" role="alert">
              <p>{problems.length === 1 ? 'Please fix the highlighted field below.' : `Please fix the ${problems.length} highlighted fields below.`}</p>
              <ul>{problems.map(n => (
                <li key={n}><a href={`#gw-${n}`} onClick={e => { e.preventDefault(); focusField(n) }}>{labelOf(n)}</a></li>
              ))}</ul>
            </div>
          )}
        </div>

        {mode === 'claim' && (
          <p className="faqline">Before you contact us, the answer may already be in our FAQ.{' '}
            <a href={GENERAL_FAQ} target="_blank" rel="noopener noreferrer">View FAQ →</a></p>
        )}
        <p className="reqnote"><span className="req" aria-hidden="true">*</span> Required</p>

        {fields.map((f, i) => {
          const id = `gw-${f.name}`, msg = bad.get(f.name), invalid = !!msg
          const isOrder = f.name === 'orderNo' && mode !== 'lookup'
          const hint = isOrder ? (values.channel ? orderHint(values.channel) : f.hint ?? DEFAULT_ORDER_HINT) : f.hint
          const describedBy = [hint ? `${id}-hint` : '', invalid ? `${id}-err` : ''].filter(Boolean).join(' ') || undefined
          const common = {
            id, name: f.name, value: values[f.name], required: f.required, 'aria-required': f.required || undefined,
            'aria-invalid': invalid || undefined, 'aria-describedby': describedBy,
            onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => set(f.name, e.target.value),
            onBlur: () => blur(f),
          }
          let input: React.ReactNode
          if (f.kind === 'select') {
            const groups = [...new Set(f.options!.map(o => o.group).filter(Boolean))] as string[]
            input = (
              <select {...common}>
                <option value="">Select…</option>
                {groups.length
                  ? groups.map(g => <optgroup key={g} label={g}>{f.options!.filter(o => o.group === g).map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</optgroup>)
                  : f.options!.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            )
          } else if (f.kind === 'textarea') {
            input = <textarea {...common} maxLength={f.max} rows={6} />
          } else {
            input = <input {...common} type={f.kind} maxLength={f.kind === 'date' ? undefined : f.max} autoComplete={f.autoComplete ?? 'off'}
              placeholder={isOrder ? orderPlaceholder(values.channel ?? '') || undefined : undefined}
              {...(f.kind === 'date' ? { max: today, min: MIN_DATE } : {})} {...(f.kind === 'email' ? { inputMode: 'email' as const } : {})} />
          }
          return (
            <div key={f.name} className={`field rise${invalid ? ' invalid' : ''}`} style={rise(i + 4)}>
              <label htmlFor={id}>{f.label}{f.required
                ? <span className="req" aria-hidden="true"> *</span>
                : <span className="opt"> (optional)</span>}</label>
              {input}
              {hint && <div id={`${id}-hint`} className="hint">{hint}</div>}
              {invalid && <div id={`${id}-err`} className="err">{msg}</div>}
            </div>
          )
        })}

        {/* 防機器人：真人看不到、不會填 */}
        <div className="hp" aria-hidden="true">
          <label htmlFor="gw-website">Leave this field empty</label>
          <input ref={hp} id="gw-website" name="website" type="text" tabIndex={-1} autoComplete="off" />
        </div>

        {mode === 'register' && (
          <p className="infonote rise" style={rise(fields.length + 4)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8h.01" /></svg>
            {WARRANTY_NOTE}
          </p>
        )}

        {conf.consent && (
          <div className={`field rise${bad.has('consent') ? ' invalid' : ''}`} style={rise(fields.length + 4)}>
            <div className="consent">
              <input id="gw-consent" type="checkbox" checked={consent} required aria-required="true"
                aria-invalid={bad.has('consent') || undefined} aria-describedby={bad.has('consent') ? 'gw-consent-err' : undefined}
                onChange={e => { setConsent(e.target.checked); setOne('consent', e.target.checked ? null : (bad.has('consent') ? 'Please check the box to continue.' : null)) }} />
              <label htmlFor="gw-consent">I agree that my information may be used to provide warranty and after-sales support, as described in the{' '}
                <a href="/warranty/privacy" target="_blank" rel="noopener">Privacy Policy</a>.<span className="req" aria-hidden="true"> *</span></label>
            </div>
            {bad.has('consent') && <div id="gw-consent-err" className="err">Please check the box to continue.</div>}
          </div>
        )}

        <button type="submit" className="wbtn rise" style={rise(fields.length + 5)} aria-busy={sending || undefined}>
          {sending ? (mode === 'lookup' ? 'Checking…' : 'Submitting…') : conf.submit}
        </button>

        {mode === 'lookup' && (
          <p className="formfoot">Not registered yet? <Go to="register" className="textlink">Register your warranty →</Go></p>
        )}
      </form>

      {mode === 'lookup' && found && (
        <section className="results rise" aria-live="polite">
          {found.length === 0 ? (
            <div className="wg notfound" role="status">
              <p>We couldn&apos;t find a registration with that email and order number. Please check both and try again.</p>
              <p className="links">
                <Go to="register" className="textlink">Register your warranty →</Go>
                <Go to="claim" className="textlink" prefill={{ email: values.email, orderNo: values.orderNo }}>Contact support →</Go>
              </p>
            </div>
          ) : found.map((x, i) => (
            <article key={i} className="wg result">
              <div className="result-head">
                <h3>{x.product}</h3>
              </div>
              <dl>
                <div><dt>Registered on</dt><dd>{fmtDate(x.registeredOn)}</dd></div>
              </dl>
              <p className="note">{WARRANTY_NOTE}</p>
              <p className="links">Need help with this product?{' '}
                <Go to="claim" className="textlink" prefill={{ email: values.email, orderNo: normalizeOrderNo(values.orderNo, x.channel), product: x.product, channel: x.channel }}>Contact support →</Go>
              </p>
            </article>
          ))}
        </section>
      )}
    </>
  )
}

/** 彩紙：網站色系，約 2.6 秒後自動結束 */
function confetti() {
  const cv = document.createElement('canvas')
  cv.className = 'wty-confetti'; cv.setAttribute('aria-hidden', 'true')
  document.body.appendChild(cv)
  const ctx = cv.getContext('2d'); if (!ctx) { cv.remove(); return }
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  cv.width = innerWidth * dpr; cv.height = innerHeight * dpr; ctx.scale(dpr, dpr)
  const colors = ['#8c7f68', '#45423e', '#dccfb6', '#ead6d0', '#d3dccf', '#b9b4ac', '#4f6b55']
  const ox = innerWidth / 2, oy = Math.min(innerHeight * 0.3, 220)
  const bits = Array.from({ length: 110 }, () => {
    const a = Math.random() * Math.PI * 2, v = 4 + Math.random() * 9
    return { x: ox, y: oy, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 5, w: 5 + Math.random() * 6, h: 3 + Math.random() * 5,
      r: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4, c: colors[Math.floor(Math.random() * colors.length)] }
  })
  const start = performance.now()
  const frame = (now: number) => {
    const t = (now - start) / 2600
    ctx.clearRect(0, 0, innerWidth, innerHeight)
    if (t >= 1) { cv.remove(); return }
    for (const b of bits) {
      b.vy += 0.22; b.vx *= 0.985; b.x += b.vx; b.y += b.vy; b.r += b.vr
      ctx.save(); ctx.globalAlpha = Math.max(0, 1 - t * t); ctx.translate(b.x, b.y); ctx.rotate(b.r)
      ctx.fillStyle = b.c; ctx.fillRect(-b.w / 2, -b.h / 2, b.w, b.h); ctx.restore()
    }
    requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
}
