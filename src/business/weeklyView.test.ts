import { describe, expect, it } from 'vitest'
import { slippingBadge, weekCells, weekOptionLabel, weeklySheetRows, type RecordWeek } from './weeklyView'
import type { WeekStats } from '../../server/src/utils/weeklyRules'

const stats = (x: Partial<WeekStats> = {}): WeekStats => ({
  week: '2026-12-07', daysCounted: 7, studyDays: 2, minutes: 14.6, answers: 40, correct: 30, accuracy: 0.75, longestIdle: 3, mastered: 12, owed: 0, ...x,
})

describe('weeklyView', () => {
  it('badge only when someone is slipping', () => {
    expect(slippingBadge(0)).toBeNull()
    expect(slippingBadge(2)).toBe('📉 2 em đang tụt')
  })
  it('week picker says how many slipped', () => {
    expect(weekOptionLabel({ label: '07/12–13/12', slipping: 2 })).toBe('07/12–13/12 · 2 em tụt')
    expect(weekOptionLabel({ label: '07/12–13/12', slipping: 0 })).toBe('07/12–13/12 · không em nào tụt')
  })
  it('each number beside last week; none when the student was not there', () => {
    expect(weekCells({ stats: stats(), prev: stats({ studyDays: 5, minutes: 30, correct: 36, accuracy: 0.9, mastered: 10 }) })).toEqual({
      studyDays: '2/7 (tuần trước 5)', minutes: '15 phút (tuần trước 30 phút)', accuracy: '30/40 câu (75%) · tuần trước 36/40 câu (90%)', mastered: '12 (tuần trước 10)', owed: '0',
    })
    expect(weekCells({ stats: stats({ daysCounted: 4, owed: 2, answers: 0, correct: 0, accuracy: null }), prev: null })).toEqual({
      studyDays: '2/4', minutes: '15 phút', accuracy: '—', mastered: '12', owed: '2 bài',
    })
    expect(weekCells({ stats: stats(), prev: stats({ mastered: null }) }).mastered).toBe('12')
  })
  it('the record sheet: one row per week, reasons in words', () => {
    const w: RecordWeek = { week: '2026-12-07', label: '07/12–13/12', stats: stats(), prev: stats({ studyDays: 5 }), takenAt: '', reasons: [
      { code: 'studyDays', text: 'Học 2 ngày, tuần trước 5 ngày (giảm 3 ngày)' }, { code: 'idle', text: '3 ngày liền không học' }] }
    const rows = weeklySheetRows([w])
    expect(rows[1]).toEqual(['07/12–13/12', '2/7', 5, 14.6, 30, 40, '75%', '30/40 câu (75%)', 12, 0, 'Có', 'Học 2 ngày, tuần trước 5 ngày (giảm 3 ngày); 3 ngày liền không học'])
  })
})
