import { useEffect, useSyncExternalStore } from 'react'
import { useAuthStore } from '@/store/authStore'
import { droppedCount, flushReviews, isFlushing, pendingCount, subscribe } from './reviewQueue'

/** Live count of answers not yet confirmed by the server; retries every 10 s and when back online. */
export function useReviewQueue() {
  const userId = useAuthStore((s) => s.user?.id) ?? ''
  const pending = useSyncExternalStore(subscribe, () => pendingCount(userId))
  const flushing = useSyncExternalStore(subscribe, isFlushing)
  const dropped = useSyncExternalStore(subscribe, droppedCount)

  useEffect(() => {
    if (!userId) return
    void flushReviews(userId)
    const retry = () => { if (pendingCount(userId)) void flushReviews(userId) }
    const timer = window.setInterval(retry, 10_000)
    window.addEventListener('online', retry)
    return () => { window.clearInterval(timer); window.removeEventListener('online', retry) }
  }, [userId])

  return { pending, flushing, dropped, retry: () => flushReviews(userId) }
}
