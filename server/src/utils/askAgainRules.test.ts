import { describe, expect, it } from 'vitest'
import { askAgain, isRushing, type AskAttempt, type AskQuestion } from './askAgainRules.js'

const T = 1_000_000
const q = (i: number, over: Partial<AskQuestion> = {}): AskQuestion => ({
  kind: 'wordToMeaning', word: `w${i}`, meaning: `nghĩa ${i}`, options: ['a', 'b', 'c', 'd'], given: 'abcd'[i % 4], correct: true, msSpent: 6000,
  answeredAt: T + (i + 1) * 10_000, pastRight: 5, pastWrong: 1, ...over,
})
const attempt = (questions: AskQuestion[], over: Partial<AskAttempt> = {}): AskAttempt => ({
  studentId: 's1', name: 'Lê An', questions, aways: [], devices: ['d1'], finished: true, score: 10, ...over,
})
const run = (mine: AskAttempt, over: { others?: AskAttempt[]; room?: boolean; homeScores?: number[] } = {}) =>
  askAgain({ mine, others: over.others ?? [], room: over.room ?? true, homeScores: over.homeScores ?? [] })
const ids = (r: ReturnType<typeof run>) => r.signals.map((s) => s.id)
const many = (n: number, over: (i: number) => Partial<AskQuestion> = () => ({})) => Array.from({ length: n }, (_, i) => q(i, over(i)))

describe('a child who simply did well is never suspected', () => {
  it('quick, all right, one device, known words: nothing at all', () => {
    expect(run(attempt(many(10, () => ({ msSpent: 1200 }))))).toEqual({ signals: [], ask: false, words: [] })
  })
  it('wrong answers given with thought: nothing', () => {
    expect(ids(run(attempt(many(10, (i) => ({ correct: i % 2 === 0, msSpent: 9000 })), { score: 5 })))).toEqual([])
  })
  it('nothing answered yet: nothing', () => {
    expect(run(attempt(many(10, () => ({ given: null, correct: false, answeredAt: null })))).ask).toBe(false)
  })
})

describe('leaving the screen', () => {
  it('once, then right: only a note (a phone call), no words to ask', () => {
    const r = run(attempt(many(10), { aways: [{ at: T + 11_000, index: 1, ms: 8000 }] }))
    expect(r.signals).toEqual([expect.objectContaining({ id: 'away', level: 'note', text: 'Rời màn hình 1 lần, tổng 8 giây' })])
    expect(r).toMatchObject({ ask: false, words: [] })
  })
  it('a glance under 3 s, or not back yet, is not counted', () => {
    expect(ids(run(attempt(many(5), { aways: [{ at: T + 1000, index: 0, ms: 2999 }, { at: T + 2000, index: 0, ms: null }] })))).toEqual([])
  })
  it('two questions left and then right: ask, starting with those words', () => {
    const r = run(attempt(many(10), { aways: [{ at: T + 41_000, index: 4, ms: 5000 }, { at: T + 61_000, index: 6, ms: 5000 }] }))
    expect(ids(r)).toEqual(['awayThenRight', 'away'])
    expect(r.words.map((w) => w.word).slice(0, 2)).toEqual(['w4', 'w6'])
    expect(r.words).toHaveLength(3)
    expect(r.words[0].meaning).toBe('nghĩa 4')
  })
  it('left AFTER the answer was locked, or answered wrong: not "looked up"', () => {
    const qs = many(10, (i) => ({ correct: i !== 6 }))
    expect(ids(run(attempt(qs, { aways: [{ at: T + 55_000, index: 4, ms: 5000 }, { at: T + 61_000, index: 6, ms: 5000 }] })))).toEqual(['away'])
  })
  it('four times is worth asking even without a pattern', () => {
    const r = run(attempt(many(10, () => ({ correct: false })), { score: 0, aways: [0, 1, 2, 3].map((i) => ({ at: T + i * 10_000, index: i, ms: 4000 })) }))
    expect(r.signals.find((s) => s.id === 'away')?.level).toBe('ask')
  })
})

describe('devices', () => {
  it('two children on one phone: both named; another phone: no', () => {
    const b = attempt(many(5), { studentId: 's2', name: 'Trần Bình', devices: ['d1'] })
    expect(run(attempt(many(5)), { others: [b] }).signals[0]).toMatchObject({ id: 'sharedDevice', text: 'Làm cùng máy với Trần Bình' })
    expect(ids(run(attempt(many(5)), { others: [{ ...b, devices: ['d9'] }] }))).toEqual([])
  })
  it('one child on two devices', () => {
    expect(ids(run(attempt(many(5), { devices: ['d1', 'd2'] })))).toEqual(['manyDevices'])
  })
})

describe('tapping through', () => {
  it('about 1 s a question and half wrong', () => {
    const r = run(attempt(many(6, (i) => ({ msSpent: 1100, correct: i < 2 })), { score: 3.3 }))
    expect(ids(r)).toEqual(['rushed'])
    expect(r.signals[0].text).toContain('1,1 giây/câu')
  })
  it('always the first option', () => {
    expect(ids(run(attempt(many(7, (i) => ({ given: 'a', correct: i === 0 })), { score: 1.4 })))).toEqual(['sameSpot'])
    // The first option happening to be right most of the time is not a pattern.
    expect(ids(run(attempt(many(7, () => ({ given: 'a' })))))).toEqual([])
  })
})

describe('compared with the child\'s own past', () => {
  const hard = { pastRight: 1, pastWrong: 4 }
  it('3 words they kept missing, all right now', () => {
    const r = run(attempt(many(8, (i) => (i >= 5 ? hard : {}))))
    expect(ids(r)).toEqual(['hardNowRight'])
    expect(r.signals[0].text).toContain('có thể em vừa học kỹ')
    expect(r.words.map((w) => w.word)).toEqual(['w5', 'w6', 'w7'])
  })
  it('too little history, or still missing half of them: nothing', () => {
    expect(ids(run(attempt(many(8, () => ({ pastRight: 0, pastWrong: 3 })))))).toEqual([])
    expect(ids(run(attempt(many(8, (i) => ({ ...hard, correct: i % 2 === 0 })), { score: 5 })))).toEqual([])
  })
  it('much better at home than in class — only for a test in class, from 2 home tests', () => {
    const mine = attempt(many(4, (i) => ({ correct: i < 2 })), { score: 5 })
    expect(run(mine, { homeScores: [9, 10] }).signals[0].text).toBe('Bài ở nhà trung bình 9,5 điểm, hôm nay trên lớp 5 điểm')
    expect(ids(run(mine, { homeScores: [9] }))).toEqual([])
    expect(ids(run(mine, { homeScores: [9, 10], room: false }))).toEqual([])
    expect(ids(run({ ...mine, finished: false }, { homeScores: [9, 10] }))).toEqual([])
  })
})

describe('the same spelling mistakes', () => {
  const typed = (given: string, i: number) => q(i, { kind: 'typing', options: [], given, correct: false })
  const mine = attempt([typed('kichen', 0), typed('gardan', 1), q(2)], { score: 3.3 })
  it('2 identical ones: the pair is named', () => {
    const b = attempt([typed('Gardan', 1), typed('kichen', 0)], { studentId: 's2', name: 'Trần Bình', devices: ['d2'] })
    expect(run(mine, { others: [b] }).signals[0]).toMatchObject({ id: 'sameTypos', text: expect.stringContaining('Gõ sai giống hệt Trần Bình ở 2 từ') })
  })
  it('1 identical, or the same letters for another word: nothing', () => {
    const b = attempt([typed('kichen', 0), typed('gardan', 5)], { studentId: 's2', devices: ['d2'] })
    expect(ids(run(mine, { others: [b] }))).toEqual([])
  })
})

it('a friendly nudge only after 3 quick answers in a row', () => {
  expect(isRushing([900, 800])).toBe(false)
  expect(isRushing([5000, 900, 800, 1200])).toBe(true)
  expect(isRushing([900, 800, 1600])).toBe(false)
})
