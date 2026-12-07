import { describe, expect, it } from 'vitest'
import { seededRng, type PoolWord } from './quiz'
import { answerSpeed, canPlaySpeed, lastAnswer, playableSpeedItems, speedResult, startSpeed, timeLeft, type SpeedItem } from './speedRound'

const W = { cat: 'con mèo', dog: 'con chó', run: 'chạy', happy: 'vui', water: 'nước' }
const items: SpeedItem[] = Object.entries(W).map(([word, meaning], i) => ({ id: `w${i}`, word, meaning }))
const pool: PoolWord[] = items.map(({ id, word, meaning }) => ({ id, word, meaning }))
const rightOf = (q: { kind: string; item: SpeedItem }) => (q.kind === 'wordToMeaning' ? q.item.meaning : q.item.word)

describe('speed round', () => {
  it('needs 4 words, each with 3 other meanings for the wrong options', () => {
    expect(canPlaySpeed(items.slice(0, 3), pool)).toBe(false)
    expect(canPlaySpeed(items.slice(0, 4), pool)).toBe(true)
    // Wrong options come from the whole pool, so 4 studied words in a pool of 4 are enough…
    expect(playableSpeedItems([{ id: 'x', word: 'x', meaning: '' }, ...items], pool)).toHaveLength(5)
    // …but not when the pool has too few other meanings.
    expect(canPlaySpeed(items, pool.slice(0, 3))).toBe(false)
  })
  it('each question: 4 different options with the right one', () => {
    let s = startSpeed(items, pool, seededRng(3))
    for (let i = 0; i < 30; i++) {
      const q = s.question!
      expect(new Set(q.options).size).toBe(4)
      expect(q.options).toContain(rightOf(q))
      s = answerSpeed(s, rightOf(q), pool, seededRng(i))
    }
  })
  it('right and wrong answers, streaks; every word asked before one comes back, never twice in a row', () => {
    const rng = seededRng(7)
    let s = startSpeed(items, pool, rng)
    const asked: string[] = []
    for (let i = 0; i < 12; i++) {
      const q = s.question!
      asked.push(q.item.id)
      const right = i !== 3 && i !== 4
      s = answerSpeed(s, right ? rightOf(q) : q.options.find((o) => o !== rightOf(q))!, pool, rng)
      expect(lastAnswer(s)?.correct).toBe(right)
    }
    expect(new Set(asked.slice(0, 5)).size).toBe(5)
    for (let i = 1; i < asked.length; i++) expect(asked[i]).not.toBe(asked[i - 1])
    const r = speedResult(s)
    expect(r).toMatchObject({ answered: 12, correct: 10, bestStreak: 7 })
    expect(r.missed.map((m) => m.id).sort()).toEqual([asked[3], asked[4]].sort())
  })
  it('time left never goes below zero', () => {
    expect(timeLeft(1000, 1000)).toEqual({ ms: 60_000, seconds: 60, ratio: 1 })
    expect(timeLeft(1000, 60_500).seconds).toBe(1)
    expect(timeLeft(1000, 99_000)).toEqual({ ms: 0, seconds: 0, ratio: 0 })
  })
})
