import { describe, expect, it } from 'vitest'
import { buildMonitoring, type MDay, type MPair, type MProgress, type MWord } from './monitoringRules.js'

const today = '2026-12-03'
const students = [
  { id: 'an', name: 'An', username: 'an.a' },
  { id: 'binh', name: 'Bình', username: 'binh.b' },
  { id: 'chi', name: 'Chi', username: 'chi.c' },
]
const w = (id: string, date: string, extra: Partial<MWord> = {}): MWord =>
  ({ id, date, scope: 'class', kind: 'lesson', word: id, meaning: `nghĩa ${id}`, ...extra })
const words: MWord[] = [
  w('cat', '2026-12-01'), w('dog', '2026-12-01'),
  w('sun', '2026-12-03'),
  w('fish', '2026-12-01', { scope: 'student', studentId: 'an', kind: 'notMemorized' }),
  w('lend', '2026-12-03', { scope: 'student', studentId: 'binh', kind: 'notUnderstood' }),
  w('future', '2026-12-10'), // a lesson prepared in advance: not a column yet
]
const pair = (studentId: string, wordId: string, answers: number, correct: number, lastDay: string): MPair => ({ studentId, wordId, answers, correct, lastDay })
const pairs: MPair[] = [
  pair('an', 'cat', 2, 1, '2026-12-01'), pair('an', 'dog', 1, 1, '2026-12-01'), pair('an', 'fish', 1, 1, '2026-12-01'),
  pair('an', 'sun', 1, 1, '2026-12-03'),
  pair('binh', 'cat', 3, 0, '2026-11-28'), pair('binh', 'dog', 2, 1, '2026-11-28'),
]
const progress: MProgress[] = [
  { studentId: 'an', wordId: 'cat', box: 4, dueDate: '2026-12-20' },
  { studentId: 'an', wordId: 'dog', box: 4, dueDate: '2026-12-20' },
  { studentId: 'an', wordId: 'fish', box: 4, dueDate: '2026-12-20' },
  { studentId: 'an', wordId: 'sun', box: 1, dueDate: '2026-12-03' },
  { studentId: 'binh', wordId: 'cat', box: 1, dueDate: '2026-11-29' },
]
const days: MDay[] = [
  { studentId: 'an', day: '2026-12-01', answers: 4, correct: 3, ms: 120_000 },
  { studentId: 'an', day: '2026-12-03', answers: 1, correct: 1, ms: 30_000 },
  { studentId: 'binh', day: '2026-11-28', answers: 5, correct: 1, ms: 90_000 },
  { studentId: 'binh', day: '2026-11-10', answers: 9, correct: 9, ms: 999_000 }, // outside a 14-day range
]

const m = buildMonitoring({ today, rangeDays: 14, students, words, progress, pairs, days })
const row = (id: string) => m.students.find((s) => s.id === id)!

describe('buildMonitoring', () => {
  it('columns are past/today lesson days with a teacher list, newest first', () => {
    expect(m.lessonDays).toEqual([{ date: '2026-12-03', classWords: 1 }, { date: '2026-12-01', classWords: 2 }])
    expect(m.from).toBe('2026-11-20')
  })

  it('cell status: mastered / done / partial / none, counting the student’s own notebook words', () => {
    expect(row('an').cells).toEqual([
      { date: '2026-12-03', total: 1, answered: 1, correct: 1, mastered: 0, status: 'done' },
      { date: '2026-12-01', total: 3, answered: 3, correct: 3, mastered: 3, status: 'mastered' },
    ])
    expect(row('binh').cells.map((c) => c.status)).toEqual(['none', 'partial'])
    expect(row('binh').cells[0].total).toBe(2) // sun + own notebook word "lend"
    expect(row('chi').cells.map((c) => c.status)).toEqual(['none', 'none'])
  })

  it('activity: last study day, nudge after 3 days or never, range-only time and accuracy', () => {
    expect(row('an')).toMatchObject({ lastStudiedDay: today, daysSinceStudy: 0, needsNudge: false, studyDaysInRange: 2, minutesInRange: 3, answersInRange: 5, accuracyInRange: 0.8 })
    expect(row('binh')).toMatchObject({ lastStudiedDay: '2026-11-28', daysSinceStudy: 5, needsNudge: true, studyDaysInRange: 1, answersInRange: 5 })
    expect(row('chi')).toMatchObject({ lastStudiedDay: null, needsNudge: true, accuracyInRange: null, minutesInRange: 0 })
  })

  it('words: mastered / learning / due now, notebook by kind; future lessons count as words but not as columns', () => {
    expect(row('an')).toMatchObject({ totalWords: 5, mastered: 3, learning: 1, dueNow: 1 })
    expect(row('an').notebook).toEqual({ assigned: 0, notMemorized: 1, notUnderstood: 0 })
    expect(row('binh')).toMatchObject({ mastered: 0, learning: 1, dueNow: 1 })
    expect(row('binh').notebook.notUnderstood).toBe(1)
  })

  it('hard words: teacher words with ≥ 3 answers, highest wrong rate first, notebooks excluded', () => {
    expect(m.hardWords.map((h) => [h.word, h.answers, h.wrong, h.studentsWrong])).toEqual([
      ['cat', 5, 4, 2], // 80 % wrong
      ['dog', 3, 1, 1], // 33 % wrong
    ])
    // sun: only 1 answer → not enough to call it hard; fish/lend: notebook words → never listed.
  })

  it('summary', () => {
    expect(m.summary).toEqual({ students: 3, studiedToday: 1, needNudge: 2, accuracyInRange: 0.5, masteredShare: 3 / 14 })
  })

  it('a removed student’s data is not counted (only listed students)', () => {
    const only = buildMonitoring({ today, rangeDays: 14, students: students.slice(0, 1), words, progress, pairs, days })
    expect(only.summary.accuracyInRange).toBe(0.8)
    expect(only.hardWords).toEqual([])
  })
})
