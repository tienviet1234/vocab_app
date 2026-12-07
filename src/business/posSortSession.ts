/**
 * One round of "Xếp loại từ" on the device — pure, unit tested (posSortSession.test.ts).
 * Grading uses the SAME function as the server (gradeSort) so the child sees the
 * result at once, even offline; the server grades again and that result is what the
 * teacher sees. A word sorted wrong comes back once at the end for practice; only
 * the FIRST answer of each word in a round is sent to the server.
 */
import { gradeSort, type SortableWord } from '../../server/src/utils/posSortRules'
import type { PosCode } from '../../server/src/utils/dictionaryRules'

export interface SortItem extends SortableWord {
  id: string
  date: string
  word: string
  meaning: string
  ipaUS: string
  ipaUK: string
  pos: PosCode[]
}

export interface SortStep { item: SortItem; retry: boolean }
export interface SortResult { chosen: PosCode; correct: boolean; expected: PosCode[] }

export interface SortState {
  steps: SortStep[]
  index: number
  phase: 'question' | 'feedback'
  last: SortResult | null
  /** First answer of each word in this round (what the server records). */
  firstAnswers: Record<string, SortResult>
  /** Words correctly placed in each box so far — the boxes "fill up" on screen. */
  placed: Partial<Record<PosCode, number>>
}

export function startSort(items: SortItem[]): SortState {
  return { steps: items.map((item) => ({ item, retry: false })), index: 0, phase: 'question', last: null, firstAnswers: {}, placed: {} }
}

export const currentSortStep = (s: SortState): SortStep | undefined => s.steps[s.index]
export const isSortFinished = (s: SortState) => s.index >= s.steps.length
export const sortProgress = (s: SortState) => (s.steps.length ? Math.min(s.index, s.steps.length) / s.steps.length : 1)

/**
 * The child picked a box. Returns the new state and whether this answer must be sent
 * to the server (first try of the word in this round). Ignored outside a question.
 */
export function answerSort(s: SortState, chosen: PosCode, boxes: readonly PosCode[]): { state: SortState; send: boolean } {
  const step = currentSortStep(s)
  if (!step || s.phase !== 'question') return { state: s, send: false }
  const result: SortResult = { chosen, ...gradeSort(step.item.pos, boxes, chosen) }
  const send = !step.retry
  const steps = !result.correct && !step.retry ? [...s.steps, { item: step.item, retry: true }] : s.steps
  return {
    send,
    state: {
      ...s,
      steps,
      phase: 'feedback',
      last: result,
      firstAnswers: send ? { ...s.firstAnswers, [step.item.id]: result } : s.firstAnswers,
      placed: result.correct ? { ...s.placed, [chosen]: (s.placed[chosen] ?? 0) + 1 } : s.placed,
    },
  }
}

/** "Tiếp" after the feedback. */
export function nextSort(s: SortState): SortState {
  return s.phase === 'feedback' ? { ...s, index: s.index + 1, phase: 'question', last: null } : s
}

export interface SortSummary {
  total: number
  rightFirstTime: number
  /** Words wrong on the first try, in round order, with what was picked. */
  mistakes: { item: SortItem; chosen: PosCode; expected: PosCode[] }[]
}

export function sortSummary(s: SortState): SortSummary {
  const firsts = s.steps.filter((st) => !st.retry)
  const mistakes = firsts
    .filter((st) => s.firstAnswers[st.item.id] && !s.firstAnswers[st.item.id].correct)
    .map((st) => ({ item: st.item, chosen: s.firstAnswers[st.item.id].chosen, expected: s.firstAnswers[st.item.id].expected }))
  return { total: firsts.length, rightFirstTime: firsts.filter((st) => s.firstAnswers[st.item.id]?.correct).length, mistakes }
}
