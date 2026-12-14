import { describe, expect, it } from 'vitest'
import { accuracyText, homeworkSummary, parentMessage, periodLabel, reportUrl, starBars, testsSummary, viewsText } from './reportView'

describe('parents report — how it reads', () => {
  it('period and address', () => {
    expect(periodLabel({ from: '2026-12-06', to: '2026-12-12', days: 7 })).toBe('7 ngày qua · 06/12 – 12/12')
    expect(reportUrl('https://so-tu.app/', 'abc_DEF-123')).toBe('https://so-tu.app/phieu/abc_DEF-123')
  })
  it('the Zalo message: the child, the link, until when (Vietnam time), a word on not sharing it', () => {
    const m = parentMessage('Minh An', 'https://x/phieu/t', '2026-12-19T16:30:00.000Z') // 23:30 on 19/12 in Vietnam
    expect(m).toContain('bé Minh An: https://x/phieu/t')
    expect(m).toContain('đến hết ngày 19/12')
    expect(m).toMatch(/đừng chia sẻ/)
    expect(parentMessage('An', 'u', '2026-12-19T18:00:00.000Z')).toContain('20/12') // 01:00 on 20/12 in Vietnam
  })
  it('homework summary leaves open pieces out', () => {
    expect(homeworkSummary({ onTime: 2, late: 1, waiting: 1, missing: 1, open: 2 }).text).toBe('Đã làm 4/5 bài (1 muộn)')
    expect(homeworkSummary({ onTime: 0, late: 0, waiting: 0, missing: 0, open: 2 }).text).toBe('2 bài còn hạn')
    expect(homeworkSummary({ onTime: 0, late: 0, waiting: 0, missing: 0, open: 0 }).text).toBe('Chưa có bài tập')
  })
  it('numbers', () => {
    expect(accuracyText(0.856)).toBe('86%')
    expect(accuracyText(null)).toBe('—')
    expect(starBars([{ points: 0 }, { points: 50 }, { points: 100 }])).toEqual([0, 0.5, 1])
    expect(starBars([{ points: 0 }])).toEqual([0])
    expect(viewsText(0)).toBe('Chưa mở')
    expect(viewsText(2)).toBe('Phụ huynh đã mở 2 lần')
  })
})

describe('parents report — timed tests', () => {
  it('done out of ended, average of the scores; open tests are not counted yet', () => {
    expect(testsSummary([])).toBe('Chưa có bài kiểm tra')
    expect(testsSummary([{ state: 'open', score: null }])).toBe('1 bài đang mở')
    expect(testsSummary([{ state: 'done', score: 8 }, { state: 'timedOut', score: 6.7 }, { state: 'missed', score: null }, { state: 'open', score: null }]))
      .toBe('Đã làm 2/3 bài · điểm trung bình 7,4/10')
    expect(testsSummary([{ state: 'missed', score: null }])).toBe('Đã làm 0/1 bài')
  })
})
