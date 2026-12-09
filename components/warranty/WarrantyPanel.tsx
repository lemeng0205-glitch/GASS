'use client'
// v0.3.0 | 2026-12-01 | 產品選單依國家（byCountry），國家頁的國家先帶好
// v0.2.0 | 2026-12-01 | 第二輪調整：三個分頁（Register warranty／Check warranty／Get support）；目前分頁由頁面控制（快速連結「Get support」直接開諮詢維修）
// v0.1.0 | 2026-11-26 | 全球保固（保固登錄／諮詢維修）嵌入各國服務頁：點「Warranty registration」卡片直接在頁面下方顯示表單，不換頁
// 表單與送出流程跟獨立頁 /warranty 共用（GlobalForms）。表單只有英文。
import '@/app/(site)/warranty/warranty.css'
import { useState } from 'react'
import GlobalForm, { type Mode } from './GlobalForms'

export type { Mode as WarrantyMode }
const TABS: { key: Mode; label: string; lead: string }[] = [
  { key: 'register', label: 'Register warranty', lead: 'Register your product for warranty support. It takes about one minute.' },
  { key: 'lookup', label: 'Check warranty', lead: 'Enter the email and order number you used when you registered.' },
  { key: 'claim', label: 'Get support', lead: 'Something not working? Tell us and our support team will reply by email.' },
]

export default function WarrantyPanel({ products, byCountry, defaultCountry, supportEmail, mode, onMode }: {
  products: { category: string; name: string }[]; supportEmail?: string
  byCountry?: Record<string, { category: string; name: string }[]>; defaultCountry?: string
  mode: Mode; onMode: (m: Mode) => void
}) {
  const [round, setRound] = useState(0)   // 從完成畫面／查詢結果切換時換新表單（讀取帶入的資料）

  function go(to: Mode, fromForm = false) {
    onMode(to)
    if (fromForm) {
      setRound(r => r + 1)
      requestAnimationFrame(() => document.getElementById('warranty')?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
    }
  }

  const tab = TABS.find(t => t.key === mode) ?? TABS[0]
  return (
    <div className="wty wty-embed" lang="en">
      <div className="seg" role="tablist" aria-label="Warranty and support">
        {TABS.map(t => (
          <button key={t.key} type="button" role="tab" aria-selected={tab.key === t.key} onClick={() => go(t.key)}>{t.label}</button>
        ))}
      </div>
      <p className="lead">{tab.lead}</p>
      <GlobalForm key={`${tab.key}-${round}`} mode={tab.key} products={products} byCountry={byCountry} defaultCountry={defaultCountry} onSwitch={to => go(to, true)} />
      {supportEmail && <p className="helper">Other questions? Email us at <a href={`mailto:${supportEmail}`}>{supportEmail}</a></p>}
    </div>
  )
}
