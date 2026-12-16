/**
 * "Em tự học" (đợt 13 bước 5) — pure rules, unit tested (promiseRules.test.ts), shared with the
 * app (relative imports only, no packages).
 *
 * 1. "Lời hứa": a goal the STUDENT sets, checked by the app from the answers it already keeps:
 *    - `dailyWords` every day from..to, at least `perDay` different words answered right;
 *    - `listenDay`  every word of one lesson day answered right in a listening question, by `to`.
 *    Nothing about "done" is stored, so a goal can never disagree with the answers. A day
 *    counts by when the student ANSWERED (an answer saved offline still counts for its day).
 * 2. "Bài em tự nộp": a photo or sentences the teacher did not ask for. Handed in once and
 *    then nobody changes it (evidence); the teacher looks, comments and gives a score if she wants.
 *
 * Neither gives ⭐ or boxes (owner 13/12: learning already does; more would reward easy goals).
 * The reward is the badge "🔥 giữ lời hứa N ngày".
 */
import { HOMEWORK_LIMITS, scoreProblem } from './homeworkRules.js'
import { addDays } from './srsRules.js'
import { photoStage, type PhotoStage } from './evidenceRules.js'

// ─── Goals ───────────────────────────────────────────────────────────────────

export const GOAL_KINDS = ['dailyWords', 'listenDay'] as const
export type GoalKind = (typeof GOAL_KINDS)[number]
export const PER_DAY_CHOICES = [5, 10, 15, 20, 30] as const

export const GOAL_LIMITS = {
  /** Longest goal, in days (both ends count). */
  days: 31,
  /** A daily goal may start at most this many days from today. */
  startAhead: 7,
  /** Goals still running at once, per class. */
  active: 3,
  /** Goals that ended longer ago than this leave the lists and the streak (the record keeps them 180 days). */
  windowDays: 60,
} as const

export interface GoalRule {
  kind: GoalKind
  from: string
  to: string
  /** dailyWords */
  perDay?: number | null
  /** listenDay */
  lessonDate?: string | null
  /** The day the student made it / stopped it (center time zone). */
  createdOn: string
  stoppedOn?: string | null
}

const dm = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`
const span = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1

/** "Mỗi ngày ôn 20 từ" / "Nghe & gõ hết từ buổi 12/12". */
export const goalName = (g: Pick<GoalRule, 'kind' | 'perDay' | 'lessonDate'>) =>
  g.kind === 'dailyWords' ? `Mỗi ngày ôn ${g.perDay} từ` : `Nghe & gõ hết từ buổi ${dm(g.lessonDate ?? '')}`
/** "15/12 đến 21/12" / "hẹn xong ngày 21/12". */
export const goalWhen = (g: Pick<GoalRule, 'kind' | 'from' | 'to'>) =>
  g.kind === 'listenDay' ? `hẹn xong ngày ${dm(g.to)}` : g.from === g.to ? `ngày ${dm(g.from)}` : `${dm(g.from)} đến ${dm(g.to)}`

/** Stopped the day it was made, or before it began: made by mistake, it counts for nothing. */
export const isCancelled = (g: Pick<GoalRule, 'from' | 'createdOn' | 'stoppedOn'>) => !!g.stoppedOn && (g.stoppedOn === g.createdOn || g.stoppedOn < g.from)
/** Last day that counts: a goal stopped halfway still answers for the day it was stopped. */
export const goalEnd = (g: Pick<GoalRule, 'to' | 'stoppedOn'>) => (g.stoppedOn && g.stoppedOn < g.to ? g.stoppedOn : g.to)
export const isRunning = (g: GoalRule, today: string) => !g.stoppedOn && g.to >= today

export interface NewGoal { kind: GoalKind; from?: string; to: string; perDay?: number | null; lessonDate?: string | null }
export interface GoalContext {
  today: string
  /** Words the student can study in this class (class lists + own notebook). */
  words: number
  /** listenDay: words of that lesson day the app can read aloud. */
  dayWords: number
  /** The student's other goals in this class. */
  goals: readonly GoalRule[]
}

/** Why this goal cannot be set (shown as is), or null. */
export function goalProblem(g: NewGoal, ctx: GoalContext): string | null {
  const running = ctx.goals.filter((x) => isRunning(x, ctx.today))
  if (running.length >= GOAL_LIMITS.active) return `Em đang có ${running.length} lời hứa rồi. Làm xong bớt rồi hứa tiếp nhé.`
  if (g.to < ctx.today) return 'Ngày kết thúc đã qua rồi. Em chọn từ hôm nay trở đi nhé.'
  if (g.kind === 'listenDay') {
    if (!g.lessonDate) return 'Em chọn buổi học nhé.'
    if (!ctx.dayWords) return 'Buổi này chưa có từ để nghe. Em chọn buổi khác nhé.'
    if (span(ctx.today, g.to) > GOAL_LIMITS.days) return `Hẹn xong trong ${GOAL_LIMITS.days} ngày thôi nhé.`
    if (running.some((x) => x.kind === 'listenDay' && x.lessonDate === g.lessonDate)) return `Em đã hứa nghe & gõ từ buổi ${dm(g.lessonDate)} rồi.`
    return null
  }
  const from = g.from ?? ctx.today
  if (from < ctx.today) return 'Ngày bắt đầu đã qua rồi. Em chọn từ hôm nay trở đi nhé.'
  if (from > addDays(ctx.today, GOAL_LIMITS.startAhead)) return `Bắt đầu trong ${GOAL_LIMITS.startAhead} ngày tới thôi nhé.`
  if (g.to < from) return 'Ngày kết thúc phải từ ngày bắt đầu trở đi.'
  if (span(from, g.to) > GOAL_LIMITS.days) return `Một lời hứa dài nhất ${GOAL_LIMITS.days} ngày.`
  if (!PER_DAY_CHOICES.includes(g.perDay as (typeof PER_DAY_CHOICES)[number])) return 'Em chọn số từ mỗi ngày nhé.'
  if (g.perDay! > ctx.words) return `Lớp mới có ${ctx.words} từ. Em chọn số từ nhỏ hơn nhé.`
  const clash = running.find((x) => x.kind === 'dailyWords' && x.from <= g.to && x.to >= from)
  if (clash) return `Em đang hứa "${goalName(clash)}" (${goalWhen(clash)}). Xong lời hứa đó rồi đặt lời hứa mới nhé.`
  return null
}

/** kept / missed = settled; `today` = still time; `future`. */
export type DayMark = 'kept' | 'missed' | 'today' | 'future'
export interface GoalDay { day: string; mark: DayMark; /** Words answered right that day (dailyWords). */ count: number }
export interface GoalState {
  state: 'running' | 'ended' | 'cancelled'
  days: GoalDay[]
  kept: number
  /** Days already decided (kept + missed). */
  settled: number
  /** listenDay: words done / words needed, and the day it was finished. */
  progress: { done: number; total: number; doneOn: string | null } | null
}

const stateOf = (g: GoalRule, days: GoalDay[], today: string, finished: boolean, progress: GoalState['progress']): GoalState => ({
  state: isCancelled(g) ? 'cancelled' : finished || !isRunning(g, today) ? 'ended' : 'running',
  days, progress,
  kept: days.filter((d) => d.mark === 'kept').length,
  settled: days.filter((d) => d.mark === 'kept' || d.mark === 'missed').length,
})

/** `rightPerDay`: day → different words answered right that day (in this class). */
export function dailyState(g: GoalRule, rightPerDay: ReadonlyMap<string, number>, today: string): GoalState {
  const days: GoalDay[] = []
  if (!isCancelled(g)) {
    for (let day = g.from, end = goalEnd(g); day <= end; day = addDays(day, 1)) {
      const count = rightPerDay.get(day) ?? 0
      days.push({ day, count, mark: day > today ? 'future' : count >= (g.perDay ?? 1) ? 'kept' : day === today ? 'today' : 'missed' })
    }
  }
  return stateOf(g, days, today, false, null)
}

/**
 * `needed`: the lesson day's words when the goal was made (one added later changes nothing).
 * A word the teacher deleted since is only needed if it was already done. `firstRight`: word →
 * day of its first right listening answer after the goal was made.
 */
export function listenState(g: GoalRule, needed: readonly string[], exists: ReadonlySet<string>, firstRight: ReadonlyMap<string, string>, today: string): GoalState {
  const words = needed.filter((w) => exists.has(w) || firstRight.has(w))
  const right = words.filter((w) => firstRight.has(w)).map((w) => firstRight.get(w)!).sort()
  const doneOn = words.length > 0 && right.length === words.length ? right[right.length - 1] : null
  const progress = { done: right.length, total: words.length, doneOn }
  // Nothing left to listen to (the day's words were all deleted): nobody is blamed.
  if (isCancelled(g) || !words.length) return stateOf(g, [], today, !words.length, progress)
  const end = goalEnd(g)
  const inTime = !!doneOn && doneOn <= end
  const day: GoalDay = inTime
    ? { day: doneOn, count: right.length, mark: 'kept' }
    : { day: end, count: right.length, mark: end > today ? 'future' : end === today ? 'today' : 'missed' }
  return stateOf(g, [day], today, inTime, progress)
}

export interface PromiseSummary {
  /** Days kept in a row up to now (days without a promise do not break it; today is not counted until it is kept). */
  streak: number
  kept: number
  settled: number
}

/** A day with several promises is kept only when all of them are. */
export function promiseSummary(goals: readonly Pick<GoalState, 'days'>[]): PromiseSummary {
  const byDay = new Map<string, DayMark>()
  const rank: Record<DayMark, number> = { missed: 3, today: 2, future: 2, kept: 1 }
  for (const d of goals.flatMap((g) => g.days)) {
    const cur = byDay.get(d.day)
    if (!cur || rank[d.mark] > rank[cur]) byDay.set(d.day, d.mark)
  }
  const settled = [...byDay].filter(([, m]) => m === 'kept' || m === 'missed').sort(([a], [b]) => a.localeCompare(b)).map(([, m]) => m)
  const lastMiss = settled.lastIndexOf('missed')
  return { streak: settled.length - 1 - lastMiss, kept: settled.filter((m) => m === 'kept').length, settled: settled.length }
}

/** "🔥 Giữ lời hứa 5 ngày"; '' while there is nothing in a row to show. */
export const streakText = (s: Pick<PromiseSummary, 'streak'>) => (s.streak > 0 ? `🔥 Giữ lời hứa ${s.streak} ngày` : '')

// ─── "Bài em tự nộp" ─────────────────────────────────────────────────────────

export const SELF_WORK_LIMITS = {
  title: 60,
  perDay: 3,
  /** Hand-ins the teacher has not looked at yet, per student. */
  waiting: 10,
  /** Full-size photos per class, counted apart from homework (homework never runs out because of these). */
  photosPerClass: 200,
} as const

export function selfWorkProblem(w: { title: string; text: string; photos: number }, ctx: { today: number; waiting: number }): string | null {
  if (!w.title.trim()) return 'Em ghi tên bài để cô biết đây là bài gì nhé.'
  if (w.title.trim().length > SELF_WORK_LIMITS.title) return `Tên bài tối đa ${SELF_WORK_LIMITS.title} ký tự.`
  if (!w.photos && !w.text.trim()) return 'Em chụp ảnh bài làm hoặc viết bài vào ô trước khi nộp nhé.'
  if (w.photos > HOMEWORK_LIMITS.photos) return `Mỗi bài tối đa ${HOMEWORK_LIMITS.photos} ảnh.`
  if (w.text.length > HOMEWORK_LIMITS.text) return `Bài viết dài quá (tối đa ${HOMEWORK_LIMITS.text} ký tự).`
  if (ctx.today >= SELF_WORK_LIMITS.perDay) return `Hôm nay em đã tự nộp ${ctx.today} bài rồi, giỏi quá! Mai nộp tiếp nhé.`
  if (ctx.waiting >= SELF_WORK_LIMITS.waiting) return `Cô còn ${ctx.waiting} bài của em chưa xem. Đợi cô xem rồi nộp tiếp nhé.`
  return null
}

/** The score is the teacher's choice: null = only looked / commented. */
export const reviewProblem = (score: number | null) => (score === null ? null : scoreProblem(score))

export function reviewChanged(prev: { reviewedAt?: unknown; score?: number | null; comment?: string | null }, next: { score: number | null; comment: string }): boolean {
  return !!prev.reviewedAt && ((prev.score ?? null) !== next.score || (prev.comment ?? '') !== next.comment)
}

/**
 * Photos of a self-made hand-in follow the homework rule (evidenceRules.photoStage). One the
 * teacher never opened counts from the day it was handed in, so it cannot fill the database for good.
 */
export const selfPhotoStage = (w: { submittedAt: Date | string; reviewedAt?: Date | string | null }, now: Date | number): PhotoStage =>
  photoStage({ submittedAt: w.submittedAt, gradedAt: w.reviewedAt ?? w.submittedAt }, now)
