/**
 * How the class leaderboard ("Bảng thi đua") and the daily goal are laid out — pure,
 * unit tested (leaderboardView.test.ts). The numbers themselves come from the server
 * (server/src/utils/pointsRules.ts); nothing here changes a point.
 */
import type { GoalDay, LeaderRow } from '../../server/src/utils/pointsRules'

export interface PodiumSpot { row: LeaderRow; place: 1 | 2 | 3 }

/**
 * The podium: the first three rows that have points, shown 2nd · 1st · 3rd (1st in the
 * middle, tallest). Ties keep their shared rank: two children on 120 ⭐ both stand on
 * the gold step. Nobody with 0 ⭐ goes on the podium (a podium of zeros means nothing).
 */
export function podiumOf(rows: LeaderRow[]): { podium: PodiumSpot[]; rest: LeaderRow[] } {
  const top = rows.slice(0, 3).filter((r) => r.total > 0)
  const spots = top.map((row) => ({ row, place: Math.min(row.rank, 3) as 1 | 2 | 3 }))
  const order = spots.length === 3 ? [spots[1], spots[0], spots[2]] : spots.length === 2 ? [spots[1], spots[0]] : spots
  const onPodium = new Set(top.map((r) => r.id))
  return { podium: order, rest: rows.filter((r) => !onPodium.has(r.id)) }
}

/**
 * Columns × rows for the TV grid so EVERY tile fits the area without scrolling, tiles
 * as big as possible. `ratio` = tile width / height.
 */
export function tvGrid(count: number, width: number, height: number, ratio = 1.5, gap = 12): { cols: number; rows: number; tileW: number; tileH: number } {
  if (count <= 0 || width <= 0 || height <= 0) return { cols: 1, rows: 0, tileW: 0, tileH: 0 }
  let best = { cols: 1, rows: count, tileW: 0, tileH: 0 }
  for (let cols = 1; cols <= count; cols++) {
    const rows = Math.ceil(count / cols)
    const cellW = (width - gap * (cols - 1)) / cols
    const cellH = (height - gap * (rows - 1)) / rows
    if (cellW <= 0 || cellH <= 0) continue
    // The tile keeps its shape: limited by whichever side runs out first.
    const tileW = Math.min(cellW, cellH * ratio)
    if (tileW > best.tileW) best = { cols, rows, tileW, tileH: tileW / ratio }
  }
  return best
}

/** "07/12 – 13/12" for the week starting on `weekStart` (YYYY-MM-DD, a Monday). */
export function weekRangeLabel(weekStart: string): string {
  const [y, m, d] = weekStart.split('-').map(Number)
  const end = new Date(Date.UTC(y, m - 1, d + 6))
  const dm = (dd: number, mm: number) => `${String(dd).padStart(2, '0')}/${String(mm).padStart(2, '0')}`
  return `${dm(d, m)} – ${dm(end.getUTCDate(), end.getUTCMonth() + 1)}`
}

/**
 * The name the class calls a child by, for small spaces (TV tiles, the podium):
 * Vietnamese full names end with the given name, so the last two words ("Nguyễn
 * Minh Khang" → "Minh Khang"). Short names stay whole. The full name stays in the label.
 */
export function shortName(name: string): string {
  const words = name.trim().split(/\s+/)
  return words.length >= 3 ? words.slice(-2).join(' ') : words.join(' ')
}

/** "1.250" — Vietnamese thousands separator, so big totals read at a glance on the TV. */
export const formatStars = (n: number) => Math.round(n).toLocaleString('vi-VN')

export interface GoalProgress {
  /** 0..1, for the ring. */
  share: number
  reached: boolean
  /** ⭐ still needed today (0 once reached). */
  left: number
  /** Days of this week (so far, today included) the goal was reached. */
  daysReached: number
}
export function goalProgress(todayPoints: number, goal: number, week: GoalDay[]): GoalProgress {
  const share = goal > 0 ? Math.min(1, Math.max(0, todayPoints / goal)) : 0
  return {
    share,
    reached: todayPoints >= goal,
    left: Math.max(0, goal - todayPoints),
    daysReached: week.filter((d) => !d.future && d.reached).length,
  }
}

const WEEKDAY = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN']
/** Short Vietnamese weekday of the i-th day of a Monday-first week. */
export const weekdayLabel = (i: number) => WEEKDAY[i] ?? ''

/** A count-up from 0 to the real value: ease-out, finished at t = 1. */
export function countUpValue(target: number, t: number): number {
  if (t >= 1) return target
  if (t <= 0) return 0
  return Math.round(target * (1 - Math.pow(1 - t, 3)))
}
