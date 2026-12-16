import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, Btn } from '@/components/ui'
import { BOARD, C } from '@/constants/colors'
import { errorMessage } from '@/lib/api'
import { pointsService, type MyPoints } from '@/lib/pointsService'
import { useSubmit } from '@/lib/useSubmit'
import { formatStars, goalProgress, weekdayLabel } from '@/business/leaderboardView'
import { DAILY_GOALS, type DailyGoal } from '../../../server/src/utils/pointsRules'
import { AnimIcon, Confetti } from '@/components/AnimIcon'
import { goalJustReached } from '@/business/motion'

export const MY_POINTS_KEY = ['my-points'] as const
export const useMyPoints = (enabled = true) => useQuery({ queryKey: MY_POINTS_KEY, queryFn: pointsService.mine, enabled })

/**
 * Today's ⭐ against the child's daily goal: a ring that fills, the week as 7 days,
 * the 3 goals to choose from. With `classId`, a way into the class's "Bảng thi đua" and "Sân lớp".
 */
export function DailyGoalCard({ classId, leaderboardOn = false }: { classId?: string; leaderboardOn?: boolean }) {
  const q = useMyPoints()
  const [choosing, setChoosing] = useState(false)
  if (q.isError) return <Alert>{errorMessage(q.error, 'Chưa xem được ⭐ của em.')}</Alert>
  if (!q.data) return null
  const p = q.data
  const g = goalProgress(p.todayPoints, p.goal, p.week)
  const goalInfo = DAILY_GOALS.find((d) => d.points === p.goal)

  return (
    <section className="space-y-4 rounded-3xl p-4 sm:p-5" style={{ background: C.white, border: `2px solid ${C.line}` }} aria-labelledby="goal-title" data-testid="daily-goal">
      <div className="flex items-center gap-4">
        <GoalRing share={g.share} reached={g.reached} today={p.todayPoints} goal={p.goal} />
        <div className="min-w-0 flex-1 space-y-1">
          <h2 id="goal-title" className="flex items-center gap-1.5 text-lg font-black sm:text-xl" style={{ color: C.ink }}><AnimIcon name="star" size={28} />Mục tiêu hôm nay</h2>
          <p className="font-extrabold sm:text-lg" style={{ color: g.reached ? C.mintInk : C.ink }} role="status">
            {g.reached ? '🎉 Em đã đạt mục tiêu hôm nay!' : p.todayPoints ? `Còn ${formatStars(g.left)} ⭐ nữa là đạt!` : `Học để nhận ${formatStars(p.goal)} ⭐ nhé!`}
          </p>
          <p className="text-sm font-bold" style={{ color: C.muted }}>
            {goalInfo?.emoji} {goalInfo?.label} · Tổng của em: {formatStars(p.total)} ⭐
          </p>
        </div>
      </div>

      <WeekDots week={p.week} today={p.today} />

      <div className="flex flex-wrap items-center gap-2">
        {classId && leaderboardOn && (
          <Link to={`/app/classes/${classId}/leaderboard`}>
            <Btn style={{ background: BOARD.field, borderColor: BOARD.field, ['--btn-edge' as string]: BOARD.fieldDeep }}><AnimIcon name="trophy" size={24} />Bảng thi đua</Btn>
          </Link>
        )}
        {classId && leaderboardOn && <Link to={`/app/classes/${classId}/yard`}><Btn kind="soft">🏡 Sân lớp</Btn></Link>}
        <Btn kind="ghost" size="sm" onClick={() => setChoosing((v) => !v)} aria-expanded={choosing}>
          {choosing ? 'Đóng' : '🎯 Đổi mục tiêu'}
        </Btn>
      </div>
      {choosing && <GoalPicker current={p.goal} onDone={() => setChoosing(false)} />}
    </section>
  )
}

function GoalRing({ share, reached, today, goal }: { share: number; reached: boolean; today: number; goal: number }) {
  const r = 46
  const len = 2 * Math.PI * r
  return (
    <div className="relative h-24 w-24 shrink-0 sm:h-28 sm:w-28" role="img" aria-label={`Hôm nay ${today} trên ${goal} sao`}>
      <svg viewBox="0 0 112 112" className="h-full w-full -rotate-90" aria-hidden="true">
        <circle cx="56" cy="56" r={r} fill="none" stroke={C.brandSoft} strokeWidth="12" />
        <circle cx="56" cy="56" r={r} fill="none" stroke={reached ? C.mint : C.sun} strokeWidth="12" strokeLinecap="round"
          strokeDasharray={len} strokeDashoffset={len * (1 - share)} style={{ transition: 'stroke-dashoffset 0.9s cubic-bezier(0.16, 1, 0.3, 1)' }} />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center" aria-hidden="true">
        <span className={`text-3xl leading-none font-black tabular-nums sm:text-4xl ${reached ? 'goal-pop' : ''}`} style={{ color: C.ink }}>{formatStars(today)}</span>
        <span className="text-sm font-extrabold" style={{ color: C.muted }}>/ {formatStars(goal)} ⭐</span>
      </div>
    </div>
  )
}

function WeekDots({ week, today }: { week: MyPoints['week']; today: string }) {
  return (
    <ol className="grid grid-cols-7 gap-1.5" aria-label="Tuần này">
      {week.map((d, i) => {
        const isToday = d.day === today
        const look = d.reached
          ? { background: C.sun, color: C.ink, border: `2px solid ${C.sun}` }
          : isToday
            ? { background: C.white, color: C.brand, border: `2px solid ${C.brand}` }
            : d.future
              ? { background: C.white, color: C.muted, border: `2px dashed ${C.line}` }
              : { background: C.bg, color: C.muted, border: `2px solid ${C.line}` }
        const said = d.reached ? 'đạt mục tiêu' : d.future ? 'chưa tới' : `${d.points} sao`
        return (
          <li key={d.day} className="flex flex-col items-center gap-1" aria-label={`${weekdayLabel(i)}: ${said}`}>
            <span className="flex h-10 w-10 items-center justify-center rounded-full text-sm font-black" style={look} aria-hidden="true">
              {d.reached ? '⭐' : d.future ? '' : d.points ? formatStars(d.points) : '·'}
            </span>
            <span className="text-xs font-black" style={{ color: isToday ? C.brand : C.muted }} aria-hidden="true">{isToday ? 'Nay' : weekdayLabel(i)}</span>
          </li>
        )
      })}
    </ol>
  )
}

function GoalPicker({ current, onDone }: { current: DailyGoal; onDone: () => void }) {
  const qc = useQueryClient()
  const { run, busy, error } = useSubmit()
  const pick = (goal: DailyGoal) => run(async () => {
    if (goal !== current) {
      await pointsService.setGoal(goal)
      await qc.invalidateQueries({ queryKey: MY_POINTS_KEY })
    }
    onDone()
  })
  return (
    <div className="space-y-2">
      <div className="grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Mục tiêu mỗi ngày">
        {DAILY_GOALS.map((g) => {
          const on = g.points === current
          return (
            <button key={g.points} type="button" role="radio" aria-checked={on} disabled={busy} onClick={() => void pick(g.points)}
              className="flex items-center gap-3 rounded-2xl px-4 py-3 text-left transition hover:brightness-[0.97] disabled:opacity-60"
              style={{ background: on ? C.brandSoft : C.white, border: `2px solid ${on ? C.brand : C.line}` }}>
              <span className="text-3xl" aria-hidden="true">{g.emoji}</span>
              <span>
                <span className="block font-black" style={{ color: on ? C.brand : C.ink }}>{g.label}</span>
                <span className="block text-sm font-bold" style={{ color: C.muted }}>{g.points} ⭐ mỗi ngày</span>
              </span>
            </button>
          )
        })}
      </div>
      {error && <Alert>{error}</Alert>}
    </div>
  )
}

/** On finish screens: today's ⭐ once every answer is saved (the server counts them). */
export function TodayStars({ saved }: { saved: boolean }) {
  const qc = useQueryClient()
  // Today's ⭐ as cached BEFORE this round's answers counted: confetti only when this round crossed the goal.
  const [before] = useState(() => qc.getQueryData<MyPoints>(MY_POINTS_KEY)?.todayPoints ?? null)
  useEffect(() => { if (saved) void qc.invalidateQueries({ queryKey: MY_POINTS_KEY }) }, [saved, qc])
  const q = useMyPoints(saved)
  if (!saved || !q.data || q.isFetching) return null
  const g = goalProgress(q.data.todayPoints, q.data.goal, q.data.week)
  const burst = goalJustReached(before, q.data.todayPoints, q.data.goal)
  return (
    <div className="relative mx-auto flex max-w-sm items-center justify-center gap-3 overflow-hidden rounded-2xl px-4 py-3" style={{ background: C.sunSoft }} data-testid="today-stars">
      {burst && <Confetti />}
      <AnimIcon name="star" size={40} className={burst ? 'ai-pop' : ''} />
      <div className="text-left">
        <div className="text-lg font-black" style={{ color: C.ink }}>Hôm nay em có {formatStars(q.data.todayPoints)} ⭐</div>
        <div className="text-sm font-bold" style={{ color: g.reached ? C.mintInk : C.muted }}>
          {g.reached ? '🎉 Đã đạt mục tiêu hôm nay!' : `Mục tiêu ${formatStars(q.data.goal)} ⭐ · còn ${formatStars(g.left)} ⭐`}
        </div>
      </div>
    </div>
  )
}
