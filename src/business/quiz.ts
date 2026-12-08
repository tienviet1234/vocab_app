/**
 * Question building + answer checking for study sessions. Pure functions with an
 * injectable random source, unit tested (quiz.test.ts).
 */
import { vocabKey } from '../../server/src/utils/vocabRules'
import type { Progress } from '../../server/src/utils/srsRules'
import type { PosCode } from '../../server/src/utils/dictionaryRules'
import { canBeHeard } from './speech'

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
  /** Picture set by the teacher (phase 10): an emoji and/or an uploaded picture's address. */
  emoji?: string
  imageUrl?: string
}
export interface PoolWord { id: string; word: string; meaning: string; emoji?: string }

export type GradedKind = 'meaningToWord' | 'wordToMeaning' | 'typing' | 'selfGrade' | 'listenChoose' | 'listenType' | 'pictureChoose'
export type Question =
  | { kind: 'meaningToWord'; item: StudyItem; options: string[]; answer: string }
  | { kind: 'wordToMeaning'; item: StudyItem; options: string[]; answer: string }
  | { kind: 'typing'; item: StudyItem }
  | { kind: 'selfGrade'; item: StudyItem }
  /** Hear the word, pick its meaning. */
  | { kind: 'listenChoose'; item: StudyItem; options: string[]; answer: string }
  /** Hear the word, type it. */
  | { kind: 'listenType'; item: StudyItem }
  /** "👀 Nhìn hình chọn từ": see the word's picture, pick the English word. */
  | { kind: 'pictureChoose'; item: StudyItem; options: string[]; answer: string }

/**
 * Listening questions: `off` (no English voice on the device, or the student cannot
 * listen right now), `mix` (some questions of words already met), `only` ("🎧 Nghe & gõ").
 */
export type ListenMode = 'off' | 'mix' | 'only'
/** Share of listening questions in a normal session, for words already met. */
export const LISTEN_MIX_SHARE = 0.3

/** Share of picture questions for words that have a picture (and a meaning). */
export const PICTURE_SHARE = 0.35

export const hasPicture = (item: Pick<StudyItem, 'emoji' | 'imageUrl'>) => !!(item.imageUrl || item.emoji)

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
 * Listening (opts.listen): `only` → always a listening question; `mix` → about 30 % of
 * the words already met (box ≥ 1). The random numbers drawn without listening are the
 * same as before listening existed.
 * Pictures (phase 10): a word with a picture is asked "👀 Nhìn hình chọn từ" about 35 % of
 * the time — always when it has no meaning (better than grading oneself). Random numbers
 * are drawn for this ONLY for words that have a picture, so sessions without pictures
 * run exactly as before.
 */
export function buildQuestion(item: StudyItem, pool: PoolWord[], rng: Rng, opts: { retry?: boolean; listen?: ListenMode } = {}): Question {
  const box = item.progress?.box ?? 0
  const listen = opts.listen ?? 'off'
  if (listen !== 'off' && canBeHeard(item.word) && (listen === 'only' || (box >= 1 && rng() < LISTEN_MIX_SHARE))) {
    return listeningQuestion(item, pool, rng, box, !!opts.retry)
  }
  if (hasPicture(item) && (!item.meaning.trim() || rng() < PICTURE_SHARE)) {
    const picture = pictureQuestion(item, pool, rng)
    if (picture) return picture
  }
  if (!item.meaning.trim()) return { kind: 'selfGrade', item }
  const wrongOptions = shuffle(distractorsFor(item, pool), rng).slice(0, OPTION_COUNT - 1)
  const canChoose = wrongOptions.length === OPTION_COUNT - 1
  const wantTyping = (box >= 2 || opts.retry) && rng() < 0.5
  if (!canChoose || wantTyping) return { kind: 'typing', item }
  if (rng() < 0.5) {
    return { kind: 'meaningToWord', item, answer: item.word, options: shuffle([item.word, ...wrongOptions.map((w) => w.word)], rng) }
  }
  return { kind: 'wordToMeaning', item, answer: item.meaning, options: shuffle([item.meaning, ...wrongOptions.map((w) => w.meaning)], rng) }
}

/**
 * Picture → pick the word among 4. Wrong options: other words with another meaning AND
 * another emoji (two words drawn as 🐱 would both be right). null = not enough of them.
 */
function pictureQuestion(item: StudyItem, pool: PoolWord[], rng: Rng): Question | null {
  const others = distractorsFor(item, pool).filter((p) => !item.emoji || p.emoji !== item.emoji)
  const wrong = shuffle(others, rng).slice(0, OPTION_COUNT - 1)
  if (wrong.length < OPTION_COUNT - 1) return null
  return { kind: 'pictureChoose', item, answer: item.word, options: shuffle([item.word, ...wrong.map((w) => w.word)], rng) }
}

/** Hear → pick the meaning (easier, new words) or hear → type the word (box 2+, second tries). */
function listeningQuestion(item: StudyItem, pool: PoolWord[], rng: Rng, box: number, retry: boolean): Question {
  // No meaning to choose from: typing what was heard still works.
  if (!item.meaning.trim()) return { kind: 'listenType', item }
  const wrongOptions = shuffle(distractorsFor(item, pool), rng).slice(0, OPTION_COUNT - 1)
  if (wrongOptions.length < OPTION_COUNT - 1 || ((box >= 2 || retry) && rng() < 0.5)) return { kind: 'listenType', item }
  return { kind: 'listenChoose', item, answer: item.meaning, options: shuffle([item.meaning, ...wrongOptions.map((w) => w.meaning)], rng) }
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
