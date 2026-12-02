/**
 * One study session as a pure state machine (tested in studySession.test.ts).
 *
 * Each word: new words show a flashcard first, then one question. A word answered
 * wrong comes back ONCE at the end of the session (with the card shown again), so
 * the student leaves having seen the right answer twice. Only the FIRST answer
 * per word counts for the end-of-session score.
 */
import type { StudyItem } from './quiz'

export interface Step {
  item: StudyItem
  /** Show the flashcard before the question. */
  card: boolean
  /** This is the second try after a mistake. */
  retry: boolean
}

export interface SessionState {
  steps: Step[]
  index: number
  /** 'card' = flashcard visible, 'question' = answering, 'feedback' = answer shown. */
  phase: 'card' | 'question' | 'feedback'
  lastCorrect: boolean | null
  /** First answer per word id. */
  firstAnswers: Record<string, boolean>
}

const isNew = (item: StudyItem) => !item.progress || item.progress.box === 0

export function startSession(items: StudyItem[]): SessionState {
  const steps = items.map((item) => ({ item, card: isNew(item), retry: false }))
  return { steps, index: 0, phase: steps[0]?.card ? 'card' : 'question', lastCorrect: null, firstAnswers: {} }
}

export const currentStep = (s: SessionState): Step | undefined => s.steps[s.index]
export const isFinished = (s: SessionState) => s.index >= s.steps.length

/** "Tiếp" on the flashcard. */
export function showQuestion(s: SessionState): SessionState {
  return s.phase === 'card' ? { ...s, phase: 'question' } : s
}

export function answer(s: SessionState, correct: boolean): SessionState {
  const step = currentStep(s)
  if (!step || s.phase !== 'question') return s
  const firstAnswers = step.item.id in s.firstAnswers ? s.firstAnswers : { ...s.firstAnswers, [step.item.id]: correct }
  const steps = !correct && !step.retry ? [...s.steps, { item: step.item, card: true, retry: true }] : s.steps
  return { ...s, steps, phase: 'feedback', lastCorrect: correct, firstAnswers }
}

/** "Tiếp" after the feedback. */
export function next(s: SessionState): SessionState {
  if (s.phase !== 'feedback') return s
  const index = s.index + 1
  return { ...s, index, phase: s.steps[index]?.card ? 'card' : 'question', lastCorrect: null }
}

export interface SessionSummary { total: number; rightFirstTime: number; missed: StudyItem[] }

export function summary(s: SessionState): SessionSummary {
  const unique = new Map(s.steps.map((st) => [st.item.id, st.item]))
  const missed = [...unique.values()].filter((it) => s.firstAnswers[it.id] === false)
  return { total: unique.size, rightFirstTime: Object.values(s.firstAnswers).filter(Boolean).length, missed }
}

/** Progress bar: answered steps / all steps (grows when a wrong word is re-queued). */
export function progressRatio(s: SessionState): number {
  if (!s.steps.length) return 1
  const done = s.index + (s.phase === 'feedback' ? 1 : 0)
  return Math.min(1, done / s.steps.length)
}
