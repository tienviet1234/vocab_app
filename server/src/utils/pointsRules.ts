/**
 * "⭐ Sao" — points for learning, the daily goal and the class leaderboard. Pure, unit
 * tested (pointsRules.test.ts); shared with the client: no package imports.
 *
 * Points are WORKED OUT from the answers the server already keeps (ReviewLog,
 * PosSortLog, SpeedRound) — never stored or sent by the device, so they cannot be
 * made up, and changing a rule here re-counts everything consistently.
 *
 * - A word answered right the first time that day (any study question, listening
 *   included): 10 ⭐; the same word right again that day: 2 ⭐ (practice still pays,
 *   but repeating one easy word all evening does not top the class).
 * - "Xếp loại từ": first right sort of a word that day 5 ⭐, again 1 ⭐.
 * - "Ôn nhanh 60 giây": 1 ⭐ per right answer, at most 100 ⭐ a day from rounds.
 * - Homework done / handed in on time (homeworkRules.ts): 20 ⭐ each; late: nothing extra.
 * - Wrong answers: 0 (never minus).
 * Totals never go back to 0 (owner's choice); the week's points are shown beside them.
 */
import { MASCOT_BY_ID, RARITIES, type Rarity } from './mascots.js'

export const POINTS = {
  studyFirst: 10,
  studyAgain: 2,
  sortFirst: 5,
  sortAgain: 1,
  speedRight: 1,
  speedDailyCap: 100,
  homeworkOnTime: 20,
} as const

export const DAILY_GOALS = [
  { points: 50, emoji: '🐣', label: 'Nhẹ nhàng' },
  { points: 100, emoji: '🐰', label: 'Vừa sức' },
  { points: 200, emoji: '🐯', label: 'Chăm chỉ' },
] as const
export type DailyGoal = (typeof DAILY_GOALS)[number]['points']
export const DEFAULT_DAILY_GOAL: DailyGoal = 50
export const isDailyGoal = (n: unknown): n is DailyGoal => DAILY_GOALS.some((g) => g.points === n)

/** Right answers of one word on one day (study or sort): `right` ≥ 1. */
export interface WordDayCount { studentId: string; day: string; right: number }
/** Right answers of the speed rounds of one day. */
export interface SpeedDayCount { studentId: string; day: string; right: number }

const firstThenAgain = (right: number, first: number, again: number) => (right > 0 ? first + (right - 1) * again : 0)

/** Homework done on time, counted on `day`. */
export interface HomeworkDayCount { studentId: string; day: string; count: number }

/** Points per student per day. */
export function pointsByDay(input: { study: WordDayCount[]; sort: WordDayCount[]; speed: SpeedDayCount[]; homework?: HomeworkDayCount[] }): Map<string, Map<string, number>> {
  const out = new Map<string, Map<string, number>>()
  const add = (student: string, day: string, pts: number) => {
    if (!pts) return
    const days = out.get(student) ?? new Map<string, number>()
    days.set(day, (days.get(day) ?? 0) + pts)
    out.set(student, days)
  }
  for (const c of input.study) add(c.studentId, c.day, firstThenAgain(c.right, POINTS.studyFirst, POINTS.studyAgain))
  for (const c of input.sort) add(c.studentId, c.day, firstThenAgain(c.right, POINTS.sortFirst, POINTS.sortAgain))
  for (const c of input.homework ?? []) add(c.studentId, c.day, c.count * POINTS.homeworkOnTime)
  // Several speed-count rows of one student-day are summed BEFORE the cap.
  const speed = new Map<string, number>()
  for (const c of input.speed) speed.set(`${c.studentId}|${c.day}`, (speed.get(`${c.studentId}|${c.day}`) ?? 0) + c.right)
  for (const [key, right] of speed) {
    const [student, day] = key.split('|')
    add(student, day, Math.min(right * POINTS.speedRight, POINTS.speedDailyCap))
  }
  return out
}

/** Monday of the week of `day` (weeks start on Monday in Vietnam). */
export function weekStart(day: string): string {
  const [y, m, d] = day.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d))
  const back = (dt.getUTCDay() + 6) % 7
  dt.setUTCDate(dt.getUTCDate() - back)
  return dt.toISOString().slice(0, 10)
}

/** The 7 days Monday → Sunday of the week of `day`. */
export function weekDays(day: string): string[] {
  const start = weekStart(day)
  const [y, m, d] = start.split('-').map(Number)
  return Array.from({ length: 7 }, (_, i) => new Date(Date.UTC(y, m - 1, d + i)).toISOString().slice(0, 10))
}

export interface LeaderRow {
  id: string
  name: string
  total: number
  week: number
  today: number
  /** 1 = first. Same total (and week) = same rank. */
  rank: number
  /** The rarest mascot the student has opened — their picture on the board. */
  mascotId: string | null
  /** Avatar frame worn (a complete mascot set), or null. */
  frame: string | null
  /** Most points this week in the class (only when someone has any). */
  topOfWeek: boolean
}

/**
 * The class board: EVERY student of the class, by total points (then this week's,
 * then name). Ties share a rank. Students without points are listed too, at 0.
 */
export function buildLeaderboard(input: {
  today: string
  students: { id: string; name: string; mascotId?: string | null; frame?: string | null }[]
  days: Map<string, Map<string, number>>
}): LeaderRow[] {
  const monday = weekStart(input.today)
  const rows = input.students.map((s) => {
    let total = 0, week = 0, today = 0
    for (const [day, pts] of input.days.get(s.id) ?? []) {
      total += pts
      if (day >= monday && day <= input.today) week += pts
      if (day === input.today) today += pts
    }
    return { id: s.id, name: s.name, total, week, today, rank: 0, mascotId: s.mascotId ?? null, frame: s.frame ?? null, topOfWeek: false }
  })
  rows.sort((a, b) => b.total - a.total || b.week - a.week || a.name.localeCompare(b.name, 'vi'))
  rows.forEach((r, i) => {
    const prev = rows[i - 1]
    r.rank = prev && prev.total === r.total && prev.week === r.week ? prev.rank : i + 1
  })
  const bestWeek = Math.max(0, ...rows.map((r) => r.week))
  if (bestWeek > 0) for (const r of rows) r.topOfWeek = r.week === bestWeek
  return rows
}

/** Rarest opened mascot, the most recently opened among equals. */
export function avatarMascot(opened: { mascotId?: string | null; openedAt?: Date | string | null }[]): string | null {
  let best: { id: string; rank: number; at: string } | null = null
  for (const b of opened) {
    const m = b.mascotId ? MASCOT_BY_ID.get(b.mascotId) : undefined
    if (!m) continue
    const rank = RARITIES.indexOf(m.rarity as Rarity)
    const at = b.openedAt ? new Date(b.openedAt).toISOString() : ''
    if (!best || rank > best.rank || (rank === best.rank && at > best.at)) best = { id: m.id, rank, at }
  }
  return best?.id ?? null
}

export interface GoalDay { day: string; points: number; reached: boolean; future: boolean }
/** This week, day by day, against the student's goal. */
export function goalWeek(today: string, goal: number, days: Map<string, number> | undefined): GoalDay[] {
  return weekDays(today).map((day) => {
    const points = days?.get(day) ?? 0
    return { day, points, reached: points >= goal, future: day > today }
  })
}
