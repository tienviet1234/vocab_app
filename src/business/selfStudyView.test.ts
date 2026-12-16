import { describe, expect, it } from 'vitest'
import { goalAction, goalSheetRows, goalStatus, goalsToShow, reviewText, selfWorkSheetRows, stopQuestion, waitingText } from './selfStudyView'
import type { Goal } from '@/lib/selfStudyService'
import { dailyState, goalName, goalWhen, listenState, type GoalRule } from '../../server/src/utils/promiseRules'

const TODAY = '2026-12-16'
const view = (rule: GoalRule, state: ReturnType<typeof dailyState>): Goal => ({ ...rule, ...state, id: 'g', name: goalName(rule), when: goalWhen(rule), createdAt: '2026-12-14T02:00:00.000Z' })
const daily = (counts: Record<string, number>, o: Partial<GoalRule> = {}, today = TODAY) => {
  const rule: GoalRule = { kind: 'dailyWords', from: '2026-12-14', to: '2026-12-18', perDay: 10, createdOn: '2026-12-14', ...o }
  return view(rule, dailyState(rule, new Map(Object.entries(counts)), today))
}
const listen = (right: Record<string, string>, today = TODAY) => {
  const rule: GoalRule = { kind: 'listenDay', from: '2026-12-14', to: '2026-12-18', lessonDate: '2026-12-12', createdOn: '2026-12-14' }
  return view(rule, listenState(rule, ['a', 'b'], new Set(['a', 'b']), new Map(Object.entries(right)), today))
}

describe('where a goal stands (count first)', () => {
  it('daily', () => {
    expect(goalStatus(daily({ [TODAY]: 4 }), TODAY)).toEqual({ text: 'Hôm nay: 4/10 từ, còn 6 từ nữa', good: false })
    expect(goalStatus(daily({ [TODAY]: 12 }), TODAY)).toEqual({ text: 'Hôm nay: 12/10 từ, giữ lời rồi!', good: true })
    expect(goalStatus(daily({}, { from: '2026-12-17', createdOn: TODAY }), TODAY).text).toBe('Bắt đầu từ 17/12')
    expect(goalStatus(daily({ '2026-12-14': 10 }, {}, '2026-12-20'), '2026-12-20').text).toBe('Giữ lời 1/5 ngày')
  })
  it('listening', () => {
    expect(goalStatus(listen({ a: '2026-12-15' }), TODAY).text).toBe('Đã đúng 1/2 từ, còn 2 ngày')
    expect(goalStatus(listen({ a: '2026-12-15' }, '2026-12-18'), '2026-12-18').text).toBe('Đã đúng 1/2 từ, hôm nay là hạn')
    expect(goalStatus(listen({ a: '2026-12-15', b: TODAY }), TODAY)).toEqual({ text: 'Đã nghe & gõ đủ 2/2 từ, giữ lời!', good: true })
    expect(goalStatus(listen({ a: '2026-12-15' }, '2026-12-19'), '2026-12-19').text).toBe('Mới được 1/2 từ khi hết hẹn')
    expect(goalStatus(listen({ a: '2026-12-15', b: '2026-12-19' }, '2026-12-19'), '2026-12-19').text).toBe('Đủ 2/2 từ nhưng sau ngày hẹn (19/12)')
  })
})

describe('what to do next', () => {
  it('a button only while something is left to do today', () => {
    expect(goalAction(daily({}), 'c1', TODAY)).toEqual({ label: 'Ôn ngay', to: '/app/classes/c1/study' })
    expect(goalAction(daily({ [TODAY]: 10 }), 'c1', TODAY)).toBeNull()
    expect(goalAction(daily({}, { from: '2026-12-17' }), 'c1', TODAY)).toBeNull()
    expect(goalAction(listen({}), 'c1', TODAY)?.to).toBe('/app/classes/c1/study?date=2026-12-12&listen=1')
  })
  it('stopping says what still counts', () => {
    expect(stopQuestion(daily({}), TODAY)).toMatch(/Hôm nay vẫn tính/)
    expect(stopQuestion(daily({}, { from: TODAY, createdOn: TODAY }), TODAY)).toMatch(/không bị tính gì/)
  })
  it('running ones first, ended ones only for a few days', () => {
    const old = daily({}, { from: '2026-12-01', to: '2026-12-05', createdOn: '2026-12-01' })
    const recent = daily({}, { from: '2026-12-10', to: '2026-12-14', createdOn: '2026-12-10' })
    const now = daily({})
    expect(goalsToShow([old, recent, now], TODAY, 7)).toEqual([now, recent])
  })
})

describe('self-made hand-ins, record and Excel', () => {
  it('words', () => {
    expect([reviewText({ score: null, reviewedAt: null }), reviewText({ score: null, reviewedAt: 'x' }), reviewText({ score: 8.5, reviewedAt: 'x' })]).toEqual(['⏳ Cô chưa xem', '👀 Cô đã xem', '✅ 8,5 điểm'])
    expect([waitingText(0), waitingText(2)]).toEqual(['', '2 bài em tự nộp chưa xem'])
  })
  it('one row per goal with every day up to today; one row per hand-in with earlier reviews', () => {
    const at = (v: string) => v.slice(0, 10)
    const rows = goalSheetRows([daily({ '2026-12-14': 10, '2026-12-15': 3, [TODAY]: 4 })], TODAY, at)
    expect(rows[1]).toEqual(['2026-12-14', 'Mỗi ngày ôn 10 từ', '14/12 đến 18/12', 'Đang làm. Hôm nay: 4/10 từ, còn 6 từ nữa', 1, 2,
      '14/12: 10/10 từ, giữ lời | 15/12: 3/10 từ, chưa làm được | 16/12: 4/10 từ, hôm nay, chưa xong', ''])
    const works = selfWorkSheetRows([{
      id: 'w', title: 'Vở', text: '', photos: 2, submittedAt: '2026-12-15T01:00:00Z', photosDeletedAt: null, score: 9, comment: 'Chăm quá!', reviewedAt: '2026-12-16T01:00:00Z',
      reviewHistory: [{ score: null, comment: '', reviewedAt: '2026-12-15T09:00:00Z' }],
    }], at)
    expect(works[1]).toEqual(['2026-12-15', 'Vở', '', 2, '2026-12-16', 9, 'Chăm quá!', 'chỉ xem (2026-12-15)'])
    for (const r of [...rows, ...works]) expect(r).toHaveLength(8)
  })
})
