import { describe, expect, it } from 'vitest'
import { INACTIVE_DAYS, lastStudiedLabel, nudgeOrder, nudgeReason, percent } from './monitoringView'

describe('monitoring labels', () => {
  it('last studied', () => {
    expect(lastStudiedLabel(null)).toBe('Chưa học lần nào')
    expect(lastStudiedLabel(0)).toBe('Hôm nay')
    expect(lastStudiedLabel(1)).toBe('Hôm qua')
    expect(lastStudiedLabel(INACTIVE_DAYS)).toBe('3 ngày trước')
  })
  it('nudge reason and percent', () => {
    expect(nudgeReason(null)).toBe('Chưa học lần nào')
    expect(nudgeReason(4)).toBe('4 ngày chưa ôn')
    expect(percent(null)).toBe('—')
    expect(percent(0.836)).toBe('84%')
    expect(percent(0)).toBe('0%')
  })
  it('nudge list: never studied first, then longest gap, then name', () => {
    const rows = [
      { name: 'Bình', daysSinceStudy: 3, needsNudge: true },
      { name: 'An', daysSinceStudy: 0, needsNudge: false },
      { name: 'Chi', daysSinceStudy: null, needsNudge: true },
      { name: 'Dũng', daysSinceStudy: 7, needsNudge: true },
      { name: 'Ánh', daysSinceStudy: 3, needsNudge: true },
    ]
    expect(nudgeOrder(rows).map((r) => r.name)).toEqual(['Chi', 'Dũng', 'Ánh', 'Bình'])
  })
})
