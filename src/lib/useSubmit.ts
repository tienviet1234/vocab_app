import { useCallback, useRef, useState } from 'react'
import { errorMessage } from './api'

/**
 * Run a write action once at a time. The lock is a ref, not state: two clicks in
 * the same tick both still see `busy === false` in state, and would send twice.
 */
export function useSubmit() {
  const lock = useRef(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const run = useCallback(async (action: () => Promise<void>) => {
    if (lock.current) return
    lock.current = true
    setBusy(true)
    setError(null)
    try {
      await action()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      lock.current = false
      setBusy(false)
    }
  }, [])

  return { run, busy, error, setError }
}
