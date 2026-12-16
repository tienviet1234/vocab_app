import { AnimIcon } from '@/components/AnimIcon'
import { C } from '@/constants/colors'
import { MARK_SAID } from '@/business/selfStudyView'
import { shortDayLabel } from '@/business/lessonDays'
import type { Goal } from '@/lib/selfStudyService'
import type { DayMark } from '../../../server/src/utils/promiseRules'

const LOOK: Record<DayMark, { background: string; color: string; border: string }> = {
  kept: { background: C.mintInk, color: C.white, border: `2px solid ${C.mintInk}` },
  missed: { background: C.coralSoft, color: C.ink, border: `2px solid ${C.coralSoft}` },
  today: { background: C.white, color: C.brand, border: `2px solid ${C.brand}` },
  future: { background: C.white, color: C.muted, border: `2px dashed ${C.line}` },
}

/** The promised days, one circle each: ✓ kept, ✕ missed, today's count, empty = still to come. */
export function DayMarks({ goal, small = false }: { goal: Goal; small?: boolean }) {
  return (
    <ol className="flex flex-wrap gap-x-1.5 gap-y-2" aria-label={`Từng ngày của lời hứa ${goal.name}`} data-testid="goal-days">
      {goal.days.map((d) => (
        <li key={d.day} className={`flex flex-col items-center gap-0.5 ${small ? 'w-9' : 'w-11'}`} data-mark={d.mark} aria-label={`${shortDayLabel(d.day)}: ${goal.kind === 'dailyWords' ? `${d.count} từ, ` : ''}${MARK_SAID[d.mark]}`}>
          <span className={`flex items-center justify-center rounded-full font-black tabular-nums ${small ? 'h-7 w-7 text-xs' : 'h-10 w-10 text-sm'}`} style={LOOK[d.mark]} aria-hidden="true">
            {d.mark === 'kept' ? '✓' : d.mark === 'missed' ? '✕' : d.mark === 'today' ? (goal.kind === 'dailyWords' ? d.count : 'Nay') : ''}
          </span>
          <span className="text-xs font-bold tabular-nums" style={{ color: d.mark === 'today' ? C.brand : C.muted }} aria-hidden="true">{d.day.slice(8, 10)}/{d.day.slice(5, 7)}</span>
        </li>
      ))}
    </ol>
  )
}

/** "🔥 Giữ lời hứa 5 ngày": promised days kept in a row. Nothing while there is none. */
export function PromiseBadge({ streak, small = false }: { streak: number; small?: boolean }) {
  if (!streak) return null
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full font-black whitespace-nowrap ${small ? 'px-2.5 py-0.5 text-xs' : 'px-3 py-1 text-base'}`} style={{ background: C.sun, color: C.ink }} data-testid="promise-badge">
      {small ? <span aria-hidden="true">🔥</span> : <AnimIcon name="flame" size={26} />}Giữ lời hứa {streak} ngày
    </span>
  )
}
