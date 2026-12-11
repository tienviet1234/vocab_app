import { useEffect, useState, type CSSProperties } from 'react'
import { BOARD } from '@/constants/colors'
import { MascotArt } from '@/features/boxes/MascotArt'
import { AvatarFrame } from '@/features/boxes/AvatarFrame'
import { MASCOTS, MASCOT_BY_ID } from '../../../server/src/utils/mascots'
import { countUpValue, formatStars } from '@/business/leaderboardView'

/** CSS variables the board's stylesheet rules read (selection, focus ring, scrollbar). */
export const boardVars = {
  '--board-line': BOARD.line,
  '--board-gold': BOARD.gold,
  '--board-deep': BOARD.fieldDeep,
} as CSSProperties

const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/**
 * 0 → 1 once, when the board first opens (the count-up). Later refreshes (TV mode
 * reloads every minute) show the new numbers straight away: one entrance, not a loop.
 */
export function useEntrance(ready: boolean, ms = 900): number {
  const [t, setT] = useState(() => (reducedMotion() ? 1 : 0))
  const done = t >= 1
  useEffect(() => {
    if (!ready || done) return
    let frame = 0
    const start = performance.now()
    const tick = (now: number) => {
      const next = Math.min(1, (now - start) / ms)
      setT(next)
      if (next < 1) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [ready, ms, done])
  return t
}

/** A number of stars counted up with the entrance. The real value is always the accessible one. */
export function Stars({ value, t, className = '', style }: { value: number; t: number; className?: string; style?: CSSProperties }) {
  return (
    <span className={`tabular-nums ${className}`} style={style} data-value={value}>
      <span className="sr-only">{formatStars(value)} sao</span>
      <span aria-hidden="true">{formatStars(countUpValue(value, t))}</span>
    </span>
  )
}

/**
 * The child's picture on the board: their rarest mascot, or a "?" silhouette before their
 * first box — inside the frame they chose when they have one (a complete mascot set).
 */
export function MascotAvatar({ mascotId, size, frame = null }: { mascotId: string | null; size: number; frame?: string | null }) {
  const mascot = mascotId ? MASCOT_BY_ID.get(mascotId) : undefined
  const art = (s: number) => <MascotArt mascot={mascot ?? MASCOTS[0]} size={s} hidden={!mascot} />
  return frame ? <AvatarFrame frame={frame} size={size}>{art}</AvatarFrame> : art(size)
}
