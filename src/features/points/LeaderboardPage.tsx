import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, Btn, Spinner, PageError } from '@/components/ui'
import { BOARD, C } from '@/constants/colors'
import { errorMessage } from '@/lib/api'
import { classService } from '@/lib/services'
import { pointsService } from '@/lib/pointsService'
import { useSubmit } from '@/lib/useSubmit'
import { useAuthStore } from '@/store/authStore'
import { formatStars, podiumOf, shortName, tvGrid, weekRangeLabel, type PodiumSpot } from '@/business/leaderboardView'
import type { LeaderRow } from '../../../server/src/utils/pointsRules'
import { MascotAvatar, Stars, boardVars, useEntrance } from './boardParts'

const STEP = {
  1: { bg: BOARD.gold, ink: BOARD.goldDeep, label: 'Hạng nhất' },
  2: { bg: BOARD.silver, ink: BOARD.silverDeep, label: 'Hạng nhì' },
  3: { bg: BOARD.bronze, ink: BOARD.bronzeDeep, label: 'Hạng ba' },
} as const

/**
 * "Bảng thi đua" — the whole class: a podium for the top 3, then an equal tile for
 * every other child. Students see it while the teacher keeps it on; the teacher can
 * project it full screen on the classroom TV (?tv=1).
 */
export function LeaderboardPage() {
  const { id = '' } = useParams()
  const role = useAuthStore((s) => s.user?.role)
  const isTeacher = role === 'teacher'
  const [params, setParams] = useSearchParams()
  const tv = isTeacher && params.get('tv') === '1'
  const cls = useQuery({ queryKey: ['class', id], queryFn: (): Promise<{ name: string }> => (isTeacher ? classService.get(id) : classService.getForStudent(id)) })
  // On the TV the board refreshes itself every minute: children who study during the lesson move up live.
  const board = useQuery({ queryKey: ['leaderboard', id], queryFn: () => pointsService.leaderboard(id), refetchInterval: tv ? 60_000 : false })
  const t = useEntrance(!!board.data)

  const setTv = useCallback((on: boolean) => {
    setParams(on ? { tv: '1' } : {}, { replace: true })
    if (on) document.documentElement.requestFullscreen?.().catch(() => { /* the overlay still fills the window */ })
    else if (document.fullscreenElement) void document.exitFullscreen?.()
  }, [setParams])

  if (board.isLoading || cls.isLoading) return <Spinner />
  if (!board.data) return <PageError>{errorMessage(board.error, 'Không mở được bảng thi đua.')}</PageError>
  const data = board.data
  const className = cls.data?.name ?? ''

  if (!data.on && !isTeacher) {
    return (
      <div className="space-y-4">
        <BackLink id={id} />
        <div className="space-y-3 rounded-3xl px-6 py-10 text-center" style={{ background: C.white, border: `2px solid ${C.line}` }}>
          <div className="text-5xl" aria-hidden="true">🙈</div>
          <h1 className="text-2xl font-black" style={{ color: C.ink }}>Cô đang tạm ẩn bảng thi đua</h1>
          <p className="font-semibold" style={{ color: C.muted }}>⭐ của em vẫn được cộng đủ. Khi cô mở lại, em sẽ thấy ngay.</p>
        </div>
      </div>
    )
  }

  if (tv) {
    return (
      <TvBoard
        className={className} weekStart={data.weekStart} rows={data.students} t={t}
        updatedAt={board.dataUpdatedAt} onExit={() => setTv(false)}
      />
    )
  }

  const { podium, rest } = podiumOf(data.students)
  const me = data.students.find((r) => r.id === data.me)

  return (
    <div className="space-y-4">
      <BackLink id={id} />
      {isTeacher && <TeacherControls classId={id} on={data.on} />}
      <section className="board space-y-5 rounded-[28px] p-4 sm:p-6" style={{ background: BOARD.field, ...boardVars }} aria-labelledby="board-title">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 id="board-title" className="text-3xl font-black tracking-tight sm:text-4xl" style={{ color: C.white }}>🏆 Bảng thi đua</h1>
            <p className="font-bold" style={{ color: BOARD.soft }}>{className} · Tuần {weekRangeLabel(data.weekStart)}</p>
          </div>
          {isTeacher && (
            <Btn onClick={() => setTv(true)} style={{ background: BOARD.gold, borderColor: BOARD.gold, color: BOARD.fieldDeep, ['--btn-edge' as string]: BOARD.goldDeep }}>📺 Chiếu lên TV</Btn>
          )}
        </div>

        {me && <MyStrip row={me} t={t} />}

        {data.students.length === 0 ? (
          <p className="py-8 text-center text-lg font-bold" style={{ color: BOARD.soft }}>Lớp chưa có học sinh nào.</p>
        ) : (
          <>
            {podium.length > 0 && <Podium spots={podium} me={data.me} t={t} />}
            {rest.length > 0 && (
              <ol className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4" aria-label="Các bạn trong lớp">
                {rest.map((r, i) => <Tile key={r.id} row={r} mine={r.id === data.me} t={t} index={i} />)}
              </ol>
            )}
          </>
        )}
        <p className="text-sm font-semibold" style={{ color: BOARD.soft }}>
          ⭐ được cộng dồn từ trước tới giờ, không bao giờ bị trừ. <StickerInline /> là ⭐ kiếm được tuần này.
        </p>
      </section>
    </div>
  )
}

function BackLink({ id }: { id: string }) {
  return <Link to={`/app/classes/${id}`} className="text-sm font-bold" style={{ color: C.muted }}>← Về lớp</Link>
}

/** The teacher's switch for what students see of the class: the board AND the yard. */
export function TeacherControls({ classId, on }: { classId: string; on: boolean }) {
  const qc = useQueryClient()
  const { run, busy, error } = useSubmit()
  const toggle = () => run(async () => {
    await classService.update(classId, { leaderboardOn: !on })
    await Promise.all([
      qc.invalidateQueries({ queryKey: ['leaderboard', classId] }),
      qc.invalidateQueries({ queryKey: ['yard', classId] }),
      qc.invalidateQueries({ queryKey: ['class', classId] }),
    ])
  })
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3" style={{ background: on ? C.mintSoft : C.sunSoft }}>
        <span className="font-extrabold" style={{ color: C.ink }} role="status">
          {on ? '👀 Học sinh đang xem được Bảng thi đua và Sân lớp.' : '🙈 Học sinh đang KHÔNG thấy Bảng thi đua và Sân lớp (chỉ cô thấy).'}
        </span>
        <Btn kind="ghost" size="sm" onClick={() => void toggle()} disabled={busy}>
          {on ? 'Ẩn với học sinh' : 'Cho học sinh xem'}
        </Btn>
      </div>
      {error && <Alert>{error}</Alert>}
    </div>
  )
}

function WeekSticker({ week, big = false, tight = false, style }: { week: number; big?: boolean; tight?: boolean; style?: CSSProperties }) {
  if (week <= 0) return null
  return (
    <span
      className={`sticker-stamp inline-block rounded-xl font-black whitespace-nowrap shadow-[0_3px_8px_rgba(0,0,0,0.18)] ${big ? 'px-3 py-1 text-base' : tight ? 'px-1.5 py-0.5 text-xs sm:px-2 sm:text-sm' : 'px-2 py-0.5 text-sm'}`}
      style={{ background: BOARD.sticker, color: BOARD.stickerInk, ...style }}
    >
      +{formatStars(week)} tuần này
    </span>
  )
}

/** In place of the week sticker for a child with no ⭐ yet: an invitation, never a "last place". */
function StartSticker({ style, className = 'px-2 py-0.5 text-sm' }: { style?: CSSProperties; className?: string }) {
  return (
    <span className={`sticker-stamp inline-block rounded-xl font-black whitespace-nowrap ${className}`}
      style={{ background: C.sunSoft, color: C.ink, ['--tilt' as string]: '-3deg', ...style }}>
      Bắt đầu nào!
    </span>
  )
}

function StickerInline() {
  return <span className="rounded-lg px-1.5 py-0.5 font-black" style={{ background: BOARD.sticker, color: BOARD.stickerInk }}>Nhãn xanh</span>
}

function StarOfWeek({ size = 'sm' }: { size?: 'sm' | 'lg' }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-full font-black whitespace-nowrap ${size === 'lg' ? 'px-3 py-1 text-base' : 'px-2 py-0.5 text-xs'}`}
      style={{ background: C.white, color: BOARD.fieldDeep, border: `2px solid ${BOARD.gold}` }}>
      🌟 Ngôi sao tuần
    </span>
  )
}

function MyStrip({ row, t }: { row: LeaderRow; t: number }) {
  return (
    <div className="flex items-center gap-3 rounded-2xl p-3 sm:p-4" style={{ background: C.white, boxShadow: `0 0 0 4px ${BOARD.gold}` }} data-testid="my-rank">
      <MascotAvatar mascotId={row.mascotId} frame={row.frame} size={60} />
      <div className="min-w-0 flex-1 space-y-1">
        <div className="text-xl font-black sm:text-2xl" style={{ color: C.ink }}>
          {row.total > 0 ? `Em đứng hạng ${row.rank}` : 'Học 1 từ là em có ⭐ đầu tiên!'}
        </div>
        <div className="font-bold" style={{ color: C.muted }}>
          <Stars value={row.total} t={t} className="text-lg font-black" style={{ color: C.ink }} /> ⭐ tổng · hôm nay +{formatStars(row.today)}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <WeekSticker week={row.week} style={{ ['--tilt' as string]: '-2deg' }} />
          {row.topOfWeek && <StarOfWeek />}
        </div>
      </div>
    </div>
  )
}

function Podium({ spots, me, t }: { spots: PodiumSpot[]; me: string | null; t: number }) {
  const height = { 1: 'h-32 sm:h-36', 2: 'h-24 sm:h-28', 3: 'h-20 sm:h-24' } as const
  return (
    <ol className="grid grid-cols-3 items-end gap-2 sm:gap-4" aria-label="Bục vinh quang">
      {spots.map(({ row, place }) => {
        const step = STEP[place]
        const mine = row.id === me
        return (
          <li key={row.id} className="flex min-w-0 flex-col items-center gap-1 text-center" aria-label={`${step.label}: ${row.name}`}>
            {row.topOfWeek && <StarOfWeek />}
            <MascotAvatar mascotId={row.mascotId} frame={row.frame} size={place === 1 ? 88 : 68} />
            <div className="w-full text-base leading-tight font-black break-words sm:text-lg" style={{ color: C.white }} title={row.name}>
              <span className="sm:hidden">{shortName(row.name)}</span><span className="hidden sm:inline">{row.name}</span>
              {mine && <span style={{ color: BOARD.gold }}> (em)</span>}
            </div>
            <div className="text-xl font-black sm:text-2xl" style={{ color: C.white }}><Stars value={row.total} t={t} /> ⭐</div>
            <div className={`podium-rise flex w-full flex-col items-center justify-start gap-1.5 rounded-t-2xl pt-2 ${height[place]}`}
              style={{ background: step.bg, animationDelay: `${(3 - place) * 90}ms`, boxShadow: mine ? `inset 0 0 0 4px ${C.white}` : undefined }}>
              <span className="text-4xl leading-none font-black sm:text-5xl" style={{ color: step.ink }} aria-hidden="true">{place}</span>
              <WeekSticker week={row.week} tight style={{ ['--tilt' as string]: place === 2 ? '-4deg' : '3deg', animationDelay: `${500 + place * 80}ms` }} />
            </div>
          </li>
        )
      })}
    </ol>
  )
}

function Tile({ row, mine, t, index }: { row: LeaderRow; mine: boolean; t: number; index: number }) {
  return (
    <li className="relative flex min-w-0 items-center gap-2 rounded-2xl px-2.5 pt-5 pb-2.5 sm:px-3 sm:pb-3"
      style={{ background: C.white, boxShadow: mine ? `0 0 0 4px ${BOARD.gold}` : '0 3px 10px rgba(0,0,0,0.18)' }}
      aria-label={row.total > 0 ? `Hạng ${row.rank}: ${row.name}` : `${row.name}: chưa có sao`}>
      <div className="shrink-0 sm:hidden"><MascotAvatar mascotId={row.mascotId} frame={row.frame} size={40} /></div>
      <div className="hidden shrink-0 sm:block"><MascotAvatar mascotId={row.mascotId} frame={row.frame} size={48} /></div>
      {row.total > 0 && <span className="absolute top-1.5 left-3 text-xs font-black" style={{ color: C.muted }}>#{row.rank}</span>}
      <div className="min-w-0 flex-1">
        <div className="line-clamp-2 leading-tight font-extrabold break-words" style={{ color: C.ink }} title={row.name}>
          <span className="sm:hidden">{shortName(row.name)}</span><span className="hidden sm:inline">{row.name}</span>
        </div>
        <div className="text-2xl leading-tight font-black" style={{ color: C.ink }}><Stars value={row.total} t={t} /> <span className="text-lg">⭐</span></div>
        {mine && <span className="text-xs font-black" style={{ color: C.brand }}>Đây là em</span>}
        {row.topOfWeek && <div><StarOfWeek /></div>}
      </div>
      <WeekSticker week={row.week}
        style={{ position: 'absolute', top: '-0.55rem', right: '-0.3rem', ['--tilt' as string]: index % 2 ? '4deg' : '-4deg', animationDelay: `${600 + Math.min(index, 20) * 35}ms` }} />
      {row.total === 0 && <StartSticker style={{ position: 'absolute', top: '-0.55rem', right: '-0.3rem', animationDelay: `${600 + Math.min(index, 20) * 35}ms` }} />}
    </li>
  )
}

/** Full screen for the classroom TV: everyone fits on one screen, readable from the back row. */
function TvBoard({ className, weekStart, rows, t, updatedAt, onExit }: {
  className: string; weekStart: string; rows: LeaderRow[]; t: number; updatedAt: number; onExit: () => void
}) {
  const { podium, rest } = podiumOf(rows)
  const area = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  useLayoutEffect(() => {
    const el = area.current
    if (!el) return
    const measure = () => setSize({ w: el.clientWidth, h: el.clientHeight })
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  // Esc leaves full screen (the browser does that); leave the TV view with it.
  useEffect(() => {
    const onChange = () => { if (!document.fullscreenElement) onExit() }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onExit() }
    document.addEventListener('fullscreenchange', onChange)
    window.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('fullscreenchange', onChange); window.removeEventListener('keydown', onKey) }
  }, [onExit])

  // Podium mascots follow the screen height: it changes once full screen kicks in.
  const [screenH, setScreenH] = useState(() => window.innerHeight)
  useEffect(() => {
    const onResize = () => setScreenH(window.innerHeight)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  const gap = 14
  const grid = tvGrid(rest.length, size.w, size.h, 2.1, gap)
  const th = grid.tileH
  const time = new Date(updatedAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })

  return (
    <div className="board fixed inset-0 z-50 flex flex-col gap-[2.2vh] px-[2.4vw] py-[2.4vh]" style={{ background: BOARD.field, ...boardVars }} data-testid="tv-board">
      <header className="flex items-center justify-between gap-6">
        <div className="min-w-0">
          <h1 className="truncate font-black tracking-tight" style={{ color: C.white, fontSize: '5vh', lineHeight: 1.05 }}>🏆 Bảng thi đua · {className}</h1>
          <p className="font-bold" style={{ color: BOARD.soft, fontSize: '2.6vh' }}>Tuần {weekRangeLabel(weekStart)} · cập nhật lúc {time}</p>
        </div>
        <Btn kind="ghost" onClick={onExit} style={{ background: 'transparent', color: C.white, borderColor: BOARD.line }}>✕ Thoát</Btn>
      </header>
      <div className="flex min-h-0 flex-1 gap-[2.4vw]">
        {podium.length > 0 && (
          <ol className="flex w-[30%] shrink-0 items-end gap-[1vw]" aria-label="Bục vinh quang">
            {podium.map(({ row, place }) => (
              <li key={row.id} className="flex min-w-0 flex-1 flex-col items-center gap-[0.6vh] text-center">
                {row.topOfWeek && <span className="rounded-full px-[1vh] py-[0.3vh] font-black whitespace-nowrap" style={{ background: C.white, color: BOARD.fieldDeep, border: `0.3vh solid ${BOARD.gold}`, fontSize: '1.8vh' }}>🌟 Ngôi sao tuần</span>}
                <MascotAvatar mascotId={row.mascotId} frame={row.frame} size={Math.round(screenH * (place === 1 ? 0.15 : 0.115))} />
                <div className="w-full leading-tight font-black break-words" style={{ color: C.white, fontSize: '2.9vh' }} title={row.name}>{shortName(row.name)}</div>
                <div className="font-black" style={{ color: C.white, fontSize: '4.2vh', lineHeight: 1 }}><Stars value={row.total} t={t} /> ⭐</div>
                <div className="podium-rise flex w-full flex-col items-center gap-[1vh] rounded-t-[2vh] pt-[1.2vh]"
                  style={{ background: STEP[place].bg, height: place === 1 ? '30vh' : place === 2 ? '23vh' : '18vh', animationDelay: `${(3 - place) * 90}ms` }}>
                  <span className="font-black" style={{ color: STEP[place].ink, fontSize: '9vh', lineHeight: 1 }}>{place}</span>
                  <WeekSticker week={row.week} big style={{ fontSize: '2.2vh', ['--tilt' as string]: place === 2 ? '-4deg' : '3deg', animationDelay: `${500 + place * 80}ms` }} />
                </div>
              </li>
            ))}
          </ol>
        )}
        <div ref={area} className="min-h-0 min-w-0 flex-1">
          {th > 0 && (
            <ol className="grid content-start" style={{ gridTemplateColumns: `repeat(${grid.cols}, ${grid.tileW}px)`, gridAutoRows: `${th}px`, gap }} aria-label="Các bạn trong lớp">
              {rest.map((r, i) => (
                <li key={r.id} className="relative flex min-w-0 items-center rounded-[1.6vh]" aria-label={r.total > 0 ? `Hạng ${r.rank}: ${r.name}` : `${r.name}: chưa có sao`}
                  style={{ background: C.white, gap: th * 0.08, padding: `0 ${th * 0.1}px` }}>
                  {r.total > 0 && <span className="absolute font-black" style={{ top: th * 0.06, left: th * 0.1, color: C.muted, fontSize: th * 0.13 }}>#{r.rank}</span>}
                  <MascotAvatar mascotId={r.mascotId} frame={r.frame} size={Math.round(th * 0.62)} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-extrabold" style={{ color: C.ink, fontSize: th * 0.21, lineHeight: 1.15 }} title={r.name}>{shortName(r.name)}</div>
                    <div className="font-black" style={{ color: C.ink, fontSize: th * 0.3, lineHeight: 1.05 }}><Stars value={r.total} t={t} /> ⭐</div>
                  </div>
                  <WeekSticker week={r.week}
                    style={{ position: 'absolute', top: -th * 0.1, right: -th * 0.05, fontSize: Math.max(12, th * 0.15), ['--tilt' as string]: i % 2 ? '4deg' : '-4deg', animationDelay: `${600 + Math.min(i, 30) * 30}ms` }} />
                  {r.total === 0 && <StartSticker className="px-2 py-0.5" style={{ position: 'absolute', top: -th * 0.1, right: -th * 0.05, fontSize: Math.max(12, th * 0.15), animationDelay: `${600 + Math.min(i, 30) * 30}ms` }} />}
                  {r.topOfWeek && <span className="absolute font-black" style={{ bottom: th * 0.06, right: th * 0.1, fontSize: th * 0.14 }} title="Ngôi sao tuần">🌟</span>}
                </li>
              ))}
            </ol>
          )}
          {rows.length === 0 && <p className="font-bold" style={{ color: BOARD.soft, fontSize: '3vh' }}>Lớp chưa có học sinh nào.</p>}
        </div>
      </div>
    </div>
  )
}
