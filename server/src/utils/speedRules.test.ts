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
    ], words)).toMatchObject({ answered: 3, correct: 2 })
  })
  it('keeps every graded answer as evidence: the word as it was, what was picked (13/12)', () => {
    const { items } = gradeSpeedRound([
      { wordId: 'w1', kind: 'wordToMeaning', picked: '  kem \n' },
      { wordId: 'gone', kind: 'meaningToWord', picked: 'x' },
      { wordId: 'w2', kind: 'meaningToWord', picked: 'cat' },
    ], words)
    expect(items).toEqual([
      { word: words.get('w1')!.word, meaning: words.get('w1')!.meaning, kind: 'wordToMeaning', picked: 'kem', correct: true },
      { word: words.get('w2')!.word, meaning: words.get('w2')!.meaning, kind: 'meaningToWord', picked: 'cat', correct: false },
    ])
  })
})
