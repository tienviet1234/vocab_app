import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { C } from '@/constants/colors'
import type { IconPlay } from '@/business/motion'

/**
 * The app's 12 hand-drawn animated icons (design direction A, 14/12) — one 48×48 grid,
 * ink outlines, fills from C. Motion rules live in business/motion.ts:
 *  - play="loop": the screen's one call-to-action; pauses while scrolled out of view;
 *  - play="once": plays when it appears, then rests (the default);
 *  - play="still": drawn only.
 * Tapping an icon plays it again. prefers-reduced-motion stops all of it (index.css).
 * Always decorative (aria-hidden): the words next to it carry the meaning.
 */
export type IconName = 'gift' | 'clock' | 'flame' | 'star' | 'check' | 'trophy' | 'bell' | 'book' | 'pencil' | 'speaker' | 'rocket' | 'lock'

const S = { stroke: C.ink, strokeWidth: 2.5, strokeLinejoin: 'round' as const }

/** `ink`: colour of the open line work (sound waves, lock shackle) — white on a filled button. */
function shapes(name: IconName, ink: string): ReactNode {
  switch (name) {
    case 'gift': return <>
      <g className="ai-lid">
        <rect x="6" y="14" width="36" height="9" rx="3" fill={C.coral} {...S} />
        <path d="M24 14c-4-7-12-6-10-1 1 2 6 1 10 1zm0 0c4-7 12-6 10-1-1 2-6 1-10 1z" fill={C.sun} {...S} />
      </g>
      <rect x="9" y="23" width="30" height="19" rx="3" fill={C.sun} {...S} />
      <rect x="21" y="23" width="6" height="19" fill={C.coral} />
    </>
    case 'clock': return <g className="ai-shake">
      <circle cx="24" cy="26" r="15" fill={C.white} stroke={C.ink} strokeWidth="3" />
      <path d="M24 18v8l5 3" stroke={C.brand} strokeWidth="3" strokeLinecap="round" fill="none" />
      <path d="M9 13l6-5M39 13l-6-5" stroke={C.ink} strokeWidth="3" strokeLinecap="round" />
    </g>
    case 'flame': return <g className="ai-flick">
      <path d="M24 4c3 8 12 12 12 24a12 12 0 0 1-24 0c0-6 3-9 6-12 0 5 2 7 4 7-1-7 0-13 2-19z" fill={C.coral} {...S} />
      <path d="M24 26c2 3 5 5 5 9a5 5 0 0 1-10 0c0-3 2-5 5-9z" fill={C.sun} />
    </g>
    case 'star': return <path className="ai-twinkle" d="M24 5l5.6 11.8 12.9 1.6-9.5 8.9 2.4 12.8L24 33.8 12.6 40.1l2.4-12.8-9.5-8.9 12.9-1.6z" fill={C.sun} {...S} />
    case 'check': return <>
      <circle cx="24" cy="24" r="19" fill={C.mint} {...S} />
      <path className="ai-draw" d="M15 25l6 6 12-13" fill="none" stroke={C.white} strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
    </>
    case 'trophy': return <g className="ai-float">
      <path d="M14 8h20v10a10 10 0 0 1-20 0z" fill={C.sun} stroke={C.ink} strokeWidth="2" />
      <path d="M14 11H8c0 6 3 9 7 9M34 11h6c0 6-3 9-7 9" fill="none" stroke={C.ink} strokeWidth="2" />
      <path d="M24 28v6M17 40h14l-2-6H19z" fill={C.sun} stroke={C.ink} strokeWidth="2" strokeLinejoin="round" />
      <path className="ai-shine" d="M19 10l-3 10" stroke={C.white} strokeWidth="2.5" strokeLinecap="round" />
    </g>
    case 'bell': return <g className="ai-swing">
      <path d="M24 6a3 3 0 0 1 3 3c6 2 9 7 9 14v8l4 5H8l4-5v-8c0-7 3-12 9-14a3 3 0 0 1 3-3z" fill={C.sun} {...S} />
      <path d="M20 40a4 4 0 0 0 8 0" fill="none" stroke={C.ink} strokeWidth="2.5" />
    </g>
    case 'book': return <>
      <path d="M24 12c-5-3-11-4-18-3v28c7-1 13 0 18 3z" fill={C.brandSoft} {...S} />
      <path d="M24 12c5-3 11-4 18-3v28c-7-1-13 0-18 3z" fill={C.white} {...S} />
      <path className="ai-page" d="M24 12c5-3 11-4 18-3v28c-7-1-13 0-18 3z" fill={C.brand} opacity=".85" />
    </>
    case 'pencil': return <g className="ai-write">
      <path d="M10 38l2-9 20-20 7 7-20 20z" fill={C.sun} {...S} />
      <path d="M28 13l7 7M12 29l7 7" stroke={C.ink} strokeWidth="2.5" />
    </g>
    case 'speaker': return <>
      <path d="M8 19h7l9-8v26l-9-8H8z" fill={C.brand} {...S} />
      <path className="ai-w1" d="M30 18a8 8 0 0 1 0 12" fill="none" stroke={ink} strokeWidth="3" strokeLinecap="round" />
      <path className="ai-w2" d="M35 13a15 15 0 0 1 0 22" fill="none" stroke={ink} strokeWidth="3" strokeLinecap="round" />
    </>
    case 'rocket': return <g className="ai-float">
      <path d="M24 4c7 5 10 13 9 24H15C14 17 17 9 24 4z" fill={C.white} {...S} />
      <circle cx="24" cy="18" r="4" fill={C.brand} />
      <path d="M15 24l-6 7 6 1M33 24l6 7-6 1" fill={C.coral} {...S} />
      <path className="ai-fire" d="M19 32c1 6 3 9 5 11 2-2 4-5 5-11z" fill={C.sun} stroke={C.ink} strokeWidth="2" />
    </g>
    case 'lock': return <>
      <path className="ai-shackle" d="M16 22v-6a8 8 0 0 1 16 0v6" fill="none" stroke={ink} strokeWidth="3.5" />
      <rect x="11" y="21" width="26" height="20" rx="5" fill={C.sun} {...S} />
      <circle cx="24" cy="31" r="3" fill={C.ink} />
    </>
  }
}

export function AnimIcon({ name, size = 40, play = 'once', ink = C.ink, className = '', style }: {
  name: IconName; size?: number; play?: IconPlay; ink?: string; className?: string; style?: CSSProperties
}) {
  // Each replay remounts the drawing so its CSS animation starts over.
  const [run, setRun] = useState(0)
  const mode = run > 0 && play === 'still' ? 'once' : play
  const ref = useRef<SVGSVGElement>(null)
  const [visible, setVisible] = useState(true)
  // A looping icon scrolled out of view stops (no motion nobody sees, no battery spent on it).
  useEffect(() => {
    const el = ref.current
    if (mode !== 'loop' || !el || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting))
    io.observe(el)
    return () => io.disconnect()
  }, [mode, run])
  // Pressing the icon — or the button / link it sits in — plays it again.
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const host: Element = el.closest('button, a, [data-icon-host]') ?? el
    const replay = () => setRun((n) => n + 1)
    host.addEventListener('pointerdown', replay)
    return () => host.removeEventListener('pointerdown', replay)
  }, [run])
  const cls = ['ai', mode === 'still' ? '' : `ai-${mode}`, mode === 'loop' && !visible ? 'ai-paused' : '', className].filter(Boolean).join(' ')
  return (
    <svg
      key={run} ref={ref} className={cls} style={style} width={size} height={size} viewBox="0 0 48 48"
      aria-hidden="true" focusable="false" data-icon={name}
    >
      {shapes(name, ink)}
    </svg>
  )
}

const CONFETTI = [C.brand, C.sun, C.coral, C.mint]

/** A one-time burst of confetti over its (relative, overflow-hidden) parent — results, goal reached. */
export function Confetti({ pieces = 18 }: { pieces?: number }) {
  return (
    <span className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true" data-testid="confetti">
      {Array.from({ length: pieces }, (_, i) => (
        <span key={i} className="ai-cf" style={{
          left: `${((i * 37) % 100)}%`,
          background: CONFETTI[i % CONFETTI.length],
          animationDelay: `${(i % 6) * 0.06}s`,
          ['--ai-cf-x' as string]: `${(i % 2 ? 1 : -1) * (10 + (i * 7) % 30)}px`,
        }} />
      ))}
    </span>
  )
}
