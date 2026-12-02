import { describe, expect, it } from 'vitest'
import { dayChips, initialDay, localISODate, longDayLabel, relativeDayLabel, shortDayLabel } from './lessonDays'

describe('local dates', () => {
  it('uses the local calendar day, not UTC (early morning in Vietnam)', () => {
    // 01:30 local on 28/11 — toISOString() in UTC+7 would say 27/11.
    expect(localISODate(new Date(2026, 10, 28, 1, 30))).toBe('2026-11-28')
  })
})

describe('labels', () => {
  it('formats chips and headings in Vietnamese', () => {
    expect(shortDayLabel('2026-11-26')).toBe('T5 · 26/11')
    expect(longDayLabel('2026-11-29')).toBe('Chủ nhật, 29/11/2026')
  })
  it('relative labels across month/year ends', () => {
    expect(relativeDayLabel('2026-12-31', '2027-01-01')).toBe('Hôm qua')
    expect(relativeDayLabel('2027-01-01', '2027-01-01')).toBe('Hôm nay')
    expect(relativeDayLabel('2026-03-01', '2026-02-28')).toBe('Ngày mai')
    expect(relativeDayLabel('2026-11-20', '2026-11-28')).toBeNull()
  })
})

describe('dayChips / initialDay', () => {
  const d = (date: string, classCount = 1) => ({ date, classCount, notebookCount: 0, studentCount: 0 })
  it('adds today and the selected day when empty, newest first, no duplicates', () => {
    const chips = dayChips([d('2026-11-20'), d('2026-11-26')], '2026-11-10', '2026-11-28')
    expect(chips.map((c) => c.date)).toEqual(['2026-11-28', '2026-11-26', '2026-11-20', '2026-11-10'])
    expect(chips[0].classCount).toBe(0)
    expect(dayChips([d('2026-11-28')], '2026-11-28', '2026-11-28')).toHaveLength(1)
  })
  it('opens today if it has words, else the newest day', () => {
    expect(initialDay([d('2026-11-28'), d('2026-11-26')], '2026-11-28')).toBe('2026-11-28')
    expect(initialDay([d('2026-11-26'), d('2026-11-20')], '2026-11-28')).toBe('2026-11-26')
    expect(initialDay([], '2026-11-28')).toBe('2026-11-28')
  })
})
