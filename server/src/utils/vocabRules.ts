/**
 * Vocabulary by lesson day — pure rules, unit tested (vocabRules.test.ts) and
 * imported directly by the frontend (same duplicate key / limits on both sides).
 *
 * A word belongs to ONE class + ONE lesson day (`date`, YYYY-MM-DD local time).
 * Two kinds of list per day:
 * - class list (`scope: 'class'`, kind 'lesson'): the day's words, entered by the teacher;
 * - a student's notebook (`scope: 'student'`): words the teacher asked them to
 *   compile, words they did not know at the oral check, words they did not
 *   understand in that day's homework. Entered by the student, or by the teacher
 *   for that student.
 */

import { IPA_MAX, cleanIpa, cleanPosList, ipaBody, type PosCode } from './dictionaryRules.js'

export const VOCAB_KINDS = ['lesson', 'assigned', 'notMemorized', 'notUnderstood'] as const
export type VocabKind = (typeof VOCAB_KINDS)[number]
export type StudentVocabKind = Exclude<VocabKind, 'lesson'>
export const STUDENT_VOCAB_KINDS: readonly StudentVocabKind[] = ['assigned', 'notMemorized', 'notUnderstood']
export type VocabScope = 'class' | 'student'

export const VOCAB_LIMITS = { word: 100, meaning: 300, example: 500, perRequest: 200 } as const

export interface VocabItemInput {
  word: string
  meaning?: string
  example?: string
  /** Pronunciation / part of speech. Absent = not given → the server fills it from the
   *  dictionary; '' / [] = given as empty (the teacher cleared it) → kept empty. */
  ipaUS?: string
  ipaUK?: string
  pos?: readonly string[]
}

/** What gets stored for the optional pronunciation / part-of-speech fields that were given. */
export function cleanWordDetails(item: Pick<VocabItemInput, 'ipaUS' | 'ipaUK' | 'pos'>): { ipaUS?: string; ipaUK?: string; pos?: PosCode[] } {
  return {
    ...(item.ipaUS !== undefined ? { ipaUS: cleanIpa(item.ipaUS) } : {}),
    ...(item.ipaUK !== undefined ? { ipaUK: cleanIpa(item.ipaUK) } : {}),
    ...(item.pos !== undefined ? { pos: cleanPosList(item.pos) } : {}),
  }
}

/** Same spelling as typed, with spaces tidied (what gets stored). */
export function cleanWord(word: string): string {
  return word.normalize('NFC').trim().replace(/\s+/g, ' ')
}

/** Duplicate key: case/spacing-insensitive, so "Apple " and "apple" are one word. */
export function vocabKey(word: string): string {
  return cleanWord(word).toLowerCase()
}

/** Typed answer vs the word: ignores case, extra spaces, curly quotes and a final full stop — not spelling. */
export function normalizeTyped(s: string): string {
  return s
    .normalize('NFC')
    .replace(/[‘’ʼ`´]/g, "'")
    .replace(/[“”]/g, '"')
    .trim()
    .replace(/[.!?]+$/, '')
    .replace(/\s+/g, ' ')
    .toLowerCase()
}

export function isTypedCorrect(input: string, word: string): boolean {
  return normalizeTyped(input) !== '' && normalizeTyped(input) === normalizeTyped(word)
}

export function isValidLessonDate(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false
  const [y, m, d] = date.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d))
  return y >= 2000 && dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d
}

/** Class lists are always 'lesson'; a notebook never is. */
export function kindFitsScope(kind: VocabKind, scope: VocabScope): boolean {
  return scope === 'class' ? kind === 'lesson' : kind !== 'lesson'
}

/** null = OK, otherwise why this item cannot be saved. */
export function itemProblem(item: VocabItemInput): string | null {
  const word = cleanWord(item.word)
  if (!word) return 'Thiếu từ.'
  if (word.length > VOCAB_LIMITS.word) return `Từ dài quá ${VOCAB_LIMITS.word} ký tự.`
  if ((item.meaning ?? '').trim().length > VOCAB_LIMITS.meaning) return `Nghĩa dài quá ${VOCAB_LIMITS.meaning} ký tự.`
  if ((item.example ?? '').trim().length > VOCAB_LIMITS.example) return `Câu ví dụ dài quá ${VOCAB_LIMITS.example} ký tự.`
  for (const ipa of [item.ipaUS, item.ipaUK]) if (ipa && ipaBody(ipa).length > IPA_MAX) return `Phiên âm dài quá ${IPA_MAX} ký tự.`
  return null
}

export interface VocabInsertPlan {
  toInsert: ({ word: string; meaning: string; example: string } & ReturnType<typeof cleanWordDetails>)[]
  /** Not inserted, with the reason — reported back, nothing silently dropped. */
  skipped: { word: string; reason: 'duplicate' | 'invalid' }[]
}

/**
 * Which incoming items go into ONE list (the class list of a day, or one
 * student's notebook of a day). Skips invalid items, words already in the list,
 * and repeats inside the same request (first one wins).
 */
export function planVocabInsert(existingWords: string[], incoming: VocabItemInput[]): VocabInsertPlan {
  const seen = new Set(existingWords.map(vocabKey))
  const plan: VocabInsertPlan = { toInsert: [], skipped: [] }
  for (const item of incoming) {
    const word = cleanWord(item.word)
    if (itemProblem(item)) {
      plan.skipped.push({ word: word || item.word, reason: 'invalid' })
      continue
    }
    const key = vocabKey(word)
    if (seen.has(key)) {
      plan.skipped.push({ word, reason: 'duplicate' })
      continue
    }
    seen.add(key)
    plan.toInsert.push({ word, meaning: (item.meaning ?? '').trim(), example: (item.example ?? '').trim(), ...cleanWordDetails(item) })
  }
  return plan
}

export interface VocabActor {
  role: 'teacher' | 'student'
  userId: string
  /** The class's teacher. */
  teachesClass: boolean
  /** Listed in Class.studentIds. */
  inClass: boolean
}

/**
 * Who may add/edit/delete words in a list. `owner` = notebook owner for student
 * lists; `createdBy` = who added an EXISTING word (omit when adding new words).
 * A word the teacher put into a student's notebook (e.g. not memorised at the oral
 * check) is read-only for the student — otherwise it could quietly disappear from
 * what the teacher monitors.
 */
export function canWriteVocab(actor: VocabActor, scope: VocabScope, owner?: string, createdBy?: string): boolean {
  if (actor.role === 'teacher') return actor.teachesClass
  const ownNotebook = scope === 'student' && actor.inClass && !!owner && owner === actor.userId
  return ownNotebook && (createdBy === undefined || createdBy === actor.userId)
}

/** Who may read a class's vocabulary: its teacher, or a student of the class (own notebook only). */
export function readableOwner(actor: VocabActor, requestedStudent?: string): { allowed: boolean; owner?: string } {
  if (actor.role === 'teacher') return { allowed: actor.teachesClass, owner: requestedStudent }
  return { allowed: actor.inClass, owner: actor.userId }
}
