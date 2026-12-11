import type { ReactNode } from 'react'
import { C, FRAME } from '@/constants/colors'
import { MASCOT_SET_BY_ID } from '../../../server/src/utils/collectionRules'

/**
 * A worn avatar frame: a two-colour ring in the set's colours, a light disc inside,
 * and the set's badge at the bottom right. `children` gets the size left for the picture.
 */
export function AvatarFrame({ frame, size, children }: { frame: string; size: number; children: (inner: number) => ReactNode }) {
  const colours = FRAME[frame]
  const set = MASCOT_SET_BY_ID.get(frame)
  if (!colours || !set) return <>{children(size)}</>
  const ring = Math.max(3, Math.round(size * 0.07))
  const badge = Math.max(16, Math.round(size * 0.34))
  return (
    <span
      className="relative inline-flex shrink-0 items-center justify-center rounded-full"
      style={{ width: size, height: size, padding: ring, background: `conic-gradient(from 200deg, ${colours.from}, ${colours.to}, ${colours.from}, ${colours.to}, ${colours.from})` }}
      data-frame={frame}
    >
      <span className="flex h-full w-full items-center justify-center overflow-hidden rounded-full" style={{ background: colours.inner }}>
        {children(Math.round((size - 2 * ring) * 0.92))}
      </span>
      <span
        aria-label={`Khung ${set.name}`} role="img"
        className="absolute flex items-center justify-center rounded-full leading-none"
        style={{ width: badge, height: badge, right: -badge * 0.12, bottom: -badge * 0.12, background: C.white, border: `2px solid ${colours.from}`, fontSize: badge * 0.56 }}
      >
        {set.emoji}
      </span>
    </span>
  )
}
