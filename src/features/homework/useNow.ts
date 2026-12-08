import { useEffect, useState } from 'react'

/** Ticks once a minute so "hạn tối nay 21:00" / "đã quá hạn" stay true while the page is open. */
export function useNow(ms = 60_000): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), ms)
    return () => window.clearInterval(t)
  }, [ms])
  return now
}
