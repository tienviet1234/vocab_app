import { describe, expect, it } from 'vitest'
import {
  ANSWER_GRACE_MS, TEST_LIMITS, answerProblem, attemptDeadline, attemptFinishedAt, attemptStatus, buildPaper, eligibleWords,
  isTestAnswerRight, publicQuestion, resultsVisibleToStudent, rightAnswerOf, settingsWordCounts, testDeleteProblem, testEditProblem,
  testScore, testSettingsProblem, testWindowState, type PaperWord, type TestKind,
} from './testRules.js'

const W = (id: string, word: string, meaning: string): PaperWord => ({ id, word, meaning })
const WORDS = [W('1', 'cat', 'con mèo'), W('2', 'dog', 'con chó'), W('3', 'apple', 'quả táo'), W('4', 'book', 'quyển sách'), W('5', 'run', 'chạy'), W('6', 'happy', 'vui vẻ')]
const rngOf = (seed: number) => { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }
const NOW = Date.parse('2026-12-14T08:00:00+07:00')
const base = { title: 'Kiểm tra tuần 1', questionCount: 5, minutes: 10, kinds: ['wordToMeaning', 'typing'], opensAt: NOW, closesAt: NOW + 3 * 3600_000, dates: ['2026-12-13'] }

describe('eligibleWords', () => {
  it('drops words without a meaning and repeated spellings', () => {
    expect(eligibleWords([W('1', 'cat', 'con mèo'), W('2', ' Cat ', 'mèo'), W('3', 'dog', ' '), W('4', 'sun', 'mặt trời')]).map((w) => w.id)).toEqual(['1', '4'])
  })
})

describe('testSettingsProblem', () => {
  const ok = (s: Partial<typeof base>, words = 6, meanings = 6) => testSettingsProblem({ ...base, ...s }, words, meanings, NOW)
  it('accepts sensible settings', () => expect(ok({})).toBeNull())
  it('needs a name, kinds, a sane number of questions and minutes', () => {
    expect(ok({ title: '  ' })).toMatch(/tên/)
    expect(ok({ kinds: [] })).toMatch(/kiểu câu/)
    expect(ok({ kinds: ['speaking'] })).toMatch(/kiểu câu/)
    expect(ok({ questionCount: 2 })).toMatch(/Số câu/)
    expect(ok({ questionCount: TEST_LIMITS.questionsMax + 1 }, 100, 100)).toMatch(/Số câu/)
    expect(ok({ minutes: 2 })).toMatch(/Thời gian/)
    expect(ok({ minutes: 4.5 })).toMatch(/Thời gian/)
  })
  it('cannot ask more questions than the chosen days have words', () => {
    expect(ok({ questionCount: 7 })).toMatch(/chỉ có 6 từ/)
  })
  it('choosing only: needs 4 different meanings', () => {
    expect(ok({ kinds: ['wordToMeaning'], questionCount: 3 }, 3, 3)).toMatch(/ít nhất 4 từ khác nghĩa/)
    expect(ok({ kinds: ['typing'], questionCount: 3 }, 3, 3)).toBeNull()
  })
  it('the window: after opening, at least the time limit, at most 30 days, not already over', () => {
    expect(ok({ closesAt: NOW })).toMatch(/sau giờ mở/)
    expect(ok({ closesAt: NOW + 5 * 60_000 })).toMatch(/ít nhất 10 phút/)
    expect(ok({ closesAt: NOW + 31 * 86_400_000 })).toMatch(/tối đa 30 ngày/)
    expect(testSettingsProblem({ ...base, opensAt: NOW - 7200_000, closesAt: NOW - 60_000 }, 6, 6, NOW)).toMatch(/đã qua/)
    // Editing an old test (not creating) may keep a past closing time.
    expect(testSettingsProblem({ ...base, opensAt: NOW - 7200_000, closesAt: NOW - 60_000 }, 6, 6, NOW, false)).toBeNull()
  })
  it('settingsWordCounts counts eligible words and their different meanings', () => {
    expect(settingsWordCounts([...WORDS, W('7', 'kitty', 'con mèo'), W('8', 'cat', 'mèo')])).toEqual({ wordCount: 7, distinctMeaningCount: 6 })
  })
})

describe('buildPaper', () => {
  it('different words, the asked count, kinds spread evenly, 4 options with the right one in', () => {
    const paper = buildPaper(WORDS, 6, ['wordToMeaning', 'meaningToWord', 'typing'], rngOf(1))
    expect(paper).toHaveLength(6)
    expect(new Set(paper.map((q) => q.wordId)).size).toBe(6)
    const count = (k: TestKind) => paper.filter((q) => q.kind === k).length
    expect([count('wordToMeaning'), count('meaningToWord'), count('typing')]).toEqual([2, 2, 2])
    for (const q of paper) {
      if (q.kind === 'typing') { expect(q.options).toEqual([]); continue }
      expect(q.options).toHaveLength(4)
      expect(new Set(q.options).size).toBe(4)
      expect(q.options).toContain(rightAnswerOf(q))
    }
  })
  it('each student gets their own order (different seeds), the same seed the same paper', () => {
    const a = buildPaper(WORDS, 5, ['wordToMeaning'], rngOf(1))
    expect(buildPaper(WORDS, 5, ['wordToMeaning'], rngOf(1))).toEqual(a)
    const orders = new Set([1, 2, 3, 4, 5, 6].map((s) => buildPaper(WORDS, 5, ['wordToMeaning'], rngOf(s)).map((q) => q.word).join(',')))
    expect(orders.size).toBeGreaterThan(1)
  })
  it('a choosing question that cannot get 3 wrong options becomes typing (when allowed)', () => {
    const few = [W('1', 'cat', 'con mèo'), W('2', 'kitty', 'con mèo'), W('3', 'dog', 'con chó')]
    const paper = buildPaper(few, 3, ['wordToMeaning', 'typing'], rngOf(3))
    expect(paper.every((q) => q.kind === 'typing' || q.options.length === 4)).toBe(true)
    expect(paper.filter((q) => q.kind === 'typing')).toHaveLength(3)
  })
  it('wrong options never share the right word\'s meaning (no two right answers)', () => {
    const words = [...WORDS, W('7', 'kitty', 'con mèo'), W('8', 'puppy', 'con chó')]
    for (let seed = 1; seed < 40; seed++) {
      for (const q of buildPaper(words, 8, ['wordToMeaning', 'meaningToWord'], rngOf(seed))) {
        const rights = q.options.filter((o) => isTestAnswerRight(q, o))
        expect(rights).toHaveLength(1)
      }
    }
  })
  it('the device sees the prompt and options, never the answer', () => {
    const [q] = buildPaper(WORDS, 3, ['meaningToWord'], rngOf(5))
    const pub = publicQuestion(q)
    expect(pub).toEqual({ kind: 'meaningToWord', prompt: q.meaning, options: q.options })
    expect(JSON.stringify(pub)).not.toContain('wordId')
  })
})

describe('grading', () => {
  const q = (kind: TestKind) => ({ kind, word: 'ice cream', meaning: 'Kem' })
  it('choosing: same text, case and spaces ignored; empty is wrong', () => {
    expect(isTestAnswerRight(q('wordToMeaning'), ' kem ')).toBe(true)
    expect(isTestAnswerRight(q('wordToMeaning'), '')).toBe(false)
    expect(isTestAnswerRight(q('meaningToWord'), 'Ice  Cream')).toBe(true)
  })
  it('typing: same rule as studying (curly quotes, final full stop), spelling counts', () => {
    expect(isTestAnswerRight(q('typing'), 'ICE CREAM.')).toBe(true)
    expect(isTestAnswerRight(q('typing'), 'ice-cream')).toBe(false)
    expect(isTestAnswerRight({ kind: 'typing', word: "don't", meaning: 'đừng' }, 'don’t')).toBe(true)
  })
  it('score out of 10 with one decimal', () => {
    expect(testScore(7, 10)).toBe(7)
    expect(testScore(2, 3)).toBe(6.7)
    expect(testScore(0, 0)).toBe(0)
  })
})

describe('time', () => {
  const opensAt = NOW
  const closesAt = NOW + 3600_000
  it('window state', () => {
    expect(testWindowState({ opensAt, closesAt }, NOW - 1)).toBe('notOpen')
    expect(testWindowState({ opensAt, closesAt }, NOW)).toBe('open')
    expect(testWindowState({ opensAt, closesAt }, closesAt)).toBe('closed')
  })
  it('deadline = start + limit, cut at closing', () => {
    expect(attemptDeadline(NOW, 10, closesAt)).toBe(NOW + 600_000)
    expect(attemptDeadline(closesAt - 120_000, 10, closesAt)).toBe(closesAt)
  })
  it('finished when handed in or past the deadline', () => {
    const deadline = NOW + 600_000
    expect(attemptFinishedAt({ finishedAt: null, deadline }, NOW + 1000)).toBeNull()
    expect(attemptFinishedAt({ finishedAt: null, deadline }, deadline + 1)).toBe(deadline)
    expect(attemptFinishedAt({ finishedAt: NOW + 5000, deadline }, deadline + 1)).toBe(NOW + 5000)
  })
  it('answers: one per question, not after handing in, a few seconds of grace at the deadline', () => {
    const a = { finishedAt: null, deadline: NOW + 600_000, answered: [true, false, false] }
    expect(answerProblem(a, 1, NOW)).toBeNull()
    expect(answerProblem(a, 0, NOW)).toMatch(/đã trả lời/)
    expect(answerProblem(a, 3, NOW)).toMatch(/Không có câu/)
    expect(answerProblem(a, 1, a.deadline + ANSWER_GRACE_MS)).toBeNull()
    expect(answerProblem(a, 1, a.deadline + ANSWER_GRACE_MS + 1)).toMatch(/hết giờ/)
    expect(answerProblem({ ...a, finishedAt: NOW }, 1, NOW)).toMatch(/đã nộp/)
  })
  it('the student sees which answers were wrong only after closing', () => {
    expect(resultsVisibleToStudent({ closesAt }, closesAt - 1)).toBe(false)
    expect(resultsVisibleToStudent({ closesAt }, closesAt)).toBe(true)
  })
  it('status', () => {
    const deadline = NOW + 600_000
    expect(attemptStatus(null, NOW)).toBe('notStarted')
    expect(attemptStatus({ finishedAt: null, deadline, handedIn: false }, NOW)).toBe('running')
    expect(attemptStatus({ finishedAt: null, deadline, handedIn: false }, deadline)).toBe('timedOut')
    expect(attemptStatus({ finishedAt: NOW, deadline, handedIn: true }, NOW)).toBe('finished')
  })
})

describe('editing and deleting keep students\' work', () => {
  it('settings only before anybody started; delete only an untouched test', () => {
    expect(testEditProblem(0)).toBeNull()
    expect(testEditProblem(1)).toMatch(/Đã có em bắt đầu/)
    expect(testDeleteProblem(0)).toBeNull()
    expect(testDeleteProblem(2)).toMatch(/không xóa được/)
  })
})
