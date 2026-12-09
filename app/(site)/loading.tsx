// v0.1.0 | 2026-12-09 | 換頁時立刻顯示的載入畫面（點國家、切語言後不用空等；不依賴語言，中英共用）
export default function Loading() {
  return (
    <main className="flex min-h-[60svh] items-center justify-center" role="status" aria-label="Loading">
      <span aria-hidden className="h-8 w-8 animate-spin rounded-full border-2 border-[var(--rule)] border-t-[var(--accent)]" />
    </main>
  )
}
