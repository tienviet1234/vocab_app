import { describe, expect, it } from 'vitest'
import {
  currentStreak, dayBoxKey, dayCompleted, daysToNextStreakBox, ODDS, pickMascot, streakBoxKey, streakMilestoneToday,
} from './rewardRules.js'
import { MASCOTS, RARITIES } from './mascots.js'

describe('mascots', () => {
  it('ids are unique and every rarity has at least one mascot', () => {
    expect(new Set(MASCOTS.map((m) => m.id)).size).toBe(MASCOTS.length)
    for (const r of RARITIES) expect(MASCOTS.some((m) => m.rarity === r)).toBe(true)
  })
  it('odds of each box add up to 1', () => {
    for (const tier of ['common', 'rare'] as const) {
      expect(Object.values(ODDS[tier]).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10)
    }
  })
})

describe('dayCompleted', () => {
  const correct = new Set(['a', 'b', 'n1'])
  it('needs every class word and notebook word answered correctly', () => {
    expect(dayCompleted(['a', 'b'], ['n1'], correct)).toBe(true)
    expect(dayCompleted(['a', 'b', 'c'], [], correct)).toBe(false)
    expect(dayCompleted(['a'], ['n2'], correct)).toBe(false)
  })
  it('a day with only notebook words never pays (no farming one-word days)', () => {
    expect(dayCompleted([], ['n1'], correct)).toBe(false)
  })
})

describe('streaks', () => {
  const days = ['2026-11-28', '2026-11-29', '2026-11-30']
  it('counts consecutive days ending today, or yesterday if not studied yet today', () => {
    expect(currentStreak(days, '2026-11-30')).toBe(3)
    expect(currentStreak(days, '2026-12-01')).toBe(3)
    expect(currentStreak(days, '2026-12-02')).toBe(0)
    expect(currentStreak(['2026-11-30', '2026-12-01'], '2026-12-01')).toBe(2)
  })
  it('a gap breaks the streak', () => {
    expect(currentStreak(['2026-11-26', '2026-11-28', '2026-11-29'], '2026-11-29')).toBe(2)
  })
  it('milestone only on the day a multiple of 3 is reached', () => {
    expect(streakMilestoneToday(days, '2026-11-30')).toBe(3)
    expect(streakMilestoneToday(days.slice(0, 2), '2026-11-29')).toBeNull()
    expect(streakMilestoneToday(days, '2026-12-01')).toBeNull() // not studied today yet
    const six = ['2026-11-25', '2026-11-26', '2026-11-27', ...days]
    expect(streakMilestoneToday(six, '2026-11-30')).toBe(6)
  })
  it('streak across month and year ends', () => {
    expect(currentStreak(['2026-12-30', '2026-12-31', '2027-01-01'], '2027-01-01')).toBe(3)
  })
  it('days to next rare box', () => {
    expect(daysToNextStreakBox(0)).toBe(3)
    expect(daysToNextStreakBox(2)).toBe(1)
    expect(daysToNextStreakBox(3)).toBe(3)
  })
  it('box keys are stable per achievement', () => {
    expect(dayBoxKey('c1', '2026-11-30')).toBe('day:c1:2026-11-30')
    expect(streakBoxKey('2026-11-30')).toBe('streak:2026-11-30')
  })
})

describe('pickMascot', () => {
  const seq = (...xs: number[]) => { let i = 0; return () => xs[i++ % xs.length] }
  it('follows the odds bands of the box', () => {
    expect(pickMascot('common', new Set(), seq(0.1, 0)).rarity).toBe('common')
    expect(pickMascot('common', new Set(), seq(0.80, 0)).rarity).toBe('rare')
    expect(pickMascot('common', new Set(), seq(0.98, 0)).rarity).toBe('epic')
    expect(pickMascot('rare', new Set(), seq(0.1, 0)).rarity).toBe('rare')
    expect(pickMascot('rare', new Set(), seq(0.95, 0)).rarity).toBe('legendary')
  })
  it('a common box can never give a legendary; a rare box never a common', () => {
    for (let i = 0; i < 1000; i++) {
      const r = i / 1000
      expect(pickMascot('common', new Set(), seq(r, r)).rarity).not.toBe('legendary')
      expect(pickMascot('rare', new Set(), seq(r, r)).rarity).not.toBe('common')
    }
  })
  it('prefers mascots not owned yet within the rarity, repeats only when all owned', () => {
    const commons = MASCOTS.filter((m) => m.rarity === 'common').map((m) => m.id)
    const ownedAllButOne = new Set(commons.slice(1))
    for (let i = 0; i < 20; i++) {
      expect(pickMascot('common', ownedAllButOne, seq(0.1, i / 20)).id).toBe(commons[0])
    }
    expect(commons).toContain(pickMascot('common', new Set(commons), seq(0.1, 0.99)).id)
  })
  it('roughly matches the advertised odds over many draws', () => {
    let x = 1
    const rnd = () => { x = (x * 16807) % 2147483647; return x / 2147483647 }
    const counts = { common: 0, rare: 0, epic: 0, legendary: 0 }
    for (let i = 0; i < 20000; i++) counts[pickMascot('common', new Set(), rnd).rarity] += 1
    expect(counts.common / 20000).toBeCloseTo(0.75, 1)
    expect(counts.rare / 20000).toBeCloseTo(0.22, 1)
    expect(counts.legendary).toBe(0)
  })
})
