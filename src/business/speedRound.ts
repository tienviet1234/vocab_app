/**
 * One "⚡ Ôn nhanh 60 giây" round as a pure state machine (speedRound.test.ts).
 * Answers are checked with the SAME rule the server grades with (isSpeedAnswerRight);
 * the clock lives in the page (the round ends when the time is up).
 */
import { distractorsFor, OPTION_COUNT, shuffle, type PoolWord, type Rng, type StudyItem } from './quiz'
import { isSpeedAnswerRight, SPEED_ROUND, type SpeedKind } from '../../server/src/utils/speedRules'

export type SpeedItem = Pick<StudyItem, 'id' | 'word' | 'meaning' | 'ipaUS' | 'ipaUK' | 'pos'>
export interface SpeedQuestion { item: SpeedItem; kind: SpeedKind; options: string[]; answer: string }
export interface SpeedAnswer { item: SpeedItem; kind: SpeedKind; picked: string; correct: boolean }
export interface SpeedState {
  /** Words in the order they are asked; shuffled again when all have been asked. */
  order: SpeedItem[]
  at: number
  question: SpeedQuestion | null
  answers: SpeedAnswer[]
  streak: number
  bestStreak: number
}

const asStudy = (w: SpeedItem): StudyItem => ({ ...w, example: '', date: '', progress: null })

/** Words that can be asked: each needs 3 other meanings for the wrong options. */
export function playableSpeedItems(items: readonly SpeedItem[], pool: PoolWord[]): SpeedItem[] {
  return items.filter((w) => w.meaning.trim() && distractorsFor(asStudy(w), pool).length >= OPTION_COUNT - 1)
}
export const canPlaySpeed = (items: readonly SpeedItem[], pool: PoolWord[]) => playableSpeedItems(items, pool).length >= SPEED_ROUND.minWords

function question(item: SpeedItem, pool: PoolWord[], rng: Rng): SpeedQuestion {
  const wrong = shuffle(distractorsFor(asStudy(item), pool), rng).slice(0, OPTION_COUNT - 1)
  if (rng() < 0.5) {
    return { item, kind: 'wordToMeaning', answer: item.meaning, options: shuffle([item.meaning, ...wrong.map((w) => w.meaning)], rng) }
  }
  return { item, kind: 'meaningToWord', answer: item.word, options: shuffle([item.word, ...wrong.map((w) => w.word)], rng) }
}

export function startSpeed(items: readonly SpeedItem[], pool: PoolWord[], rng: Rng): SpeedState {
  const order = shuffle(playableSpeedItems(items, pool), rng)
  return { order, at: 0, question: order[0] ? question(order[0], pool, rng) : null, answers: [], streak: 0, bestStreak: 0 }
}

/** Pick an option: recorded, and the next word comes at once (no "Tiếp" in a timed game). */
export function answerSpeed(s: SpeedState, picked: string, pool: PoolWord[], rng: Rng): SpeedState {
  const q = s.question
  if (!q || s.answers.length >= SPEED_ROUND.maxAnswers) return s
  const correct = isSpeedAnswerRight({ kind: q.kind, picked }, q.item)
  const streak = correct ? s.streak + 1 : 0
  let order = s.order
  let at = s.at + 1
  if (at >= order.length) {
    // All words asked: shuffle again, never the same word twice in a row.
    order = shuffle(s.order, rng)
    if (order.length > 1 && order[0].id === q.item.id) order = [...order.slice(1), order[0]]
    at = 0
  }
  return {
    order, at, question: question(order[at], pool, rng),
    answers: [...s.answers, { item: q.item, kind: q.kind, picked, correct }],
    streak, bestStreak: Math.max(s.bestStreak, streak),
  }
}

export const lastAnswer = (s: SpeedState): SpeedAnswer | null => s.answers[s.answers.length - 1] ?? null

export interface SpeedResult { answered: number; correct: number; bestStreak: number; missed: SpeedItem[] }

export function speedResult(s: SpeedState): SpeedResult {
  const missed = new Map<string, SpeedItem>()
  for (const a of s.answers) if (!a.correct) missed.set(a.item.id, a.item)
  return { answered: s.answers.length, correct: s.answers.filter((a) => a.correct).length, bestStreak: s.bestStreak, missed: [...missed.values()] }
}

/** Seconds left, whole and never negative (the bar uses the exact ratio). */
export function timeLeft(startedAt: number, now: number, seconds: number = SPEED_ROUND.seconds): { ms: number; seconds: number; ratio: number } {
  const ms = Math.max(0, startedAt + seconds * 1000 - now)
  return { ms, seconds: Math.ceil(ms / 1000), ratio: ms / (seconds * 1000) }
}
