/**
 * "⚡ Ôn nhanh 60 giây" — a timed multiple-choice game on words the student has
 * already studied. Pure, unit tested (speedRules.test.ts); shared with the client:
 * no package imports.
 *
 * - The SERVER grades every answer again (word ↔ meaning of the word id), so a score
 *   cannot be made up on the device.
 * - Rounds do NOT move words between Leitner boxes: a slip made in a hurry must not
 *   send a mastered word back to box 1. They are kept for the student's best score
 *   (and later for points).
 */
import { vocabKey } from './vocabRules.js'

export const SPEED_ROUND = {
  seconds: 60,
  /** Studied words needed to play (each needs 3 other meanings as wrong options). */
  minWords: 4,
  /** More answers than this in 60 seconds is not a real round. */
  maxAnswers: 120,
  /** Words sent to the device for one round. */
  itemsMax: 200,
} as const

export type SpeedKind = 'wordToMeaning' | 'meaningToWord'
export const SPEED_KINDS: readonly SpeedKind[] = ['wordToMeaning', 'meaningToWord']

/** Same meaning, ignoring case, spacing and Unicode form. */
export const meaningKey = (m: string) => m.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase()

export interface SpeedAnswerIn { wordId: string; kind: SpeedKind; picked: string }
export interface SpeedWord { id: string; word: string; meaning: string }

/** Right = the picked option is the word's meaning (word → meaning) or the word itself (meaning → word). */
export function isSpeedAnswerRight(a: Pick<SpeedAnswerIn, 'kind' | 'picked'>, w: Pick<SpeedWord, 'word' | 'meaning'>): boolean {
  return a.kind === 'wordToMeaning'
    ? !!w.meaning.trim() && meaningKey(a.picked) === meaningKey(w.meaning)
    : vocabKey(a.picked) === vocabKey(w.word)
}

/**
 * Grade a round. Answers about words that are no longer there (deleted during the
 * round) or that the student cannot see are left out, not counted wrong.
 */
export interface SpeedItemResult { word: string; meaning: string; kind: string; picked: string; correct: boolean }
export function gradeSpeedRound(answers: readonly SpeedAnswerIn[], words: ReadonlyMap<string, SpeedWord>): { answered: number; correct: number; items: SpeedItemResult[] } {
  let answered = 0
  let correct = 0
  const items: SpeedItemResult[] = []
  for (const a of answers) {
    const w = words.get(a.wordId)
    if (!w) continue
    answered += 1
    const right = isSpeedAnswerRight(a, w)
    if (right) correct += 1
    // Kept as evidence: the word as it was, what was picked (cut like a review's `given`).
    items.push({ word: w.word, meaning: w.meaning, kind: a.kind, picked: a.picked.replace(/\s+/g, ' ').trim().slice(0, 120), correct: right })
  }
  return { answered, correct, items }
}
