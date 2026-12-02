import { describe, expect, it } from 'vitest'
import { buildQuestion, distractorsFor, isTypedCorrect, seededRng, shuffle, typingHint, type PoolWord, type StudyItem } from './quiz'
import { answer, isFinished, next, progressRatio, showQuestion, startSession, summary } from './studySession'

const item = (id: string, word: string, meaning: string, box = 0): StudyItem => ({
  id, word, meaning, example: '', date: '2026-12-01',
  progress: box ? { box, dueDate: '2026-12-01', reviews: 1, correct: 1, wrong: 0, lastReviewDate: '2026-11-30' } : null,
})
const pool: PoolWord[] = [
  { id: '1', word: 'apple', meaning: 'quả táo' }, { id: '2', word: 'banana', meaning: 'quả chuối' },
  { id: '3', word: 'cherry', meaning: 'quả anh đào' }, { id: '4', word: 'grape', meaning: 'quả nho' },
  { id: '5', word: 'Apple', meaning: 'táo (trùng từ)' }, { id: '6', word: 'pear', meaning: 'Quả  táo' },
]

describe('distractorsFor', () => {
  it('never offers the same word or the same meaning as a wrong option', () => {
    const d = distractorsFor(item('1', 'apple', 'quả táo'), pool)
    expect(d.map((p) => p.word)).toEqual(['banana', 'cherry', 'grape'])
  })
})

describe('buildQuestion', () => {
  it('no meaning → self grading', () => {
    expect(buildQuestion(item('x', 'borrow', ''), pool, seededRng(1)).kind).toBe('selfGrade')
  })
  it('new word → multiple choice with 4 distinct options including the answer', () => {
    for (let seed = 1; seed < 50; seed++) {
      const q = buildQuestion(item('1', 'apple', 'quả táo'), pool, seededRng(seed))
      expect(q.kind === 'meaningToWord' || q.kind === 'wordToMeaning').toBe(true)
      if (q.kind === 'meaningToWord' || q.kind === 'wordToMeaning') {
        expect(q.options).toHaveLength(4)
        expect(new Set(q.options).size).toBe(4)
        expect(q.options).toContain(q.answer)
      }
    }
  })
  it('later boxes sometimes ask to type the word; too few other words → always typing', () => {
    const kinds = new Set(Array.from({ length: 40 }, (_, s) => buildQuestion(item('1', 'apple', 'quả táo', 3), pool, seededRng(s)).kind))
    expect(kinds.has('typing')).toBe(true)
    expect(kinds.size).toBeGreaterThan(1)
    expect(buildQuestion(item('1', 'apple', 'quả táo'), pool.slice(0, 2), seededRng(3)).kind).toBe('typing')
  })
  it('shuffle keeps every element', () => {
    expect(shuffle([1, 2, 3, 4, 5], seededRng(9)).sort()).toEqual([1, 2, 3, 4, 5])
  })
})

describe('typed answers', () => {
  it('forgives case, spaces, curly apostrophes, a final full stop — not spelling', () => {
    expect(isTypedCorrect('  Ice   Cream ', 'ice cream')).toBe(true)
    expect(isTypedCorrect('o’clock', "o'clock")).toBe(true)
    expect(isTypedCorrect('apple.', 'apple')).toBe(true)
    expect(isTypedCorrect('aple', 'apple')).toBe(false)
    expect(isTypedCorrect('', 'apple')).toBe(false)
  })
  it('hint shows first letter and blanks, keeps spaces and hyphens', () => {
    expect(typingHint('ice cream')).toBe('i _ _   _ _ _ _ _')
    expect(typingHint('T-shirt')).toBe('T - _ _ _ _ _')
  })
})

describe('study session', () => {
  const a = item('a', 'apple', 'quả táo')
  const b = item('b', 'banana', 'quả chuối', 2)

  it('new word shows its card first, known word goes straight to the question', () => {
    let s = startSession([a, b])
    expect(s.phase).toBe('card')
    s = next(answer(showQuestion(s), true))
    expect(s.phase).toBe('question')
  })

  it('a wrong word comes back once at the end with its card; score counts first answers only', () => {
    let s = startSession([a, b])
    s = answer(showQuestion(s), false)          // a wrong → re-queued
    expect(s.steps).toHaveLength(3)
    expect(progressRatio(s)).toBeCloseTo(1 / 3)
    s = next(s)
    s = next(answer(s, true))                   // b right
    expect(s.phase).toBe('card')                // a again, card first
    s = answer(showQuestion(s), false)          // a wrong again → NOT re-queued a second time
    expect(s.steps).toHaveLength(3)
    s = next(s)
    expect(isFinished(s)).toBe(true)
    expect(summary(s)).toMatchObject({ total: 2, rightFirstTime: 1 })
    expect(summary(s).missed.map((m) => m.id)).toEqual(['a'])
  })

  it('answering in the wrong phase changes nothing', () => {
    const s = startSession([a])
    expect(answer(s, true)).toBe(s)            // still on the card
    expect(next(s)).toBe(s)
  })

  it('empty session is finished at once', () => {
    expect(isFinished(startSession([]))).toBe(true)
  })
})
