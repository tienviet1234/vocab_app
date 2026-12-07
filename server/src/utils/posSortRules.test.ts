import { describe, expect, it } from 'vitest'
import {
  buildPosSortReport, cleanPosBoxes, DEFAULT_POS_BOXES, expectedBoxes, gradeSort, isSortable, posBoxesOf, SORT_ROUND_MAX, sortRound, wordsStillWrong,
  type SortAnswer,
} from './posSortRules.js'
import type { PosCode } from './dictionaryRules.js'

const NVA: PosCode[] = ['noun', 'verb', 'adjective']

describe('class boxes', () => {
  it('keeps known codes once, in the order picked; 2–4 boxes', () => {
    expect(cleanPosBoxes(['verb', 'noun', 'verb', 'bogus'])).toEqual(['verb', 'noun'])
    expect(cleanPosBoxes(['noun'])).toBeNull()
    expect(cleanPosBoxes(['noun', 'verb', 'adjective', 'adverb', 'pronoun'])).toBeNull()
    expect(cleanPosBoxes([])).toBeNull()
  })
  it('a class without a (valid) setting gets Danh từ · Động từ · Tính từ', () => {
    expect(posBoxesOf({})).toEqual(['noun', 'verb', 'adjective'])
    expect(posBoxesOf({ posBoxes: ['noun'] })).toEqual([...DEFAULT_POS_BOXES])
    expect(posBoxesOf({ posBoxes: ['adverb', 'noun'] })).toEqual(['adverb', 'noun'])
  })
})

describe('grading', () => {
  it('right box = one of the word’s parts of speech that is a class box', () => {
    expect(gradeSort(['noun'], NVA, 'noun')).toEqual({ correct: true, expected: ['noun'] })
    expect(gradeSort(['noun'], NVA, 'verb')).toEqual({ correct: false, expected: ['noun'] })
  })
  it('a word with two parts of speech in the boxes is right in either ("water")', () => {
    expect(gradeSort(['noun', 'verb'], NVA, 'verb').correct).toBe(true)
    expect(gradeSort(['noun', 'verb'], NVA, 'noun').correct).toBe(true)
    expect(gradeSort(['noun', 'verb'], NVA, 'adjective').correct).toBe(false)
  })
  it('a box the class does not use is never right, even if it is the word’s part of speech', () => {
    expect(gradeSort(['adverb', 'adjective'], NVA, 'adverb')).toEqual({ correct: false, expected: ['adjective'] })
  })
  it('words with no part of speech in the boxes are left out', () => {
    expect(isSortable([], NVA)).toBe(false)
    expect(isSortable(undefined, NVA)).toBe(false)
    expect(isSortable(['adverb'], NVA)).toBe(false)
    expect(isSortable(['adverb'], ['adverb', 'noun'])).toBe(true)
    expect(expectedBoxes(['verb', 'noun'], NVA)).toEqual(['verb', 'noun']) // main part of speech first
  })
})

describe('rounds', () => {
  const words = [
    { id: 'b', date: '2026-12-07', pos: ['verb'], createdAt: '2026-12-07T02:00:00Z' },
    { id: 'a', date: '2026-12-07', pos: ['noun'], createdAt: '2026-12-07T01:00:00Z' },
    { id: 'x', date: '2026-12-07', pos: [], createdAt: '2026-12-07T03:00:00Z' },
    { id: 'y', date: '2026-12-07', pos: ['adverb'], createdAt: '2026-12-07T04:00:00Z' },
    { id: 'c', date: '2026-12-06', pos: ['adjective'], createdAt: '2026-12-06T01:00:00Z' },
  ]
  it('day: that day’s sortable words in the order they were added', () => {
    expect(sortRound(words, NVA, { kind: 'day', date: '2026-12-07' }).map((w) => w.id)).toEqual(['a', 'b'])
  })
  it('mistakes: in the given order, only words still sortable and still there', () => {
    expect(sortRound(words, NVA, { kind: 'mistakes', wrongIds: ['c', 'gone', 'x', 'a'] }).map((w) => w.id)).toEqual(['c', 'a'])
  })
  it('words added at the same moment keep their insert order (id)', () => {
    const same = [
      { id: '65a2', date: 'd', pos: ['noun'], createdAt: 't' }, { id: '65a1', date: 'd', pos: ['noun'], createdAt: 't' },
    ]
    expect(sortRound(same, NVA, { kind: 'day', date: 'd' }).map((w) => w.id)).toEqual(['65a1', '65a2'])
  })
  it(`at most ${SORT_ROUND_MAX} words`, () => {
    const many = Array.from({ length: 50 }, (_, i) => ({ id: `w${i}`, date: '2026-12-07', pos: ['noun'], createdAt: String(i).padStart(3, '0') }))
    expect(sortRound(many, NVA, { kind: 'day', date: '2026-12-07' })).toHaveLength(SORT_ROUND_MAX)
  })
  it('words still wrong = latest answer wrong, most recent first', () => {
    expect(wordsStillWrong([
      { wordId: 'a', correct: false, at: '2026-12-01T01:00:00Z' },
      { wordId: 'a', correct: true, at: '2026-12-02T01:00:00Z' }, // fixed
      { wordId: 'b', correct: true, at: '2026-12-01T01:00:00Z' },
      { wordId: 'b', correct: false, at: '2026-12-03T01:00:00Z' }, // wrong again
      { wordId: 'c', correct: false, at: '2026-12-04T01:00:00Z' },
    ])).toEqual(['c', 'b'])
  })
})

describe('teacher report', () => {
  const students = [{ id: 's1', name: 'An', username: 'an' }, { id: 's2', name: 'Bình', username: 'binh' }]
  let n = 0
  const ans = (studentId: string, wordId: string, word: string, chosen: PosCode, expected: PosCode[], day: string): SortAnswer =>
    ({ studentId, wordId, word, chosen, expected, correct: expected.includes(chosen), day, at: `${day}T00:00:${String(n++).padStart(2, '0')}Z` })
  const answers = [
    ans('s1', 'w1', 'run', 'noun', ['verb'], '2026-12-05'),
    ans('s1', 'w1', 'run', 'adjective', ['verb'], '2026-12-06'),
    ans('s1', 'w1', 'run', 'verb', ['verb'], '2026-12-07'), // fixed
    ans('s1', 'w2', 'happy', 'noun', ['adjective'], '2026-12-07'), // still wrong
    ans('s1', 'w3', 'cat', 'noun', ['noun'], '2026-12-07'),
    ans('s2', 'w1', 'run', 'noun', ['verb'], '2026-12-07'),
    ans('s2', 'w3', 'cat', 'noun', ['noun'], '2026-12-07'),
    ans('gone', 'w2', 'happy', 'verb', ['adjective'], '2026-12-07'), // left the class
    ans('s2', 'w2', 'happy', 'verb', ['adjective'], '2026-11-01'), // before the range
  ]
  const report = buildPosSortReport({ today: '2026-12-07', from: '2026-12-01', rangeDays: 7, boxes: NVA, students, answers })

  it('per student: answers, accuracy, mistakes with what was picked and whether fixed', () => {
    const an = report.students.find((s) => s.id === 's1')!
    expect(an).toMatchObject({ answers: 5, correct: 2, accuracy: 40, lastDay: '2026-12-07', stillWrong: 1 })
    expect(an.mistakes).toEqual([
      { wordId: 'w2', word: 'happy', chosen: ['noun'], expected: ['adjective'], wrongCount: 1, fixed: false, lastDay: '2026-12-07' },
      { wordId: 'w1', word: 'run', chosen: ['adjective', 'noun'], expected: ['verb'], wrongCount: 2, fixed: true, lastDay: '2026-12-07' },
    ])
  })
  it('only students in the class, only answers in the range', () => {
    expect(report.students.map((s) => s.id)).toEqual(['s1', 's2'])
    expect(report.students[1]).toMatchObject({ answers: 2, correct: 1, accuracy: 50, stillWrong: 1 })
    expect(report.totals).toEqual({ answers: 7, correct: 3 })
  })
  it('most-confused words: by how many students got them wrong, with the usual wrong box', () => {
    expect(report.confusedWords).toEqual([
      { wordId: 'w1', word: 'run', expected: ['verb'], answers: 4, wrong: 3, studentsWrong: 2, commonWrongChoice: 'noun' },
      { wordId: 'w2', word: 'happy', expected: ['adjective'], answers: 1, wrong: 1, studentsWrong: 1, commonWrongChoice: 'noun' },
    ])
  })
  it('a student with no answers: accuracy null, no mistakes', () => {
    const r = buildPosSortReport({ today: '2026-12-07', from: '2026-12-01', rangeDays: 7, boxes: NVA, students, answers: [] })
    expect(r.students[0]).toMatchObject({ answers: 0, accuracy: null, lastDay: null, mistakes: [] })
    expect(r.confusedWords).toEqual([])
  })
})
