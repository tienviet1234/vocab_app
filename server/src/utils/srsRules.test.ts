import { describe, expect, it } from 'vitest'
import {
  addDays, buildQueue, dayInZone, isDifficult, isDue, MASTERED_BOX, nextProgress, statusOf, summarize, type Progress,
} from './srsRules.js'

describe('dates', () => {
  it('today is the Vietnam calendar day even when UTC is still yesterday', () => {
    // 2026-11-27 18:30 UTC = 2026-11-28 01:30 in Vietnam.
    expect(dayInZone(new Date(Date.UTC(2026, 10, 27, 18, 30)))).toBe('2026-11-28')
  })
  it('addDays crosses months, leap days and years', () => {
    expect(addDays('2026-11-30', 1)).toBe('2026-12-01')
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29')
    expect(addDays('2026-12-25', 7)).toBe('2027-01-01')
  })
})

describe('nextProgress', () => {
  it('correct answers climb 1 → 3 → 7 → 14 → 30 days on different days', () => {
    let p = nextProgress(null, true, '2026-12-01')
    expect(p).toMatchObject({ box: 1, dueDate: '2026-12-02', reviews: 1, correct: 1 })
    p = nextProgress(p, true, '2026-12-02')
    expect(p).toMatchObject({ box: 2, dueDate: '2026-12-05' })
    p = nextProgress(p, true, '2026-12-05')
    expect(p).toMatchObject({ box: 3, dueDate: '2026-12-12' })
    p = nextProgress(p, true, '2026-12-12')
    expect(p).toMatchObject({ box: 4, dueDate: '2026-12-26' })
    expect(statusOf(p)).toBe('mastered')
    p = nextProgress(p, true, '2026-12-26')
    expect(p).toMatchObject({ box: 5, dueDate: '2027-01-25' })
    p = nextProgress(p, true, '2027-01-25')
    expect(p.box).toBe(5)
  })

  it('answering again the same day does not move a word up (no cramming to mastered)', () => {
    let p = nextProgress(null, true, '2026-12-01')
    for (let i = 0; i < 10; i++) p = nextProgress(p, true, '2026-12-01')
    expect(p).toMatchObject({ box: 1, dueDate: '2026-12-02', reviews: 11, correct: 11 })
  })

  it('a wrong answer always drops to box 1, due tomorrow — even after a correct one today', () => {
    let p: Progress = { box: 4, dueDate: '2026-12-10', reviews: 6, correct: 6, wrong: 0, lastReviewDate: '2026-11-26' }
    p = nextProgress(p, false, '2026-12-10')
    expect(p).toMatchObject({ box: 1, dueDate: '2026-12-11', wrong: 1 })
    const q = nextProgress(nextProgress(null, true, '2026-12-01'), false, '2026-12-01')
    expect(q).toMatchObject({ box: 1, dueDate: '2026-12-02' })
  })

  it('wrong then right on the same day stays in box 1 (right after a miss is not proof)', () => {
    const p = nextProgress(nextProgress(null, false, '2026-12-01'), true, '2026-12-01')
    expect(p).toMatchObject({ box: 1, dueDate: '2026-12-02', correct: 1, wrong: 1 })
  })

  it('mastered needs at least 4 separate days', () => {
    expect(MASTERED_BOX).toBe(4)
    let p = nextProgress(null, true, '2026-12-01')
    p = nextProgress(p, true, '2026-12-02')
    p = nextProgress(p, true, '2026-12-05')
    expect(statusOf(p)).toBe('learning')
  })
})

describe('buildQueue', () => {
  const w = (id: string, date: string, createdAt = '2026-11-01T00:00:00Z') => ({ id, date, createdAt })
  const prog = (box: number, dueDate: string): Progress => ({ box, dueDate, reviews: 1, correct: 1, wrong: 0, lastReviewDate: '2026-11-20' })
  const words = [
    w('a', '2026-11-28', '2026-11-28T01:00:00Z'), w('b', '2026-11-28', '2026-11-28T02:00:00Z'),
    w('c', '2026-11-28', '2026-11-28T03:00:00Z'), w('d', '2026-11-25'), w('e', '2026-11-20'), w('f', '2026-12-05'),
  ]
  const progress = new Map<string, Progress>([
    ['a', prog(5, '2027-01-01')], // mastered, not due
    ['b', prog(2, '2026-11-30')], // learning, due
    ['d', prog(1, '2026-11-29')], // learning, more overdue
  ])

  it('day mode: learning first, then new, then mastered', () => {
    expect(buildQueue(words, progress, '2026-11-30', { kind: 'day', date: '2026-11-28' }).map((x) => x.id)).toEqual(['b', 'c', 'a'])
  })
  it('words mode (a student group): those words of ANY day, same order as a day; unknown ids ignored', () => {
    expect(buildQueue(words, progress, '2026-11-30', { kind: 'words', ids: ['a', 'd', 'e', 'gone'] }).map((x) => x.id)).toEqual(['d', 'e', 'a'])
    expect(buildQueue(words, progress, '2026-11-30', { kind: 'words', ids: [] })).toEqual([])
  })
  it('review mode: overdue first, then new words of recent lessons (not future lessons)', () => {
    expect(buildQueue(words, progress, '2026-11-30', { kind: 'review' }).map((x) => x.id)).toEqual(['d', 'b', 'c', 'e'])
  })
  it('review mode caps new words per session', () => {
    const many = Array.from({ length: 30 }, (_, i) => w(`n${i}`, '2026-11-28'))
    expect(buildQueue(many, new Map(), '2026-11-30', { kind: 'review' })).toHaveLength(10)
  })
})

describe('summarize / isDue', () => {
  it('counts statuses and due words', () => {
    const progress = new Map<string, Progress>([
      ['a', { box: 4, dueDate: '2026-12-30', reviews: 4, correct: 4, wrong: 0, lastReviewDate: '2026-11-30' }],
      ['b', { box: 1, dueDate: '2026-11-30', reviews: 1, correct: 0, wrong: 1, lastReviewDate: '2026-11-29' }],
    ])
    expect(summarize(['a', 'b', 'c'], progress, '2026-11-30')).toEqual({ total: 3, new: 1, learning: 1, mastered: 1, dueToday: 1, difficult: 0 })
    expect(isDue(null, '2026-11-30')).toBe(false)
  })
})

describe('difficult words', () => {
  const p = (box: number, reviews: number, wrong: number): Progress => ({ box, dueDate: '2026-12-01', reviews, correct: reviews - wrong, wrong, lastReviewDate: '2026-11-30' })
  it('wrong twice or more, at least a third of the answers, not mastered', () => {
    expect(isDifficult(null)).toBe(false)
    expect(isDifficult(p(1, 1, 1))).toBe(false) // one slip is not "difficult"
    expect(isDifficult(p(1, 2, 2))).toBe(true)
    expect(isDifficult(p(2, 6, 2))).toBe(true) // 2 of 6 = a third
    expect(isDifficult(p(3, 7, 2))).toBe(false) // answered right often since: leaves the list
    expect(isDifficult(p(MASTERED_BOX, 3, 2))).toBe(false) // mastered after all
  })
  it('difficult mode: most mistakes first, then lowest box; counted in the summary', () => {
    const words = [
      { id: 'a', date: '2026-11-01', createdAt: '1' }, { id: 'b', date: '2026-11-02', createdAt: '2' },
      { id: 'c', date: '2026-11-03', createdAt: '3' }, { id: 'd', date: '2026-11-04', createdAt: '4' },
    ]
    const progress = new Map<string, Progress>([['a', p(2, 4, 2)], ['b', p(1, 5, 4)], ['c', p(1, 4, 2)], ['d', p(3, 9, 1)]])
    expect(buildQueue(words, progress, '2026-12-01', { kind: 'difficult' }).map((w) => w.id)).toEqual(['b', 'c', 'a'])
    expect(summarize(['a', 'b', 'c', 'd'], progress, '2026-12-01').difficult).toBe(3)
  })
})
