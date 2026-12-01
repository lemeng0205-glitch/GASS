// v0.1.0 | 2026-12-01 | 查詢保固：輸入登錄時的 Email＋訂單編號，查看保固到期日與狀態
import Link from 'next/link'
import GlobalForm from '@/components/warranty/GlobalForms'

export const metadata = { title: 'Check Your Warranty' }

export default function Page() {
  return (
    <main className="wty-main">
      <Link href="/warranty" className="back rise">← Warranty &amp; Support</Link>
      <h1 className="rise" style={{ '--i': 1 } as React.CSSProperties}>Check Your Warranty</h1>
      <p className="lead rise" style={{ '--i': 2 } as React.CSSProperties}>Enter the email and order number you used when you registered.</p>
      <GlobalForm mode="lookup" products={[]} />
    </main>
  )
}
