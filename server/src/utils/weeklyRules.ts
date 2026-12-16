/**
 * Weekly check (đợt 13 bước 4, plan approved 13/12): every Monday the app takes each student's
 * numbers of the week that just ended (Monday → Sunday, center time) and compares them with the
 * week before. A student is "đang tụt" when ANY of:
 *   - studied SLIP_STUDY_DAYS_DROP days fewer than the week before;
 *   - accuracy SLIP_ACCURACY_DROP (15 points %) lower than the week before;
 *   - SLIP_IDLE_DAYS days in a row without studying;
 *   - SLIP_OWED homework or more still owed at the end of the week.
 * Teacher only — the student never sees it. Pure, tested (weeklyRules.test.ts); the snapshots
 * are stored (WeeklyCheck) as evidence, nothing edits or deletes them.
 */
import { addDays } from './srsRules.js'
import { weekStart } from './pointsRules.js'
import { FOLLOW_UP_DAYS } from './homeworkRules.js'

export const SLIP_STUDY_DAYS_DROP = 2
export const SLIP_ACCURACY_DROP = 0.15
export const SLIP_IDLE_DAYS = 3
export const SLIP_OWED = 2
/** Accuracy is compared only when both weeks have at least this many answers (a few answers say nothing). */
export const SLIP_MIN_ANSWERS = 20
/** The center's offset from UTC (Vietnam has no summer time). */
const CENTER_UTC_OFFSET_HOURS = 7

/** Activity of one student on one day (center time): word answers + POS sorting + speed rounds. */
export interface DayActivity { day: string; answers: number; correct: number; ms: number }

export interface WeekStats {
  /** Monday of the week. */
  week: string
  /** Days counted (the student may have arrived during the week). */
  daysCounted: number
  studyDays: number
  minutes: number
  answers: number
  correct: number
  accuracy: number | null
  /** Longest run of counted days without studying. */
  longestIdle: number
  /** Words mastered when the snapshot was taken (null = not known for that week). */
  mastered: number | null
  /** Homework still owed when the week ended. */
  owed: number
}

export type SlipCode = 'studyDays' | 'accuracy' | 'idle' | 'owed'
export interface SlipReason { code: SlipCode; text: string }

/** The 7 days of the week starting `monday`. */
export const daysOfWeek = (monday: string) => Array.from({ length: 7 }, (_, i) => addDays(monday, i))

/** The last week that is over on `today` (its Monday). */
export const lastFullWeek = (today: string) => addDays(weekStart(today), -7)

/** Midnight (center time) at the start of `day`, in ms. */
export function zoneMidnightMs(day: string): number {
  const [y, m, d] = day.split('-').map(Number)
  return Date.UTC(y, m - 1, d) - CENTER_UTC_OFFSET_HOURS * 3_600_000
}

/** End of the week starting `monday` (= Monday after, 00:00 center time), in ms. */
export const weekEndMs = (monday: string) => zoneMidnightMs(addDays(monday, 7))

/** "08/12–14/12" */
export function weekLabel(monday: string): string {
  const dm = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`
  return `${dm(monday)}–${dm(addDays(monday, 6))}`
}

/**
 * Homework still owed when the week ended: due in the FOLLOW_UP_DAYS days before the end of the
 * week (the same window as "🔔 Cần nhắc bài tập"), and not done / handed in by then.
 * `at` = when it was done or first handed in (null = not yet).
 */
export function owedAtWeekEnd(units: readonly { dueAt: Date | string | number; at: number | null }[], monday: string): number {
  const end = weekEndMs(monday)
  const from = end - FOLLOW_UP_DAYS * 86_400_000
  return units.filter((u) => {
    const due = new Date(u.dueAt).getTime()
    return due >= from && due < end && (u.at === null || u.at >= end)
  }).length
}

/**
 * One student's week. `since` = first day the student counts (arrived in the class / account
 * made); days before it are not "days without studying". Returns null when the student arrived
 * after the week ended.
 */
export function weekStats(monday: string, activity: readonly DayActivity[], extra: { since?: string | null; mastered: number | null; owed: number }): WeekStats | null {
  const days = daysOfWeek(monday).filter((d) => !extra.since || d >= extra.since)
  if (!days.length) return null
  const byDay = new Map<string, DayActivity>()
  for (const a of activity) {
    const cur = byDay.get(a.day)
    byDay.set(a.day, cur ? { day: a.day, answers: cur.answers + a.answers, correct: cur.correct + a.correct, ms: cur.ms + a.ms } : { ...a })
  }
  let studyDays = 0, answers = 0, correct = 0, ms = 0, run = 0, longestIdle = 0
  for (const d of days) {
    const a = byDay.get(d)
    if (a && a.answers > 0) {
      studyDays += 1
      answers += a.answers
      correct += a.correct
      ms += Math.max(0, a.ms)
      run = 0
    } else {
      run += 1
      longestIdle = Math.max(longestIdle, run)
    }
  }
  return {
    week: monday, daysCounted: days.length, studyDays,
    minutes: Math.round((ms / 60_000) * 10) / 10,
    answers, correct, accuracy: answers ? correct / answers : null,
    longestIdle, mastered: extra.mastered, owed: extra.owed,
  }
}

/** "35/70 câu (50%)" — the count first, then the rate it gives; "—" when nothing was answered. */
export const rightText = (s: Pick<WeekStats, 'answers' | 'correct'>) =>
  s.answers ? `${s.correct}/${s.answers} câu (${Math.round((s.correct / s.answers) * 100)}%)` : '—'

/**
 * Why the student is "đang tụt" this week (empty = fine). `prev` counts only when the student was
 * there the WHOLE previous week — a part week would always look like a drop.
 */
export function slipReasons(cur: WeekStats, prev: WeekStats | null): SlipReason[] {
  const out: SlipReason[] = []
  const fullPrev = prev && prev.daysCounted === 7 ? prev : null
  if (fullPrev && fullPrev.studyDays - cur.studyDays >= SLIP_STUDY_DAYS_DROP) {
    out.push({ code: 'studyDays', text: `Học ${cur.studyDays} ngày, tuần trước ${fullPrev.studyDays} ngày (giảm ${fullPrev.studyDays - cur.studyDays} ngày)` })
  }
  if (fullPrev && fullPrev.accuracy !== null && cur.accuracy !== null && fullPrev.answers >= SLIP_MIN_ANSWERS && cur.answers >= SLIP_MIN_ANSWERS) {
    const drop = fullPrev.accuracy - cur.accuracy
    if (drop >= SLIP_ACCURACY_DROP - 1e-9) {
      out.push({ code: 'accuracy', text: `Đúng ${rightText(cur)}, tuần trước ${rightText(fullPrev)}` })
    }
  }
  if (cur.longestIdle >= SLIP_IDLE_DAYS) {
    out.push({ code: 'idle', text: cur.studyDays === 0 ? `Cả ${cur.daysCounted === 7 ? 'tuần' : `${cur.daysCounted} ngày`} không học` : `${cur.longestIdle} ngày liền không học` })
  }
  if (cur.owed >= SLIP_OWED) out.push({ code: 'owed', text: `Còn nợ ${cur.owed} bài tập khi hết tuần` })
  return out
}
