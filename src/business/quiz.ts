/**
 * Question building + answer checking for study sessions. Pure functions with an
 * injectable random source, unit tested (quiz.test.ts).
 */
import { vocabKey } from '../../server/src/utils/vocabRules'
import type { Progress } from '../../server/src/utils/srsRules'
import type { PosCode } from '../../server/src/utils/dictionaryRules'

export interface StudyItem {
  id: string
  word: string
  meaning: string
  example: string
  date: string
  progress: Progress | null
  /** Pronunciation without slashes ('' = none) and parts of speech; may be absent on old data. */
  ipaUS?: string
  ipaUK?: string
  pos?: PosCode[]
}
export interface PoolWord { id: string; word: string; meaning: string }

export type GradedKind = 'meaningToWord' | 'wordToMeaning' | 'typing' | 'selfGrade'
export type Question =
  | { kind: 'meaningToWord'; item: StudyItem; options: string[]; answer: string }
  | { kind: 'wordToMeaning'; item: StudyItem; options: string[]; answer: string }
  | { kind: 'typing'; item: StudyItem }
  | { kind: 'selfGrade'; item: StudyItem }

export type Rng = () => number

/** Deterministic random numbers for tests (mulberry32). */
export function seededRng(seed: number): Rng {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function shuffle<T>(items: T[], rng: Rng): T[] {
  const a = [...items]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

const meaningKey = (m: string) => m.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase()

/** Other words usable as wrong options: different word AND different meaning. */
export function distractorsFor(item: StudyItem, pool: PoolWord[]): PoolWord[] {
  const seenWords = new Set([vocabKey(item.word)])
  const seenMeanings = new Set([meaningKey(item.meaning)])
  const out: PoolWord[] = []
  for (const p of pool) {
    if (!p.meaning.trim()) continue
    const wk = vocabKey(p.word)
    const mk = meaningKey(p.meaning)
    if (seenWords.has(wk) || seenMeanings.has(mk)) continue
    seenWords.add(wk)
    seenMeanings.add(mk)
    out.push(p)
  }
  return out
}

export const OPTION_COUNT = 4

/**
 * Pick the question for a word:
 * - no meaning → the student grades themselves (nothing to check against);
 * - new / early words → multiple choice (recognising is easier than recalling);
 * - from box 2 on, or a second try after a mistake → typing the word half the time;
 * - not enough other words for 4 options → typing.
 */
export function buildQuestion(item: StudyItem, pool: PoolWord[], rng: Rng, opts: { retry?: boolean } = {}): Question {
  if (!item.meaning.trim()) return { kind: 'selfGrade', item }
  const box = item.progress?.box ?? 0
  const wrongOptions = shuffle(distractorsFor(item, pool), rng).slice(0, OPTION_COUNT - 1)
  const canChoose = wrongOptions.length === OPTION_COUNT - 1
  const wantTyping = (box >= 2 || opts.retry) && rng() < 0.5
  if (!canChoose || wantTyping) return { kind: 'typing', item }
  if (rng() < 0.5) {
    return { kind: 'meaningToWord', item, answer: item.word, options: shuffle([item.word, ...wrongOptions.map((w) => w.word)], rng) }
  }
  return { kind: 'wordToMeaning', item, answer: item.meaning, options: shuffle([item.meaning, ...wrongOptions.map((w) => w.meaning)], rng) }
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

/** Hint for typing: first letter + one underscore per remaining letter ("e _ _ _ _ _ _ _"), spaces kept. */
export function typingHint(word: string): string {
  return [...word].map((ch, i) => (i === 0 || !/\p{L}/u.test(ch) ? ch : '_')).join(' ')
}
