import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type RefObject } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Btn, PageError, Spinner } from '@/components/ui'
import { C, FRAME, YARD } from '@/constants/colors'
import { errorMessage } from '@/lib/api'
import { classService } from '@/lib/services'
import { pointsService } from '@/lib/pointsService'
import { useAuthStore } from '@/store/authStore'
import { MascotArt } from '@/features/boxes/MascotArt'
import { MASCOT_BY_ID, type Mascot } from '../../../server/src/utils/mascots'
import { YARD_STARTER, isCheerful, yardBubbles, yardMascotId, type YardKid } from '../../../server/src/utils/yardRules'
import { bubbleOffset, bubbleRoom, bubbleTurn, laneBottoms, sproutIndex, tagWidth, yardGeometry, yardLayout, type YardSpot } from '@/business/yard'
import { TeacherControls } from './LeaderboardPage'

/** A new bubble turn every few seconds. */
const TURN_MS = 4500

/**
 * "Sân lớp" — every child of the class as their mascot, wandering a sunny yard. Bubbles
 * are today's good news written by the app (utils/yardRules.ts): no chat, no scores, no
 * ranks, short names only. Students see it while the teacher keeps the class board on;
 * the teacher projects it on the classroom TV (?tv=1), refreshed every 30 seconds.
 */
export function YardPage() {
  const { id = '' } = useParams()
  const isTeacher = useAuthStore((s) => s.user?.role) === 'teacher'
  const [params, setParams] = useSearchParams()
  const tv = isTeacher && params.get('tv') === '1'
  const cls = useQuery({ queryKey: ['class', id], queryFn: (): Promise<{ name: string }> => (isTeacher ? classService.get(id) : classService.getForStudent(id)) })
  const yard = useQuery({ queryKey: ['yard', id], queryFn: () => pointsService.yard(id), refetchInterval: tv ? 30_000 : 60_000 })

  const setTv = useCallback((on: boolean) => {
    setParams(on ? { tv: '1' } : {}, { replace: true })
    if (on) document.documentElement.requestFullscreen?.().catch(() => { /* the overlay still fills the window */ })
    else if (document.fullscreenElement) void document.exitFullscreen?.()
  }, [setParams])

  if (yard.isLoading || cls.isLoading) return <Spinner />
  if (!yard.data) return <PageError>{errorMessage(yard.error, 'Không mở được sân lớp.')}</PageError>
  const data = yard.data
  const className = cls.data?.name ?? ''

  if (!data.on && !isTeacher) {
    return (
      <div className="space-y-4">
        <BackLink id={id} />
        <div className="space-y-3 rounded-[28px] px-6 py-10 text-center" style={{ background: C.white, border: `2px solid ${C.line}` }}>
          <div className="text-5xl" aria-hidden="true">🙈</div>
          <h1 className="text-2xl font-black" style={{ color: C.ink }}>Cô đang tạm đóng sân lớp</h1>
          <p className="font-semibold" style={{ color: C.muted }}>Em vẫn học và nhận ⭐ bình thường. Khi cô mở lại, em sẽ thấy các bạn ở đây.</p>
        </div>
      </div>
    )
  }

  if (tv) return <TvYard className={className} kids={data.kids} updatedAt={yard.dataUpdatedAt} onExit={() => setTv(false)} />

  return (
    <div className="space-y-4">
      <BackLink id={id} />
      {isTeacher && <TeacherControls classId={id} on={data.on} />}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-3xl font-black tracking-tight sm:text-4xl" style={{ color: C.ink }}>🏡 Sân lớp</h1>
          <p className="max-w-prose font-semibold" style={{ color: C.muted }}>
            {className && <>{className} · </>}Hôm nay các bạn học gì? App tự viết lời khen — không ai nhắn tin được ở đây.
          </p>
        </div>
        {isTeacher && <Btn onClick={() => setTv(true)}>📺 Chiếu lên TV</Btn>}
      </div>
      <LiveCount kids={data.kids} />
      <YardScene kids={data.kids} me={data.me} tv={false} />
      <KidList kids={data.kids} me={data.me} />
    </div>
  )
}

function BackLink({ id }: { id: string }) {
  return <Link to={`/app/classes/${id}`} className="text-sm font-bold" style={{ color: C.muted }}>← Về lớp</Link>
}

/** "✏️ 3 bạn đang học" — only ever a count of children practising right now. */
function LiveCount({ kids, style }: { kids: YardKid[]; style?: CSSProperties }) {
  const n = kids.filter((k) => k.facts.studyingNow).length
  if (!n) return null
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-black" style={{ background: C.white, color: C.ink, boxShadow: `0 3px 10px ${YARD.bubbleShadow}`, ...style }} data-testid="yard-live">
      <span className="yard-pencil inline-block" aria-hidden="true">✏️</span>{n} bạn đang học
    </span>
  )
}

/** Everything the yard shows, as text: for screen readers (the scene itself is drawing). */
function KidList({ kids, me }: { kids: YardKid[]; me: string | null }) {
  return (
    <ul className="sr-only" aria-label="Các bạn ở sân lớp">
      {kids.map((k) => {
        const news = yardBubbles(k.facts)
        return <li key={k.id}>{k.shortName}{k.id === me ? ' (em)' : ''}: {news.length ? news.join(', ') : 'đang dạo sân'}{k.facts.studyingNow ? ', đang học' : ''}</li>
      })}
    </ul>
  )
}

function useSize(ref: RefObject<HTMLElement | null>) {
  const [size, setSize] = useState({ w: 0, h: 0 })
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const measure = () => setSize({ w: el.clientWidth, h: el.clientHeight })
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [ref])
  return size
}

function useTick(ms: number) {
  const [tick, setTick] = useState(0)
  useEffect(() => {
    const t = window.setInterval(() => { if (!document.hidden) setTick((n) => n + 1) }, ms)
    return () => window.clearInterval(t)
  }, [ms])
  return tick
}

/** The yard itself. In the app its height follows the number of rows; on the TV it fills the screen. */
function YardScene({ kids, me, tv }: { kids: YardKid[]; me: string | null; tv: boolean }) {
  const box = useRef<HTMLDivElement>(null)
  const { w: measuredW, h: measuredH } = useSize(box)
  const w = measuredW || 360
  const screenH = measuredH || window.innerHeight
  const font = tv ? Math.max(18, Math.round(screenH * 0.024)) : 12
  const label = (k: YardKid) => `${k.shortName}${k.id === me ? ' (em)' : ''}`
  const widest = kids.reduce((m, k) => Math.max(m, tagWidth(label(k), font)), 60)
  const g = yardGeometry(w, kids.length, widest, tv ? Math.max(240, w / 8) : 100)
  // A name longer than its tag wraps: plan the row for 2 lines then.
  const tagH = Math.ceil(font * 1.18 * (widest > g.tag ? 2 : 1) + 8)
  const skyH = tv ? Math.round(screenH * 0.3) : 150
  const pad = 14
  const behindHorizon = 24
  // A bubble stands on its child's head and reaches up: each row leaves room for it, so it never
  // covers the name of the child in the row behind.
  const bubbleFont = bubbleFontOf(font)
  const bubbleUp = (s: number) => Math.max(0, bubbleHeightOf(bubbleFont) + BUBBLE_GAP - Math.round(s * BUBBLE_SINK))
  let size: number
  if (tv) {
    const scales = Array.from({ length: g.lanes }, (_, l) => (g.lanes === 1 ? 1 : 0.78 + 0.22 * (l / (g.lanes - 1)))).reduce((a, b) => a + b, 0)
    const room = screenH - skyH - pad - behindHorizon - g.lanes * (tagH + 8 + bubbleHeightOf(bubbleFont) + BUBBLE_GAP)
    size = Math.max(36, Math.min(g.slot * 0.82, screenH * 0.2, room / ((0.94 - BUBBLE_SINK) * scales)))
  } else {
    size = Math.max(48, Math.min(g.slot * 0.9, 104))
  }
  const rowH = (scale: number) => Math.round(size * scale * 0.94) + tagH + 8 + bubbleUp(size * scale)
  const bottoms = laneBottoms(g.lanes, rowH, pad)
  const groundH = tv ? screenH - skyH : (bottoms[0] ?? pad) + rowH(g.lanes === 1 ? 1 : 0.78) + behindHorizon
  const height = tv ? screenH : Math.max(380, skyH + groundH)

  const spots = useMemo(() => yardLayout(kids.map((k) => k.id), g.cols, g.edge, g.ampShare), [kids, g.cols, g.edge, g.ampShare])
  const news = useMemo(() => kids.map((k) => ({ id: k.id, bubbles: yardBubbles(k.facts) })), [kids])
  const tick = useTick(TURN_MS)
  const turns = bubbleTurn(news, tick, bubbleRoom(w, tv), me)

  return (
    <div ref={box} className={`relative overflow-hidden ${tv ? 'h-full' : 'rounded-[28px]'}`} data-testid="yard" aria-hidden="true"
      style={{ height: tv ? '100%' : height, background: `linear-gradient(${YARD.skyTop}, ${YARD.skyLow} ${skyH}px)` }}>
      <Sky skyH={skyH} />
      <Ground skyH={skyH} />
      {kids.map((k, i) => (
        <Kid key={k.id} kid={k} label={label(k)} spot={spots[i]} size={size} bottom={bottoms[spots[i].lane]} width={w} tagW={g.tag} font={font}
          bubble={turns.get(k.id) ?? null} mine={k.id === me} tv={tv} />
      ))}
      {kids.length === 0 && (
        <p className="absolute inset-x-0 text-center font-black" style={{ top: skyH + 60, color: C.white, fontSize: tv ? '4vh' : 20 }}>Lớp chưa có bạn nào ở sân.</p>
      )}
    </div>
  )
}

/** The mascot drawn for a child: their own, or a sprout in their own colour. */
function lookOf(kid: YardKid): Mascot {
  const id = yardMascotId(kid.mascotId)
  const m = MASCOT_BY_ID.get(id)!
  if (id !== YARD_STARTER || kid.mascotId === YARD_STARTER) return m
  const [body, belly] = YARD.sprouts[sproutIndex(kid.id, YARD.sprouts.length)]
  return { ...m, body, belly }
}

function Sky({ skyH }: { skyH: number }) {
  const sun = Math.round(Math.min(120, skyH * 0.55))
  const clouds = [
    { top: 0.12, size: 1, dur: 95, delay: -20 },
    { top: 0.4, size: 0.7, dur: 120, delay: -75 },
    { top: 0.22, size: 0.85, dur: 140, delay: -110 },
  ]
  return (
    <>
      <div className="yard-sun absolute rounded-full" style={{
        width: sun, height: sun, right: '7%', top: skyH * 0.14,
        background: `radial-gradient(circle, ${C.sun} 0 58%, ${YARD.sunGlow} 60%, transparent 72%)`,
      }} />
      {clouds.map((c, i) => (
        <div key={i} className="yard-cloud absolute left-0" style={{ top: skyH * c.top, ['--dur' as string]: `${c.dur}s`, ['--delay' as string]: `${c.delay}s` }}>
          <svg width={Math.round(skyH * 0.9 * c.size)} height={Math.round(skyH * 0.4 * c.size)} viewBox="0 0 90 40">
            <ellipse cx="30" cy="26" rx="22" ry="13" fill={YARD.cloud} />
            <ellipse cx="52" cy="18" rx="22" ry="17" fill={YARD.cloud} />
            <ellipse cx="68" cy="27" rx="18" ry="12" fill={YARD.cloud} />
          </svg>
        </div>
      ))}
    </>
  )
}

function Ground({ skyH }: { skyH: number }) {
  const hill = Math.round(Math.max(48, skyH * 0.42))
  const tree = Math.round(Math.max(70, skyH * 0.8))
  return (
    <>
      <svg className="absolute inset-x-0 w-full" style={{ top: skyH - hill + 4, height: hill }} viewBox="0 0 1000 100" preserveAspectRatio="none">
        <path d="M0 70 C 150 10, 330 20, 480 60 S 820 20, 1000 50 V100 H0 Z" fill={YARD.hillBack} />
        <path d="M0 88 C 220 50, 420 62, 620 84 S 900 64, 1000 80 V100 H0 Z" fill={YARD.hillMid} />
      </svg>
      {[0.05, 0.9, 0.72].map((x, i) => (
        <svg key={x} className="absolute" style={{ left: `${x * 100}%`, top: skyH - tree * (i === 2 ? 0.72 : 0.9), width: tree * (i === 2 ? 0.7 : 1), height: tree * (i === 2 ? 0.7 : 1) }} viewBox="0 0 100 100">
          <rect x="44" y="58" width="12" height="40" rx="5" fill={YARD.trunk} />
          <circle cx="50" cy="40" r="30" fill={YARD.leaf} />
          <circle cx="32" cy="52" r="20" fill={YARD.leaf} />
          <circle cx="68" cy="52" r="20" fill={YARD.leaf} />
          <circle cx="42" cy="30" r="12" fill={YARD.leafLight} />
        </svg>
      ))}
      <div className="absolute inset-x-0 bottom-0" style={{ top: skyH, background: `linear-gradient(${YARD.grass}, ${YARD.grassDeep})` }} />
    </>
  )
}

function Kid({ kid, label, spot, size, bottom, width, tagW, font, bubble, mine, tv }: {
  kid: YardKid; label: string; spot: YardSpot; size: number; bottom: number; width: number; tagW: number; font: number; bubble: string | null; mine: boolean; tv: boolean
}) {
  const s = Math.round(size * spot.scale)
  const frame = kid.frame ? FRAME[kid.frame] : undefined
  return (
    <div className="yard-kid" data-testid="yard-kid" data-kid={kid.id} data-bubble={bubble ?? ''} data-studying={kid.facts.studyingNow ? '1' : ''}
      style={{ left: `${spot.x * 100}%`, bottom, zIndex: (bubble ? 100 : 10) + spot.lane }}>
      <div className="yard-walk" style={{ ['--amp' as string]: `${Math.round(spot.amp * width)}px`, ['--dur' as string]: `${spot.dur.toFixed(2)}s`, ['--delay' as string]: `${spot.delay.toFixed(2)}s` }}>
        <div className="relative" style={{ width: s, height: s * 0.94 }} data-testid="yard-body">
          {/* The bubble sits on the top of the child's own head (the sprout's leaves), not on the name of the child behind. */}
          {bubble && (
            <div className="absolute inset-x-0 z-10" style={{ top: Math.round(s * BUBBLE_SINK) }}>
              <Bubble key={bubble} text={bubble} font={bubbleFontOf(font)} center={spot.x * width} amp={spot.amp * width} yardW={width} />
            </div>
          )}
          <span className="yard-shadow absolute left-1/2 rounded-full" style={{ width: s * 0.62, height: s * 0.1, bottom: s * 0.02, marginLeft: -s * 0.31, background: YARD.shadow }} />
          <div className={`absolute inset-0 ${isCheerful(kid.facts) ? 'yard-hop' : 'yard-bob'}`}><MascotArt mascot={lookOf(kid)} size={s} /></div>
          {kid.facts.studyingNow && (
            <span className="yard-pencil absolute leading-none" style={{ right: -s * 0.08, top: s * 0.04, fontSize: Math.round(s * 0.3) }}>✏️</span>
          )}
        </div>
        <span className="mt-1 rounded-2xl px-1.5 py-0.5 text-center font-black" data-testid="yard-tag"
          style={{
            fontSize: font, lineHeight: 1.18, maxWidth: tagW, width: 'max-content', color: C.ink, background: mine ? C.sun : C.white,
            border: `${tv ? 3 : 2}px solid ${frame ? frame.from : mine ? C.sun : C.white}`, boxShadow: `0 3px 8px ${YARD.shadow}`,
          }}>
          {label}
        </span>
      </div>
    </div>
  )
}

/** How far down the child's head the bubble's foot stands (the top of the art is the sprout's leaves). */
const BUBBLE_SINK = 0.3
/** Room between a bubble's top and the name tag of the row behind (its point + a little air). */
const BUBBLE_GAP = 12
const bubbleFontOf = (font: number) => Math.max(13, Math.round(font * 0.95))
/** The bubble's fixed height: one line of text (the texts are short and never wrap), emoji included. */
const bubbleHeightOf = (font: number) => Math.ceil(font * 1.5) + 10

/** App-written good news, above the head: always inside the yard, wherever the child walks. */
function Bubble({ text, font, center, amp, yardW }: { text: string; font: number; center: number; amp: number; yardW: number }) {
  const ref = useRef<HTMLDivElement>(null)
  const [w, setW] = useState(0)
  // offsetWidth ignores the pop-in scale, so this is the bubble's real width.
  useLayoutEffect(() => { if (ref.current) setW(ref.current.offsetWidth) }, [text, font])
  const { left, tail } = bubbleOffset(center, amp, w, yardW)
  return (
    <div ref={ref} className="yard-bubble absolute bottom-0 flex items-center whitespace-nowrap rounded-2xl px-3 font-extrabold"
      style={{
        left: '50%', marginLeft: left, height: bubbleHeightOf(font), fontSize: font, lineHeight: 1, color: C.ink, background: C.white,
        boxShadow: `0 6px 14px ${YARD.bubbleShadow}`, visibility: w ? 'visible' : 'hidden',
      }}>
      {text}
      <span className="absolute -bottom-1.5 h-3.5 w-3.5 rotate-45" style={{ background: C.white, left: tail }} />
    </div>
  )
}

/** Full screen for the classroom TV. */
function TvYard({ className, kids, updatedAt, onExit }: { className: string; kids: YardKid[]; updatedAt: number; onExit: () => void }) {
  useEffect(() => {
    const onChange = () => { if (!document.fullscreenElement) onExit() }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onExit() }
    document.addEventListener('fullscreenchange', onChange)
    window.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('fullscreenchange', onChange); window.removeEventListener('keydown', onKey) }
  }, [onExit])
  const time = new Date(updatedAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })
  return (
    <div className="fixed inset-0 z-50" data-testid="tv-yard">
      <YardScene kids={kids} me={null} tv />
      <header className="absolute inset-x-0 top-0 z-[200] flex items-start justify-between gap-6 px-[2.4vw] py-[2vh]">
        <div className="min-w-0 space-y-[0.8vh]">
          <h1 className="truncate font-black tracking-tight" style={{ color: YARD.skyInk, fontSize: '5vh', lineHeight: 1.05 }}>🏡 Sân lớp · {className}</h1>
          <div className="flex flex-wrap items-center gap-[1vw]">
            <span className="font-bold" style={{ color: YARD.skyInk, fontSize: '2.4vh' }}>Cập nhật lúc {time}</span>
            <LiveCount kids={kids} style={{ fontSize: '2.4vh' }} />
          </div>
        </div>
        <Btn kind="ghost" onClick={onExit} style={{ background: C.white, color: C.ink, borderColor: C.white }}>✕ Thoát</Btn>
      </header>
    </div>
  )
}
