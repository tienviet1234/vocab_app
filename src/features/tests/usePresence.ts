import { useEffect, useRef } from 'react'
import { testService } from '@/lib/testService'

const HERE_EVERY_MS = 30_000
/** Another window in front (the page is still visible beside it) counts only after this long: a prompt or the notification bar is not leaving. */
const BLUR_MS = 1500

/**
 * While a test is open: tell the server when the child leaves the screen (another app, another
 * tab, screen off), when they are back and for how long, and every 30 s that they are there.
 * Reports go one after the other, so "back" never arrives before its "away". A lost report never
 * disturbs the child: the next one carries what matters.
 */
export function usePresence(attemptId: string, index: number): void {
  const at = useRef(index)
  useEffect(() => { at.current = index }, [index])
  useEffect(() => {
    let leftAt: number | null = null
    let blurTimer = 0
    let queue: Promise<unknown> = Promise.resolve()
    const send = (state: 'away' | 'back' | 'here', ms?: number) => {
      const i = at.current
      queue = queue.then(() => testService.presence(attemptId, state, i, ms)).catch(() => undefined)
    }
    const leave = (since = Date.now()) => { if (leftAt == null) { leftAt = since; send('away') } }
    const comeBack = () => {
      window.clearTimeout(blurTimer)
      if (leftAt == null || document.visibilityState === 'hidden') return
      send('back', Date.now() - leftAt)
      leftAt = null
    }
    const onVisibility = () => { if (document.visibilityState === 'hidden') leave(); else comeBack() }
    const onBlur = () => {
      const since = Date.now()
      window.clearTimeout(blurTimer)
      blurTimer = window.setTimeout(() => { if (!document.hasFocus()) leave(since) }, BLUR_MS)
    }
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('blur', onBlur)
    window.addEventListener('focus', comeBack)
    send('here')
    const timer = window.setInterval(() => { if (leftAt == null) send('here') }, HERE_EVERY_MS)
    return () => {
      window.clearInterval(timer)
      window.clearTimeout(blurTimer)
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('blur', onBlur)
      window.removeEventListener('focus', comeBack)
    }
  }, [attemptId])
}

/** Keeps the screen on (where the browser can): a child thinking must not look like a child who left. */
export function useScreenAwake(on: boolean): void {
  useEffect(() => {
    if (!on || !('wakeLock' in navigator)) return
    let lock: WakeLockSentinel | null = null
    let ended = false
    const ask = () => {
      if (document.visibilityState !== 'visible') return
      navigator.wakeLock.request('screen').then((l) => { if (ended) void l.release(); else lock = l }, () => undefined)
    }
    ask()
    document.addEventListener('visibilitychange', ask)
    return () => { ended = true; document.removeEventListener('visibilitychange', ask); void lock?.release() }
  }, [on])
}
