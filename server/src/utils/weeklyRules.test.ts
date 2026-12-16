import { describe, expect, it } from 'vitest'
import {
  SLIP_MIN_ANSWERS, daysOfWeek, lastFullWeek, owedAtWeekEnd, slipReasons, weekEndMs, weekLabel, weekStats, zoneMidnightMs, type DayActivity,
} from './weeklyRules.js'

const W = '2026-12-07' // Monday
const P = '2026-11-30' // the Monday before
const day = (monday: string, i: number) => daysOfWeek(monday)[i]
/** `n` answers on each of the given weekdays (0 = Monday), `right` of them correct, 1 minute each. */
const studied = (monday: string, weekdays: number[], n = 10, right = n): DayActivity[] =>
  weekdays.map((i) => ({ day: day(monday, i), answers: n, correct: right, ms: 60_000 }))
const stats = (monday: string, act: DayActivity[], owed = 0, since?: string) => weekStats(monday, act, { mastered: 5, owed, since })!

describe('weeks', () => {
  it('the last full week is the one before this Monday, whatever day today is', () => {
    expect(lastFullWeek('2026-12-14')).toBe(W) // Monday
    expect(lastFullWeek('2026-12-20')).toBe(W) // Sunday
    expect(lastFullWeek('2027-01-01')).toBe('2026-12-21') // across the new year
  })
  it('the week ends on the next Monday at 00:00 in Vietnam (17:00 UTC on Sunday)', () => {
    expect(new Date(weekEndMs(W)).toISOString()).toBe('2026-12-13T17:00:00.000Z')
    expect(new Date(zoneMidnightMs('2026-12-07')).toISOString()).toBe('2026-12-06T17:00:00.000Z')
    expect(weekLabel(W)).toBe('07/12–13/12')
    expect(weekLabel('2026-12-28')).toBe('28/12–03/01')
  })
})

describe('weekStats', () => {
  it('days, minutes, accuracy and the longest run without studying', () => {
    const s = stats(W, [...studied(W, [0, 1, 5], 10, 8), { day: day(W, 1), answers: 5, correct: 5, ms: 30_000 }])
    expect(s).toMatchObject({ studyDays: 3, answers: 35, correct: 29, minutes: 3.5, longestIdle: 3, daysCounted: 7, mastered: 5 })
    expect(s.accuracy).toBeCloseTo(29 / 35)
  })
  it('activity outside the week is not counted', () => {
    expect(stats(W, studied(P, [0, 1, 2, 3, 4, 5, 6])).studyDays).toBe(0)
  })
  it('a student who arrived mid-week: days before arriving are not "without studying"', () => {
    const s = stats(W, studied(W, [4]), 0, day(W, 4))
    expect(s).toMatchObject({ daysCounted: 3, studyDays: 1, longestIdle: 2 })
    expect(weekStats(W, [], { mastered: 0, owed: 0, since: '2026-12-14' })).toBeNull()
  })
})

describe('slipReasons — the 4 signs approved 13/12', () => {
  const steady = stats(P, studied(P, [0, 1, 2, 3, 4], 30, 27)) // 5 days, 90%
  it('a steady student is fine', () => {
    expect(slipReasons(stats(W, studied(W, [0, 1, 3, 4, 6], 30, 27)), steady)).toEqual([])
  })
  it('2 study days fewer than last week', () => {
    const r = slipReasons(stats(W, studied(W, [0, 2, 4], 30, 27)), steady)
    expect(r).toEqual([{ code: 'studyDays', text: 'Học 3 ngày, tuần trước 5 ngày (giảm 2 ngày)' }])
    expect(slipReasons(stats(W, studied(W, [0, 2, 4, 6], 30, 27)), steady)).toEqual([]) // only 1 fewer
  })
  it('accuracy 15 points % lower (exactly 15 counts, 14 does not)', () => {
    const at = (right: number) => slipReasons(stats(W, studied(W, [0, 1, 2, 3, 4], 20, right)), stats(P, studied(P, [0, 1, 2, 3, 4], 20, 18)))
    expect(at(15)).toEqual([{ code: 'accuracy', text: 'Đúng 75/100 câu (75%), tuần trước 90/100 câu (90%)' }])
    expect(at(16)).toEqual([])
  })
  it('accuracy is not compared on a handful of answers', () => {
    const few = Math.floor((SLIP_MIN_ANSWERS - 1) / 5)
    expect(slipReasons(stats(W, studied(W, [0, 1, 2, 3, 4], few, 0)), steady)).toEqual([])
  })
  it('3 days in a row without studying; a whole week without studying', () => {
    expect(slipReasons(stats(W, studied(W, [0, 4, 5, 6], 30, 27)), null)).toEqual([{ code: 'idle', text: '3 ngày liền không học' }])
    expect(slipReasons(stats(W, []), null)).toEqual([{ code: 'idle', text: 'Cả tuần không học' }])
    expect(slipReasons(stats(W, [], 0, day(W, 3)), null)).toEqual([{ code: 'idle', text: 'Cả 4 ngày không học' }])
  })
  it('2 homework still owed at the end of the week', () => {
    expect(slipReasons(stats(W, studied(W, [0, 1, 2, 3, 4, 5, 6]), 2), null)).toEqual([{ code: 'owed', text: 'Còn nợ 2 bài tập khi hết tuần' }])
    expect(slipReasons(stats(W, studied(W, [0, 1, 2, 3, 4, 5, 6]), 1), null)).toEqual([])
  })
  it('no comparison with a week the student was not there for in full', () => {
    const partPrev = stats(P, studied(P, [4, 5, 6], 30, 30), 0, day(P, 4))
    expect(slipReasons(stats(W, studied(W, [0, 2, 4, 6], 30, 10)), partPrev)).toEqual([])
  })
  it('several signs at once, in a fixed order', () => {
    expect(slipReasons(stats(W, studied(W, [0], 30, 10), 3), steady).map((r) => r.code)).toEqual(['studyDays', 'accuracy', 'idle', 'owed'])
  })
})

describe('owedAtWeekEnd', () => {
  const end = weekEndMs(W)
  it('due inside the 14 days before the end and not done by then', () => {
    expect(owedAtWeekEnd([
      { dueAt: end - 3_600_000, at: null }, // owed
      { dueAt: end - 3_600_000, at: end + 1 }, // done only after the week: owed then
      { dueAt: end - 3_600_000, at: end - 1 }, // done in time (even late): not owed
      { dueAt: end + 3_600_000, at: null }, // still open at the end of the week
      { dueAt: end - 15 * 86_400_000, at: null }, // older than the window
    ], W)).toBe(2)
  })
})
