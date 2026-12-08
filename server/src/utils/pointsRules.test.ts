import { describe, expect, it } from 'vitest'
import { avatarMascot, buildLeaderboard, goalWeek, isDailyGoal, POINTS, pointsByDay, weekDays, weekStart } from './pointsRules.js'

describe('points', () => {
  it('a word: 10 the first time right that day, 2 for each repeat; wrong = nothing', () => {
    const p = pointsByDay({
      study: [{ studentId: 'a', day: '2026-12-07', right: 1 }, { studentId: 'a', day: '2026-12-07', right: 3 }, { studentId: 'a', day: '2026-12-08', right: 1 }],
      sort: [{ studentId: 'a', day: '2026-12-07', right: 2 }],
      speed: [],
    })
    expect(p.get('a')?.get('2026-12-07')).toBe(10 + (10 + 2 + 2) + (5 + 1))
    expect(p.get('a')?.get('2026-12-08')).toBe(10)
  })
  it('speed rounds: 1 per right answer, at most 100 a day (all rounds of the day together)', () => {
    const p = pointsByDay({ study: [], sort: [], speed: [
      { studentId: 'a', day: 'd1', right: 70 }, { studentId: 'a', day: 'd1', right: 60 }, { studentId: 'a', day: 'd2', right: 12 },
    ] })
    expect(p.get('a')?.get('d1')).toBe(POINTS.speedDailyCap)
    expect(p.get('a')?.get('d2')).toBe(12)
  })
  it('homework on time: 20 each, on the day counted', () => {
    const p = pointsByDay({ study: [], sort: [], speed: [], homework: [{ studentId: 'a', day: 'd1', count: 2 }] })
    expect(p.get('a')?.get('d1')).toBe(2 * POINTS.homeworkOnTime)
    expect(POINTS.homeworkOnTime).toBe(20)
  })
  it('no right answers → no entry at all', () => {
    expect(pointsByDay({ study: [{ studentId: 'a', day: 'd', right: 0 }], sort: [], speed: [] }).size).toBe(0)
  })
})

describe('weeks start on Monday', () => {
  it('Monday of any day, across months and years', () => {
    expect(weekStart('2026-12-08')).toBe('2026-12-07') // Tuesday → Monday
    expect(weekStart('2026-12-07')).toBe('2026-12-07') // Monday
    expect(weekStart('2026-12-13')).toBe('2026-12-07') // Sunday belongs to the week before
    expect(weekStart('2027-01-01')).toBe('2026-12-28')
    expect(weekDays('2026-12-09')).toEqual(['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13'])
  })
})

describe('leaderboard', () => {
  const days = new Map([
    ['an', new Map([['2026-11-30', 100], ['2026-12-08', 20]])], // 120 total, 20 this week
    ['binh', new Map([['2026-12-07', 50], ['2026-12-08', 70]])], // 120 total, 120 this week
    ['chi', new Map([['2026-12-01', 40]])],
    ['gone', new Map([['2026-12-08', 999]])], // left the class: not on the board
  ])
  const board = buildLeaderboard({
    today: '2026-12-08',
    students: [{ id: 'an', name: 'An' }, { id: 'binh', name: 'Bình', mascotId: 'rong-con' }, { id: 'chi', name: 'Chi' }, { id: 'dung', name: 'Dũng' }],
    days,
  })
  it('every student of the class, by total then this week; points never reset', () => {
    expect(board.map((r) => [r.id, r.total, r.week, r.today, r.rank])).toEqual([
      ['binh', 120, 120, 70, 1], ['an', 120, 20, 20, 2], ['chi', 40, 0, 0, 3], ['dung', 0, 0, 0, 4],
    ])
    expect(board[0].mascotId).toBe('rong-con')
  })
  it('same total and week = same rank; the week’s best is marked', () => {
    const b = buildLeaderboard({ today: '2026-12-08', students: [{ id: 'x', name: 'X' }, { id: 'y', name: 'Y' }, { id: 'z', name: 'Z' }],
      days: new Map([['x', new Map([['2026-12-08', 30]])], ['y', new Map([['2026-12-08', 30]])]]) })
    expect(b.map((r) => r.rank)).toEqual([1, 1, 3])
    expect(b.map((r) => r.topOfWeek)).toEqual([true, true, false])
    expect(buildLeaderboard({ today: '2026-12-08', students: [{ id: 'x', name: 'X' }], days: new Map() })[0].topOfWeek).toBe(false)
  })
})

describe('avatar and goal', () => {
  it('rarest mascot opened, the latest among equals; unknown ids ignored', () => {
    expect(avatarMascot([
      { mascotId: 'mam-xanh', openedAt: '2026-12-01' }, { mascotId: 'cu-chu', openedAt: '2026-12-02' },
      { mascotId: 'rong-con', openedAt: '2026-12-05' }, { mascotId: 'bogus', openedAt: '2026-12-06' },
    ])).toBe('rong-con')
    expect(avatarMascot([])).toBeNull()
  })
  it('goal: 3 choices; the week day by day', () => {
    expect([50, 100, 200].every(isDailyGoal)).toBe(true)
    expect(isDailyGoal(75)).toBe(false)
    const w = goalWeek('2026-12-09', 50, new Map([['2026-12-07', 60], ['2026-12-09', 30]]))
    expect(w.map((d) => [d.points, d.reached, d.future])).toEqual([
      [60, true, false], [0, false, false], [30, false, false], [0, false, true], [0, false, true], [0, false, true], [0, false, true],
    ])
  })
})
