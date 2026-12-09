/**
 * Blind-box rewards — pure rules, unit tested (rewardRules.test.ts).
 *
 * Boxes are EARNED BY LEARNING ONLY. Nothing here is ever sold, and there is no
 * way to buy a box or a better chance. The odds are shown to students.
 *
 * - Common box: finish a lesson day — every word of that day the student studies
 *   (the teacher's list + their own notebook) answered correctly at least once.
 *   Only days that have a teacher list count, so a student cannot make boxes by
 *   creating one-word days in their notebook.
 * - Rare box: every STREAK_EVERY consecutive study days (3, 6, 9…).
 * - Homework (phase 11, owner 09/12): a common box when every assignment of a lesson
 *   day is done on time; a rare box on every 3rd such homework day in a row
 *   (homeworkDayEarnedAt / homeworkStreakDays in homeworkRules.ts).
 */
import { addDays } from './srsRules.js'
import { MASCOTS, RARITIES, type Mascot, type Rarity } from './mascots.js'

export type BoxTier = 'common' | 'rare'
export const STREAK_EVERY = 3

/** Drop rates per box tier (sum to 1). Shown to students as-is. */
export const ODDS: Record<BoxTier, Record<Rarity, number>> = {
  common: { common: 0.75, rare: 0.22, epic: 0.03, legendary: 0 },
  rare: { common: 0, rare: 0.65, epic: 0.28, legendary: 0.07 },
}

/** Unique key of a box: the same achievement can never pay twice. */
export const dayBoxKey = (classId: string, date: string) => `day:${classId}:${date}`
export const streakBoxKey = (day: string) => `streak:${day}`
export const homeworkBoxKey = (classId: string, date: string) => `hw:${classId}:${date}`
export const homeworkStreakBoxKey = (classId: string, date: string) => `hwstreak:${classId}:${date}`

/**
 * Is this lesson day finished? `classWordIds` = the teacher's list of the day,
 * `notebookWordIds` = the student's own words of the day, `correctWordIds` =
 * words this student has EVER answered correctly.
 */
export function dayCompleted(classWordIds: string[], notebookWordIds: string[], correctWordIds: Set<string>): boolean {
  if (classWordIds.length === 0) return false
  return [...classWordIds, ...notebookWordIds].every((id) => correctWordIds.has(id))
}

/**
 * Consecutive study days ending today — or ending yesterday when the student has
 * not studied yet today (the streak is still alive until the day is over).
 */
export function currentStreak(studyDays: Iterable<string>, today: string): number {
  const days = new Set(studyDays)
  let cursor = days.has(today) ? today : addDays(today, -1)
  let n = 0
  while (days.has(cursor)) {
    n += 1
    cursor = addDays(cursor, -1)
  }
  return n
}

/** A rare box is due when TODAY completes a multiple of STREAK_EVERY. */
export function streakMilestoneToday(studyDays: Iterable<string>, today: string): number | null {
  const days = new Set(studyDays)
  if (!days.has(today)) return null
  const n = currentStreak(days, today)
  return n > 0 && n % STREAK_EVERY === 0 ? n : null
}

/** Days still needed for the next rare box (for "học thêm N ngày nữa"). */
export function daysToNextStreakBox(streak: number): number {
  return STREAK_EVERY - (streak % STREAK_EVERY)
}

/**
 * Pick the mascot inside an opened box. `rnd` returns [0, 1) (crypto-based on the
 * server). Within the drawn rarity, mascots the student does not own yet come
 * first — fewer disappointing repeats for young children.
 */
export function pickMascot(tier: BoxTier, owned: Set<string>, rnd: () => number): Mascot {
  const odds = ODDS[tier]
  let roll = rnd()
  let rarity: Rarity = RARITIES.find((r) => odds[r] > 0)!
  for (const r of RARITIES) {
    if (odds[r] <= 0) continue
    if (roll < odds[r]) { rarity = r; break }
    roll -= odds[r]
    rarity = r
  }
  const inRarity = MASCOTS.filter((m) => m.rarity === rarity)
  const fresh = inRarity.filter((m) => !owned.has(m.id))
  const choices = fresh.length ? fresh : inRarity
  return choices[Math.min(choices.length - 1, Math.floor(rnd() * choices.length))]
}
