/**
 * Teacher monitoring — pure computation from pre-aggregated data, unit tested
 * (monitoringRules.test.ts). The controller only gathers rows; every number the
 * teacher sees is derived here, so it can be checked without a database.
 *
 * Definitions (shared with the student side):
 * - "done" for a lesson day = every word of that day (teacher list + the student's
 *   own notebook) answered correctly at least once — the same rule that pays a
 *   blind box (rewardRules.dayCompleted).
 * - "mastered" = Leitner box ≥ MASTERED_BOX (srsRules).
 * - A student "needs a nudge" after INACTIVE_DAYS days without any answer.
 */
import { addDays, MASTERED_BOX } from './srsRules.js'
import { STUDENT_VOCAB_KINDS, type StudentVocabKind, type VocabKind } from './vocabRules.js'

export const INACTIVE_DAYS = 3
export const HARD_WORD_MIN_ANSWERS = 3
export const HARD_WORDS_LIMIT = 10
export const GRID_DAYS_LIMIT = 10

export interface MStudent { id: string; name: string; username: string }
export interface MWord { id: string; date: string; scope: 'class' | 'student'; studentId?: string; kind: VocabKind; word: string; meaning: string }
export interface MProgress { studentId: string; wordId: string; box: number; dueDate: string }
/** All-time answers per (student, word). */
export interface MPair { studentId: string; wordId: string; answers: number; correct: number; lastDay: string }
/** Answers per (student, day) inside the chosen range. */
export interface MDay { studentId: string; day: string; answers: number; correct: number; ms: number }

export type CellStatus = 'none' | 'partial' | 'done' | 'mastered'
export interface GridCell { date: string; total: number; answered: number; correct: number; mastered: number; status: CellStatus }

export interface StudentRow {
  id: string
  name: string
  username: string
  lastStudiedDay: string | null
  daysSinceStudy: number | null
  needsNudge: boolean
  studyDaysInRange: number
  minutesInRange: number
  answersInRange: number
  accuracyInRange: number | null
  totalWords: number
  mastered: number
  learning: number
  dueNow: number
  notebook: Record<StudentVocabKind, number>
  cells: GridCell[]
}

export interface HardWord { wordId: string; word: string; meaning: string; date: string; answers: number; wrong: number; wrongRate: number; studentsWrong: number }

export interface Monitoring {
  today: string
  from: string
  lessonDays: { date: string; classWords: number }[]
  students: StudentRow[]
  hardWords: HardWord[]
  summary: { students: number; studiedToday: number; needNudge: number; accuracyInRange: number | null; masteredShare: number | null }
}

const daysBetween = (a: string, b: string) =>
  Math.round((Date.UTC(+b.slice(0, 4), +b.slice(5, 7) - 1, +b.slice(8, 10)) - Date.UTC(+a.slice(0, 4), +a.slice(5, 7) - 1, +a.slice(8, 10))) / 86_400_000)

const ratio = (num: number, den: number) => (den > 0 ? num / den : null)

export function buildMonitoring(input: {
  today: string
  rangeDays: number
  students: MStudent[]
  words: MWord[]
  progress: MProgress[]
  pairs: MPair[]
  days: MDay[]
}): Monitoring {
  const { today, rangeDays, students, words } = input
  const from = addDays(today, -(rangeDays - 1))
  const pairKey = (s: string, w: string) => `${s}|${w}`
  const pairs = new Map(input.pairs.map((p) => [pairKey(p.studentId, p.wordId), p]))
  const boxes = new Map(input.progress.map((p) => [pairKey(p.studentId, p.wordId), p]))

  const classWords = words.filter((w) => w.scope === 'class')
  const lessonDays = [...new Set(classWords.map((w) => w.date))]
    .filter((d) => d <= today)
    .sort((a, b) => b.localeCompare(a))
    .slice(0, GRID_DAYS_LIMIT)
    .map((date) => ({ date, classWords: classWords.filter((w) => w.date === date).length }))

  const studentRows: StudentRow[] = students.map((s) => {
    const mine = words.filter((w) => w.scope === 'class' || w.studentId === s.id)
    const myPairs = mine.map((w) => pairs.get(pairKey(s.id, w.id))).filter((p): p is MPair => !!p)
    const lastStudiedDay = myPairs.reduce<string | null>((max, p) => (!max || p.lastDay > max ? p.lastDay : max), null)
    const daysSinceStudy = lastStudiedDay ? daysBetween(lastStudiedDay, today) : null
    const inRange = input.days.filter((d) => d.studentId === s.id && d.day >= from && d.day <= today)
    const answersInRange = inRange.reduce((n, d) => n + d.answers, 0)
    const correctInRange = inRange.reduce((n, d) => n + d.correct, 0)

    let mastered = 0
    let learning = 0
    let dueNow = 0
    for (const w of mine) {
      const p = boxes.get(pairKey(s.id, w.id))
      if (!p || p.box === 0) continue
      if (p.box >= MASTERED_BOX) mastered += 1
      else learning += 1
      if (p.dueDate <= today) dueNow += 1
    }

    const notebook = Object.fromEntries(STUDENT_VOCAB_KINDS.map((k) => [k, 0])) as Record<StudentVocabKind, number>
    for (const w of mine) if (w.scope === 'student') notebook[w.kind as StudentVocabKind] += 1

    const cells = lessonDays.map(({ date }): GridCell => {
      const dayWords = mine.filter((w) => w.date === date)
      let answered = 0
      let correct = 0
      let masteredDay = 0
      for (const w of dayWords) {
        const p = pairs.get(pairKey(s.id, w.id))
        if (p && p.answers > 0) answered += 1
        if (p && p.correct > 0) correct += 1
        if ((boxes.get(pairKey(s.id, w.id))?.box ?? 0) >= MASTERED_BOX) masteredDay += 1
      }
      const total = dayWords.length
      const status: CellStatus = answered === 0 ? 'none'
        : masteredDay === total ? 'mastered'
          : correct === total ? 'done'
            : 'partial'
      return { date, total, answered, correct, mastered: masteredDay, status }
    })

    return {
      id: s.id, name: s.name, username: s.username,
      lastStudiedDay, daysSinceStudy,
      needsNudge: daysSinceStudy === null || daysSinceStudy >= INACTIVE_DAYS,
      studyDaysInRange: new Set(inRange.filter((d) => d.answers > 0).map((d) => d.day)).size,
      minutesInRange: Math.round(inRange.reduce((n, d) => n + d.ms, 0) / 60_000),
      answersInRange,
      accuracyInRange: ratio(correctInRange, answersInRange),
      totalWords: mine.length, mastered, learning, dueNow, notebook, cells,
    }
  })

  // Hard words: teacher-list words only (notebooks are personal), enough answers to mean something.
  const hardWords: HardWord[] = classWords.map((w) => {
    let answers = 0
    let correct = 0
    let studentsWrong = 0
    for (const s of students) {
      const p = pairs.get(pairKey(s.id, w.id))
      if (!p) continue
      answers += p.answers
      correct += p.correct
      if (p.answers > p.correct) studentsWrong += 1
    }
    const wrong = answers - correct
    return { wordId: w.id, word: w.word, meaning: w.meaning, date: w.date, answers, wrong, wrongRate: answers ? wrong / answers : 0, studentsWrong }
  })
    .filter((h) => h.answers >= HARD_WORD_MIN_ANSWERS && h.wrong > 0)
    .sort((a, b) => b.wrongRate - a.wrongRate || b.wrong - a.wrong || a.word.localeCompare(b.word))
    .slice(0, HARD_WORDS_LIMIT)

  const totalAnswers = studentRows.reduce((n, r) => n + r.answersInRange, 0)
  const totalCorrect = input.days.filter((d) => d.day >= from && d.day <= today && students.some((s) => s.id === d.studentId)).reduce((n, d) => n + d.correct, 0)
  const totalWords = studentRows.reduce((n, r) => n + r.totalWords, 0)
  return {
    today, from, lessonDays,
    students: studentRows.sort((a, b) => a.name.localeCompare(b.name, 'vi')),
    hardWords,
    summary: {
      students: students.length,
      studiedToday: studentRows.filter((r) => r.lastStudiedDay === today).length,
      needNudge: studentRows.filter((r) => r.needsNudge).length,
      accuracyInRange: ratio(totalCorrect, totalAnswers),
      masteredShare: ratio(studentRows.reduce((n, r) => n + r.mastered, 0), totalWords),
    },
  }
}
