/**
 * "Xếp loại từ" — students sort words into part-of-speech boxes the teacher chose for
 * the class. Graded by the SERVER (the device uses the same function only for instant
 * feedback). Pure, unit tested (posSortRules.test.ts); shared with the client: no
 * package imports.
 *
 * - A word counts only if one of its parts of speech is a box of the class; a word
 *   with no part of speech, or only other ones (e.g. an adverb when the boxes are
 *   noun/verb/adjective), is left out.
 * - A word with several parts of speech in the boxes ("water": noun + verb) is right
 *   in ANY of them.
 */
import { POS_CODES, type PosCode } from './dictionaryRules.js'

export const DEFAULT_POS_BOXES: readonly PosCode[] = ['noun', 'verb', 'adjective']
export const POS_BOXES_LIMITS = { min: 2, max: 4 } as const
/** Words in one round — a child's attention span, not a server limit. */
export const SORT_ROUND_MAX = 30
/** Report: most-confused words of the class. */
export const CONFUSED_WORDS_LIMIT = 10

/** Boxes a teacher picked: known codes, each once, in the order picked; null = not 2–4 boxes. */
export function cleanPosBoxes(list: readonly string[]): PosCode[] | null {
  const out: PosCode[] = []
  for (const p of list) {
    if ((POS_CODES as readonly string[]).includes(p) && !out.includes(p as PosCode)) out.push(p as PosCode)
  }
  return out.length >= POS_BOXES_LIMITS.min && out.length <= POS_BOXES_LIMITS.max ? out : null
}

/** The class's boxes; classes made before this feature (or with a broken value) get the default. */
export function posBoxesOf(cls: { posBoxes?: readonly string[] | null }): PosCode[] {
  return cleanPosBoxes(cls.posBoxes ?? []) ?? [...DEFAULT_POS_BOXES]
}

/** Boxes this word belongs in, main part of speech first. Empty = not in the exercise. */
export function expectedBoxes(pos: readonly string[] | undefined, boxes: readonly PosCode[]): PosCode[] {
  return (pos ?? []).filter((p): p is PosCode => boxes.includes(p as PosCode))
}

export const isSortable = (pos: readonly string[] | undefined, boxes: readonly PosCode[]) => expectedBoxes(pos, boxes).length > 0

export function gradeSort(pos: readonly string[] | undefined, boxes: readonly PosCode[], chosen: string): { correct: boolean; expected: PosCode[] } {
  const expected = expectedBoxes(pos, boxes)
  return { correct: expected.includes(chosen as PosCode), expected }
}

export interface SortableWord { id: string; date: string; pos?: readonly string[]; createdAt?: unknown }

/**
 * Words of one round. `day`: that lesson day's sortable words in the order they were
 * added. `mistakes`: words the student last sorted wrong (given most recent first).
 */
export function sortRound<W extends SortableWord>(
  words: W[], boxes: readonly PosCode[], mode: { kind: 'day'; date: string } | { kind: 'mistakes'; wrongIds: readonly string[] },
): W[] {
  const sortable = words.filter((w) => isSortable(w.pos, boxes))
  if (mode.kind === 'day') {
    return sortable
      .filter((w) => w.date === mode.date)
      // Words pasted together share createdAt: the id (insert order) keeps the order fixed.
      .sort((a, b) => String(a.createdAt ?? '').localeCompare(String(b.createdAt ?? '')) || a.id.localeCompare(b.id))
      .slice(0, SORT_ROUND_MAX)
  }
  const byId = new Map(sortable.map((w) => [w.id, w]))
  return mode.wrongIds.map((id) => byId.get(id)).filter((w): w is W => !!w).slice(0, SORT_ROUND_MAX)
}

export interface SortAnswerLite { wordId: string; correct: boolean; at: string }

/** Words whose LATEST answer was wrong, most recent first ("Luyện lại từ em hay xếp sai"). */
export function wordsStillWrong(answers: readonly SortAnswerLite[]): string[] {
  const latest = new Map<string, SortAnswerLite>()
  for (const a of answers) {
    const prev = latest.get(a.wordId)
    if (!prev || a.at > prev.at) latest.set(a.wordId, a)
  }
  return [...latest.values()].filter((a) => !a.correct).sort((a, b) => b.at.localeCompare(a.at)).map((a) => a.wordId)
}

// ─── Teacher report ──────────────────────────────────────────────────────────

export interface SortStudent { id: string; name: string; username: string }
export interface SortAnswer {
  studentId: string
  wordId: string
  /** The word as it was when answered (still readable if the word is deleted later). */
  word: string
  chosen: PosCode
  expected: PosCode[]
  correct: boolean
  /** Day answered (center time zone), YYYY-MM-DD. */
  day: string
  /** ISO time — orders answers of the same day. */
  at: string
}

export interface StudentMistake {
  wordId: string
  word: string
  /** Boxes the student wrongly picked for this word, each once, latest first. */
  chosen: PosCode[]
  expected: PosCode[]
  wrongCount: number
  /** The student's latest answer for the word is right — mistake fixed. */
  fixed: boolean
  lastDay: string
}
export interface SortStudentRow {
  id: string; name: string; username: string
  answers: number; correct: number
  /** 0–100, null when no answers. */
  accuracy: number | null
  lastDay: string | null
  stillWrong: number
  mistakes: StudentMistake[]
}
export interface ConfusedWord {
  wordId: string; word: string; expected: PosCode[]
  answers: number; wrong: number; studentsWrong: number
  /** Box most often picked by mistake (ties: the first box of the class). */
  commonWrongChoice: PosCode | null
}
export interface SortReport {
  rangeDays: number
  from: string
  boxes: PosCode[]
  totals: { answers: number; correct: number }
  students: SortStudentRow[]
  confusedWords: ConfusedWord[]
}

const accuracyOf = (correct: number, answers: number) => (answers ? Math.round((correct / answers) * 100) : null)

/**
 * The class's sorting results over the last `rangeDays` days (today included). Only
 * students CURRENTLY in the class are listed (`students`); answers of others are ignored.
 */
export function buildPosSortReport(input: {
  today: string; from: string; rangeDays: number; boxes: PosCode[]; students: SortStudent[]; answers: SortAnswer[]
}): SortReport {
  const current = new Set(input.students.map((s) => s.id))
  const answers = input.answers
    .filter((a) => current.has(a.studentId) && a.day >= input.from && a.day <= input.today)
    .sort((a, b) => a.at.localeCompare(b.at))

  const students: SortStudentRow[] = input.students.map((s) => {
    const mine = answers.filter((a) => a.studentId === s.id)
    const byWord = new Map<string, SortAnswer[]>()
    for (const a of mine) byWord.set(a.wordId, [...(byWord.get(a.wordId) ?? []), a])
    const mistakes: StudentMistake[] = []
    for (const [wordId, list] of byWord) {
      const wrong = list.filter((a) => !a.correct)
      if (!wrong.length) continue
      const last = list[list.length - 1]
      const chosen: PosCode[] = []
      for (const a of [...wrong].reverse()) if (!chosen.includes(a.chosen)) chosen.push(a.chosen)
      mistakes.push({ wordId, word: last.word, chosen, expected: last.expected, wrongCount: wrong.length, fixed: last.correct, lastDay: last.day })
    }
    // Not yet fixed first, then the most recent.
    mistakes.sort((a, b) => Number(a.fixed) - Number(b.fixed) || b.lastDay.localeCompare(a.lastDay) || a.word.localeCompare(b.word))
    const correct = mine.filter((a) => a.correct).length
    return {
      ...s, answers: mine.length, correct, accuracy: accuracyOf(correct, mine.length),
      lastDay: mine.length ? mine[mine.length - 1].day : null,
      stillWrong: mistakes.filter((m) => !m.fixed).length,
      mistakes,
    }
  })

  const byWord = new Map<string, SortAnswer[]>()
  for (const a of answers) byWord.set(a.wordId, [...(byWord.get(a.wordId) ?? []), a])
  const confusedWords: ConfusedWord[] = []
  for (const [wordId, list] of byWord) {
    const wrong = list.filter((a) => !a.correct)
    if (!wrong.length) continue
    const counts = new Map<PosCode, number>()
    for (const a of wrong) counts.set(a.chosen, (counts.get(a.chosen) ?? 0) + 1)
    const order = [...input.boxes, ...counts.keys()]
    const commonWrongChoice = [...counts.entries()].sort((a, b) => b[1] - a[1] || order.indexOf(a[0]) - order.indexOf(b[0]))[0]?.[0] ?? null
    const last = list[list.length - 1]
    confusedWords.push({
      wordId, word: last.word, expected: last.expected, answers: list.length, wrong: wrong.length,
      studentsWrong: new Set(wrong.map((a) => a.studentId)).size, commonWrongChoice,
    })
  }
  confusedWords.sort((a, b) => b.studentsWrong - a.studentsWrong || b.wrong - a.wrong || a.word.localeCompare(b.word))

  return {
    rangeDays: input.rangeDays,
    from: input.from,
    boxes: input.boxes,
    totals: { answers: answers.length, correct: answers.filter((a) => a.correct).length },
    students,
    confusedWords: confusedWords.slice(0, CONFUSED_WORDS_LIMIT),
  }
}
