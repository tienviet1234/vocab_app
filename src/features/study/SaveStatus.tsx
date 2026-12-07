import { useEffect } from 'react'
import { Alert } from '@/components/ui'
import { C } from '@/constants/colors'

/** Answers waiting for the server (study + "Xếp loại từ" share one queue: lib/reviewQueue.ts). */
export function SaveStatus({ pending, flushing, dropped, onRetry }: { pending: number; flushing: boolean; dropped: number; onRetry: () => void }) {
  if (dropped) return <Alert>{dropped} câu không lưu được vì từ đã bị xóa / đổi, hoặc em không còn trong lớp.</Alert>
  // Only when sending has actually stopped with answers left (offline / server down) —
  // not for the split second every answer spends on its way, which just looks alarming.
  if (!pending || flushing) return null
  return (
    <div className="flex items-center justify-between gap-2 rounded-2xl px-4 py-2 text-sm font-bold" style={{ background: C.sunSoft, color: C.ink }} role="status">
      <span>⏳ {pending} câu đang chờ lưu lên máy chủ — đừng lo, máy vẫn giữ.</span>
      <button type="button" onClick={onRetry} className="underline">Thử lại</button>
    </div>
  )
}

/** Enter key = the main button of the screen. */
export function useEnter(handler: () => void, enabled: boolean) {
  useEffect(() => {
    if (!enabled) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Enter') { e.preventDefault(); handler() } }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [handler, enabled])
}
