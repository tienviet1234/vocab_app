/**
 * Spaced repetition — pure rules, unit tested (srsRules.test.ts), used by the
 * server (single source of truth for scheduling) and by the frontend for labels.
 *
 * Leitner boxes 0..5 per (student, word). Box 0 = never answered.
 *   correct → one box up, next review after BOX_INTERVAL_DAYS[newBox] days
 *   wrong   → back to box 1, review again tomorrow
 * Only the FIRST correct answer of a calendar day moves a word up: answering the
 * same word ten times in one sitting must not take it from "new" to "mastered".
 * A wrong answer always counts (it is real evidence the word is not known).
 *
 * All dates are local calendar days "YYYY-MM-DD" in the center's time zone.
 */

export const BOX_INTERVAL_DAYS = [0, 1, 3, 7, 14, 30] as const
export const MAX_BOX = 5
/** From this box on, a word counts as "đã thuộc". Reached at the earliest after 1+3+7 days. */
export const MASTERED_BOX = 4
export const CENTER_TIME_ZONE = 'Asia/Ho_Chi_Minh'

export interface Progress {
  box: number
  /** Next review day. */
  dueDate: string
  reviews: number
  correct: number
  wrong: number
  lastReviewDate: string
}

export type WordStatus = 'new' | 'learning' | 'mastered'

/** Today's date in the center's time zone (the server runs in UTC). */
export function dayInZone(now: Date, timeZone = CENTER_TIME_ZONE): string {
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
}

export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d + days))
  return dt.toISOString().slice(0, 10)
}

export function nextProgress(prev: Progress | null, correct: boolean, today: string): Progress {
  const base: Progress = prev ?? { box: 0, dueDate: today, reviews: 0, correct: 0, wrong: 0, lastReviewDate: '' }
  const counts = {
    reviews: base.reviews + 1,
    correct: base.correct + (correct ? 1 : 0),
    wrong: base.wrong + (correct ? 0 : 1),
    lastReviewDate: today,
  }
  if (!correct) return { ...counts, box: 1, dueDate: addDays(today, 1) }
  // Already answered today (right or wrong): a later correct answer does not move it up.
  if (base.lastReviewDate === today) return { ...counts, box: base.box, dueDate: base.dueDate }
  const box = Math.min(base.box + 1, MAX_BOX)
  return { ...counts, box, dueDate: addDays(today, BOX_INTERVAL_DAYS[box]) }
}

export function statusOf(p: Pick<Progress, 'box'> | null | undefined): WordStatus {
  if (!p || p.box === 0) return 'new'
  return p.box >= MASTERED_BOX ? 'mastered' : 'learning'
}

export function isDue(p: Pick<Progress, 'dueDate'> | null | undefined, today: string): boolean {
  return !!p && p.dueDate <= today
}

export interface QueueWord {
  id: string
  /** Lesson day the word belongs to. */
  date: string
  createdAt: string | Date
}

export const QUEUE_LIMITS = { review: 20, newPerSession: 10, day: 60, difficult: 20 } as const

/** "Từ khó": answered wrong at least this many times… */
export const DIFFICULT_MIN_WRONG = 2

/**
 * A word the student keeps getting wrong: wrong at least twice, wrong in at least a
 * third of the answers, and not mastered. Answering it right again and again brings
 * the share of mistakes down, so the word leaves the list by itself.
 */
export function isDifficult(p: Pick<Progress, 'box' | 'wrong' | 'reviews'> | null | undefined): boolean {
  return !!p && p.box < MASTERED_BOX && p.wrong >= DIFFICULT_MIN_WRONG && p.wrong * 3 >= p.reviews
}

/**
 * Which words to study, in order.
 * - `day` mode (study one lesson day): every word of that day — words being
 *   learned first, then new, then mastered.
 * - `words` mode (study one of the student's own groups): those words, same order
 *   as a day; words of any day.
 * - `review` mode ("Ôn tập hôm nay"): words due today (most overdue first, lowest
 *   box first), then a few new words from the most recent lessons.
 * - `difficult` mode ("Luyện từ khó"): difficult words, most mistakes first.
 */
export function buildQueue<W extends QueueWord>(
  words: W[], progress: Map<string, Progress>, today: string,
  mode: { kind: 'day'; date: string } | { kind: 'words'; ids: readonly string[] } | { kind: 'review' } | { kind: 'difficult' },
): W[] {
  const byCreated = (a: W, b: W) => String(a.createdAt).localeCompare(String(b.createdAt))
  if (mode.kind === 'difficult') {
    return words
      .filter((w) => isDifficult(progress.get(w.id)))
      .sort((a, b) => {
        const pa = progress.get(a.id)!
        const pb = progress.get(b.id)!
        return pb.wrong - pa.wrong || pa.box - pb.box || byCreated(a, b)
      })
      .slice(0, QUEUE_LIMITS.difficult)
  }
  if (mode.kind === 'day' || mode.kind === 'words') {
    const rank = (w: W) => ({ learning: 0, new: 1, mastered: 2 })[statusOf(progress.get(w.id))]
    const ids = mode.kind === 'words' ? new Set(mode.ids) : null
    return words
      .filter((w) => (ids ? ids.has(w.id) : w.date === (mode as { date: string }).date))
      .sort((a, b) => rank(a) - rank(b) || byCreated(a, b))
      .slice(0, QUEUE_LIMITS.day)
  }
  const due = words
    .filter((w) => isDue(progress.get(w.id), today) && progress.get(w.id)!.box > 0)
    .sort((a, b) => {
      const pa = progress.get(a.id)!
      const pb = progress.get(b.id)!
      return pa.dueDate.localeCompare(pb.dueDate) || pa.box - pb.box || byCreated(a, b)
    })
    .slice(0, QUEUE_LIMITS.review)
  const fresh = words
    .filter((w) => statusOf(progress.get(w.id)) === 'new' && w.date <= today)
    .sort((a, b) => b.date.localeCompare(a.date) || byCreated(a, b))
    .slice(0, Math.min(QUEUE_LIMITS.newPerSession, QUEUE_LIMITS.review + QUEUE_LIMITS.newPerSession - due.length))
  return [...due, ...fresh]
}

export interface ProgressSummary {
  total: number
  new: number
  learning: number
  mastered: number
  dueToday: number
  difficult: number
}

export function summarize(wordIds: string[], progress: Map<string, Progress>, today: string): ProgressSummary {
  const s: ProgressSummary = { total: wordIds.length, new: 0, learning: 0, mastered: 0, dueToday: 0, difficult: 0 }
  for (const id of wordIds) {
    const p = progress.get(id)
    s[statusOf(p)] += 1
    if (p && p.box > 0 && isDue(p, today)) s.dueToday += 1
    if (isDifficult(p)) s.difficult += 1
  }
  return s
}
