import { describe, expect, it } from 'vitest'
import {
  GOAL_LIMITS, SELF_WORK_LIMITS, dailyState, goalEnd, goalName, goalProblem, goalWhen, isCancelled, listenState, promiseSummary, reviewChanged, reviewProblem, selfPhotoStage, selfWorkProblem, streakText,
  type GoalContext, type GoalRule, type NewGoal,
} from './promiseRules.js'
import { addDays } from './srsRules.js'

const TODAY = '2026-12-16'
const daily = (o: Partial<GoalRule> = {}): GoalRule => ({ kind: 'dailyWords', from: '2026-12-14', to: '2026-12-18', perDay: 10, createdOn: '2026-12-14', ...o })
const listen = (o: Partial<GoalRule> = {}): GoalRule => ({ kind: 'listenDay', from: '2026-12-14', to: '2026-12-18', lessonDate: '2026-12-12', createdOn: '2026-12-14', ...o })
const marks = (s: { days: { mark: string }[] }) => s.days.map((d) => d.mark)

describe('setting a goal', () => {
  const ctx = (o: Partial<GoalContext> = {}): GoalContext => ({ today: TODAY, words: 50, dayWords: 8, goals: [], ...o })
  const g = (o: Partial<NewGoal> = {}): NewGoal => ({ kind: 'dailyWords', from: TODAY, to: addDays(TODAY, 6), perDay: 20, ...o })
  it('a week of 20 words a day, and a lesson day to listen to, are fine', () => {
    expect(goalProblem(g(), ctx())).toBeNull()
    expect(goalProblem({ kind: 'listenDay', lessonDate: '2026-12-12', to: TODAY }, ctx())).toBeNull()
  })
  it('never in the past: a missed day cannot be promised afterwards', () => {
    expect(goalProblem(g({ from: addDays(TODAY, -1) }), ctx())).toMatch(/bắt đầu đã qua/)
    expect(goalProblem(g({ to: addDays(TODAY, -1) }), ctx())).toMatch(/kết thúc đã qua/)
    expect(goalProblem(g({ from: addDays(TODAY, 3), to: addDays(TODAY, 2) }), ctx())).toMatch(/từ ngày bắt đầu/)
  })
  it('length, start and amount have limits', () => {
    expect(goalProblem(g({ to: addDays(TODAY, GOAL_LIMITS.days - 1) }), ctx())).toBeNull()
    expect(goalProblem(g({ to: addDays(TODAY, GOAL_LIMITS.days) }), ctx())).toMatch(/dài nhất 31 ngày/)
    expect(goalProblem(g({ from: addDays(TODAY, 8), to: addDays(TODAY, 9) }), ctx())).toMatch(/7 ngày tới/)
    expect(goalProblem(g({ perDay: 7 }), ctx())).toMatch(/chọn số từ/)
    expect(goalProblem(g({ perDay: 20 }), ctx({ words: 12 }))).toMatch(/mới có 12 từ/)
  })
  it('one daily goal at a time; one after the other is fine; a stopped one frees the days', () => {
    const now = daily({ to: '2026-12-18' })
    expect(goalProblem(g(), ctx({ goals: [now] }))).toMatch(/Mỗi ngày ôn 10 từ.*14\/12 đến 18\/12/)
    expect(goalProblem(g({ from: '2026-12-19', to: '2026-12-25' }), ctx({ goals: [now] }))).toBeNull()
    expect(goalProblem(g(), ctx({ goals: [{ ...now, stoppedOn: '2026-12-15' }] }))).toBeNull()
  })
  it('listening: needs a day with words, once per day, at most 3 goals running', () => {
    const l: NewGoal = { kind: 'listenDay', lessonDate: '2026-12-12', to: TODAY }
    expect(goalProblem({ ...l, lessonDate: null }, ctx())).toMatch(/chọn buổi/)
    expect(goalProblem(l, ctx({ dayWords: 0 }))).toMatch(/chưa có từ/)
    expect(goalProblem(l, ctx({ goals: [listen()] }))).toMatch(/đã hứa nghe/)
    expect(goalProblem(l, ctx({ goals: [listen({ lessonDate: '2026-12-01' }), listen({ lessonDate: '2026-12-02' }), daily()] }))).toMatch(/đang có 3 lời hứa/)
  })
})

describe('daily goal: each day kept or not', () => {
  it('past days are settled, today waits until it is kept, later days are to come', () => {
    const s = dailyState(daily(), new Map([['2026-12-14', 12], ['2026-12-15', 9], ['2026-12-16', 4]]), TODAY)
    expect(marks(s)).toEqual(['kept', 'missed', 'today', 'future', 'future'])
    expect(s).toMatchObject({ state: 'running', kept: 1, settled: 2 })
    expect(dailyState(daily(), new Map([['2026-12-16', 10]]), TODAY).days[2]).toEqual({ day: TODAY, count: 10, mark: 'kept' })
  })
  it('answers outside the goal\'s days count for nothing', () => {
    expect(dailyState(daily(), new Map([['2026-12-13', 99], ['2026-12-19', 99]]), '2026-12-20')).toMatchObject({ kept: 0, settled: 5, state: 'ended' })
  })
  it('stopped halfway: the day it was stopped still counts, later days do not', () => {
    const g = daily({ stoppedOn: '2026-12-15' })
    expect(goalEnd(g)).toBe('2026-12-15')
    expect(marks(dailyState(g, new Map([['2026-12-14', 10]]), TODAY))).toEqual(['kept', 'missed'])
  })
  it('stopped the same day it was made, or before it began: counts for nothing', () => {
    expect(isCancelled(daily({ stoppedOn: '2026-12-14' }))).toBe(true)
    expect(isCancelled(daily({ from: '2026-12-18', stoppedOn: '2026-12-16' }))).toBe(true)
    expect(dailyState(daily({ stoppedOn: '2026-12-14' }), new Map(), TODAY)).toMatchObject({ state: 'cancelled', days: [], settled: 0 })
  })
})

describe('listening goal', () => {
  const words = ['a', 'b']
  const all = new Set(words)
  it('kept on the day the last word was answered right', () => {
    const s = listenState(listen(), words, all, new Map([['a', '2026-12-14'], ['b', '2026-12-15']]), TODAY)
    expect(s).toMatchObject({ state: 'ended', kept: 1, settled: 1, progress: { done: 2, total: 2, doneOn: '2026-12-15' } })
    expect(s.days[0]).toMatchObject({ day: '2026-12-15', mark: 'kept' })
  })
  it('half done: waits until the day promised, then missed (finishing late does not undo it)', () => {
    const half = new Map([['a', '2026-12-14']])
    expect(listenState(listen(), words, all, half, TODAY)).toMatchObject({ state: 'running', settled: 0, progress: { done: 1, total: 2, doneOn: null } })
    expect(marks(listenState(listen(), words, all, half, '2026-12-18'))).toEqual(['today'])
    expect(marks(listenState(listen(), words, all, half, '2026-12-19'))).toEqual(['missed'])
    const late = listenState(listen(), words, all, new Map([...half, ['b', '2026-12-19']]), '2026-12-19')
    expect(late).toMatchObject({ kept: 0, settled: 1, progress: { doneOn: '2026-12-19' } })
  })
  it('a word the teacher deleted is no longer needed; all deleted = nobody is blamed', () => {
    expect(listenState(listen(), words, new Set(['a']), new Map([['a', '2026-12-15']]), TODAY).kept).toBe(1)
    expect(listenState(listen(), words, new Set(), new Map(), '2026-12-20')).toMatchObject({ settled: 0, days: [], state: 'ended' })
  })
})

describe('"🔥 giữ lời hứa N ngày"', () => {
  const days = (o: Record<string, string>) => ({ days: Object.entries(o).map(([day, mark]) => ({ day, mark: mark as 'kept', count: 0 })) })
  it('counts the days in a row up to now; a miss starts again; today waits', () => {
    expect(promiseSummary([])).toEqual({ streak: 0, kept: 0, settled: 0 })
    expect(promiseSummary([days({ '2026-12-12': 'kept', '2026-12-13': 'missed', '2026-12-14': 'kept', '2026-12-15': 'kept', '2026-12-16': 'today' })])).toEqual({ streak: 2, kept: 3, settled: 4 })
    expect(promiseSummary([days({ '2026-12-14': 'kept', '2026-12-15': 'missed' })]).streak).toBe(0)
  })
  it('days without a promise do not break it; two promises on a day are one day, both must be kept', () => {
    expect(promiseSummary([days({ '2026-12-01': 'kept' }), days({ '2026-12-10': 'kept', '2026-12-11': 'kept' })]).streak).toBe(3)
    expect(promiseSummary([days({ '2026-12-10': 'kept' }), days({ '2026-12-10': 'kept' })])).toEqual({ streak: 1, kept: 1, settled: 1 })
    expect(promiseSummary([days({ '2026-12-10': 'kept' }), days({ '2026-12-10': 'missed' })])).toEqual({ streak: 0, kept: 0, settled: 1 })
    expect(promiseSummary([days({ '2026-12-16': 'kept' }), days({ '2026-12-16': 'today' })]).settled).toBe(0)
  })
  it('words', () => {
    expect(streakText({ streak: 5 })).toBe('🔥 Giữ lời hứa 5 ngày')
    expect(streakText({ streak: 0 })).toBe('')
    expect(goalName(daily())).toBe('Mỗi ngày ôn 10 từ')
    expect(goalName(listen())).toBe('Nghe & gõ hết từ buổi 12/12')
    expect([goalWhen(daily()), goalWhen(listen()), goalWhen(daily({ to: '2026-12-14' }))]).toEqual(['14/12 đến 18/12', 'hẹn xong ngày 18/12', 'ngày 14/12'])
  })
})

describe('"Bài em tự nộp"', () => {
  const none = { today: 0, waiting: 0 }
  it('needs a name and a photo or some writing', () => {
    expect(selfWorkProblem({ title: 'Viết 5 câu', text: 'I like cats.', photos: 0 }, none)).toBeNull()
    expect(selfWorkProblem({ title: 'Vở', text: '', photos: 2 }, none)).toBeNull()
    expect(selfWorkProblem({ title: ' ', text: 'x', photos: 0 }, none)).toMatch(/tên bài/)
    expect(selfWorkProblem({ title: 'Vở', text: ' ', photos: 0 }, none)).toMatch(/chụp ảnh/)
    expect(selfWorkProblem({ title: 'Vở', text: '', photos: 4 }, none)).toMatch(/3 ảnh/)
  })
  it('limits per day and waiting', () => {
    const w = { title: 'Vở', text: 'x', photos: 0 }
    expect(selfWorkProblem(w, { today: SELF_WORK_LIMITS.perDay, waiting: 0 })).toMatch(/Mai nộp tiếp/)
    expect(selfWorkProblem(w, { today: 0, waiting: SELF_WORK_LIMITS.waiting })).toMatch(/chưa xem/)
  })
  it('a score is optional; a changed review is history-worthy', () => {
    expect(reviewProblem(null)).toBeNull()
    expect(reviewProblem(8.5)).toBeNull()
    expect(reviewProblem(11)).not.toBeNull()
    expect(reviewChanged({}, { score: 9, comment: '' })).toBe(false)
    expect(reviewChanged({ reviewedAt: 'x', score: null, comment: '' }, { score: null, comment: '' })).toBe(false)
    expect(reviewChanged({ reviewedAt: 'x', score: null, comment: '' }, { score: 9, comment: '' })).toBe(true)
  })
  it('photos: kept 180 days; never opened by the teacher = counted from the hand-in', () => {
    const at = (n: number) => new Date(Date.parse('2026-01-01T00:00:00Z') + n * 86_400_000)
    expect([1, 61, 181].map((n) => selfPhotoStage({ submittedAt: at(0) }, at(n)))).toEqual(['keep', 'shrink', 'delete'])
    expect([61, 101, 181].map((n) => selfPhotoStage({ submittedAt: at(0), reviewedAt: at(40) }, at(n)))).toEqual(['keep', 'shrink', 'delete'])
  })
})
