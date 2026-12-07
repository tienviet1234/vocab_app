import { describe, expect, it } from 'vitest'
import { gradeSpeedRound, isSpeedAnswerRight, type SpeedWord } from './speedRules.js'

const words = new Map<string, SpeedWord>([
  ['w1', { id: 'w1', word: 'Ice cream', meaning: 'kem' }],
  ['w2', { id: 'w2', word: 'dog', meaning: 'con  chó' }],
])

describe('speed round grading', () => {
  it('word → meaning: same meaning, spacing and case forgiven', () => {
    expect(isSpeedAnswerRight({ kind: 'wordToMeaning', picked: 'Con chó ' }, words.get('w2')!)).toBe(true)
    expect(isSpeedAnswerRight({ kind: 'wordToMeaning', picked: 'kem' }, words.get('w2')!)).toBe(false)
  })
  it('meaning → word: same word key', () => {
    expect(isSpeedAnswerRight({ kind: 'meaningToWord', picked: 'ice  cream' }, words.get('w1')!)).toBe(true)
    expect(isSpeedAnswerRight({ kind: 'meaningToWord', picked: 'dog' }, words.get('w1')!)).toBe(false)
  })
  it('a word with no meaning is never right as word → meaning', () => {
    expect(isSpeedAnswerRight({ kind: 'wordToMeaning', picked: '' }, { word: 'x', meaning: ' ' })).toBe(false)
  })
  it('counts right answers; words gone or not visible are left out', () => {
    expect(gradeSpeedRound([
      { wordId: 'w1', kind: 'wordToMeaning', picked: 'kem' },
      { wordId: 'w2', kind: 'meaningToWord', picked: 'cat' },
      { wordId: 'gone', kind: 'meaningToWord', picked: 'x' },
      { wordId: 'w2', kind: 'meaningToWord', picked: 'DOG' },
    ], words)).toEqual({ answered: 3, correct: 2 })
  })
})
