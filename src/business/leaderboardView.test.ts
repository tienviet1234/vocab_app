import { describe, expect, it } from 'vitest'
import type { LeaderRow } from '../../server/src/utils/pointsRules'
import { countUpValue, formatStars, goalProgress, podiumOf, shortName, tvGrid, weekdayLabel, weekRangeLabel } from './leaderboardView'

const row = (id: string, total: number, rank: number): LeaderRow => ({ id, name: id, total, week: 0, today: 0, rank, mascotId: null, frame: null, topOfWeek: false })

describe('podium', () => {
  it('top 3 shown 2nd · 1st · 3rd; everyone else in the grid', () => {
    const { podium, rest } = podiumOf([row('a', 90, 1), row('b', 70, 2), row('c', 50, 3), row('d', 10, 4), row('e', 0, 5)])
    expect(podium.map((s) => [s.row.id, s.place])).toEqual([['b', 2], ['a', 1], ['c', 3]])
    expect(rest.map((r) => r.id)).toEqual(['d', 'e'])
  })
  it('ties share the step; nobody with 0 ⭐ stands on it', () => {
    expect(podiumOf([row('a', 90, 1), row('b', 90, 1), row('c', 0, 3)]).podium.map((s) => [s.row.id, s.place])).toEqual([['b', 1], ['a', 1]])
    const none = podiumOf([row('a', 0, 1), row('b', 0, 1)])
    expect(none.podium).toEqual([])
    expect(none.rest).toHaveLength(2)
    expect(podiumOf([row('a', 5, 1), row('b', 0, 2)]).podium.map((s) => s.row.id)).toEqual(['a'])
    // Shared rank 1 for four children: the 3rd shown is still gold, not "4th".
    expect(podiumOf([row('a', 9, 1), row('b', 9, 1), row('c', 9, 1), row('d', 9, 1)]).podium.every((s) => s.place === 1)).toBe(true)
  })
})

describe('TV grid', () => {
  it('every tile fits without scrolling, as big as possible', () => {
    for (const n of [1, 5, 12, 27, 30, 45]) {
      const g = tvGrid(n, 1200, 800)
      expect(g.cols * g.rows).toBeGreaterThanOrEqual(n)
      expect(g.cols * g.tileW + 12 * (g.cols - 1)).toBeLessThanOrEqual(1200.001)
      expect(g.rows * g.tileH + 12 * (g.rows - 1)).toBeLessThanOrEqual(800.001)
    }
    expect(tvGrid(30, 1200, 800).cols).toBe(6)
    expect(tvGrid(0, 1200, 800).rows).toBe(0)
  })
})

describe('labels', () => {
  it('week range, across months and years; thousands with a dot; weekdays', () => {
    expect(weekRangeLabel('2026-12-07')).toBe('07/12 – 13/12')
    expect(weekRangeLabel('2026-12-28')).toBe('28/12 – 03/01')
    expect(formatStars(1250)).toBe('1.250')
    expect(weekdayLabel(0)).toBe('T2')
    expect(weekdayLabel(6)).toBe('CN')
  })
  it('short name = the given name (last two words); short names whole', () => {
    expect(shortName('Nguyễn Minh Khang')).toBe('Minh Khang')
    expect(shortName('  Lê   Thị Bảo Châu ')).toBe('Bảo Châu')
    expect(shortName('Bình An')).toBe('Bình An')
    expect(shortName('Ken')).toBe('Ken')
  })
})

describe('goal and count-up', () => {
  it('ring share capped at 1; ⭐ left; days reached so far', () => {
    const week = [
      { day: 'a', points: 60, reached: true, future: false },
      { day: 'b', points: 10, reached: false, future: false },
      { day: 'c', points: 0, reached: false, future: true },
    ]
    expect(goalProgress(20, 50, week)).toEqual({ share: 0.4, reached: false, left: 30, daysReached: 1 })
    expect(goalProgress(80, 50, week)).toMatchObject({ share: 1, reached: true, left: 0 })
  })
  it('count-up starts at 0 and lands exactly on the value', () => {
    expect(countUpValue(320, 0)).toBe(0)
    expect(countUpValue(320, 0.5)).toBeGreaterThan(160) // ease-out: quick start
    expect(countUpValue(320, 1)).toBe(320)
  })
})
