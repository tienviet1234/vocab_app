/**
 * Homework (phase 11) — pure rules, unit tested (homeworkRules.test.ts) and imported by
 * the frontend, so it must import nothing (scripts/checkSharedImports.mjs).
 *
 * An assignment belongs to ONE class + ONE lesson day and has a due time. Kinds:
 * - worked out from the answers the server already keeps (nothing to hand in; work done
 *   BEFORE the teacher assigned it counts too — owner's choice 09/12):
 *   `learnDay`  every word of the day's class list answered right at least once,
 *   `sortDay`   "Xếp loại từ" of the day: at least `goal` % of its sortable words sorted right,
 *   `speed`     a "⚡ Ôn nhanh 60 giây" round with at least `goal` right answers, from the lesson day on,
 *   `listenDay` every word of the day (that can be read aloud) answered right in a LISTENING question;
 * - handed in by the student, graded by the teacher (0–10 + comment):
 *   `photo`     1–3 photos of the workbook (shrunk on the device; deleted 60 days after grading),
 *   `sentences` text typed in the app.
 * Late work is accepted and marked late. Done on time: +20 ⭐ (pointsRules.ts).
 * Several pieces can be given as ONE "bài nhiều phần" (same `setId`): the student sees one
 * assignment, done when every part is, +20 ⭐ once, one score (homeworkUnits / unitStatus).
 * Every rule below that counts assignments counts such a set once.
 * No voice recordings (children's voices) — on purpose.
 */

export const HOMEWORK_KINDS = ['learnDay', 'sortDay', 'speed', 'listenDay', 'photo', 'sentences'] as const
export type HomeworkKind = (typeof HOMEWORK_KINDS)[number]
export const AUTO_KINDS: readonly HomeworkKind[] = ['learnDay', 'sortDay', 'speed', 'listenDay']
export const isAutoKind = (k: HomeworkKind) => AUTO_KINDS.includes(k)
/** Kinds that need the lesson day's word list. */
export const DAY_WORD_KINDS: readonly HomeworkKind[] = ['learnDay', 'sortDay', 'listenDay']

export const HOMEWORK_LIMITS = {
  /** Short name of one piece of homework ("Bài 3 tr.12") — the board column header. */
  title: 40,
  /** Pieces given in one go ("giỏ bài"). */
  perBundle: 8,
  /** Pieces one lesson day can hold (the board stays readable). */
  perDay: 12,
  instructions: 1000,
  text: 3000,
  photos: 3,
  /** Largest photo kept (the device aims at ~150 KB). */
  photoMaxBytes: 300 * 1024,
  /** Photos of hand-ins kept per class at once (the free database holds 512 MB). */
  photosPerClass: 1000,
  scoreMax: 10,
  comment: 1000,
} as const

/**
 * Workbook photos are shrunk ON THE DEVICE (lib/imageShrink.ts): the first try at or under
 * the target is kept; otherwise the smallest try under `photoMaxBytes`. Text on a workbook
 * page stays readable at 1280 px.
 */
export const PHOTO_TARGET_BYTES = 150 * 1024
export const PHOTO_SHRINK_STEPS: readonly { side: number; quality: number }[] = [
  { side: 1280, quality: 0.72 },
  { side: 1280, quality: 0.6 },
  { side: 1024, quality: 0.6 },
  { side: 1024, quality: 0.5 },
  { side: 800, quality: 0.5 },
]

/** Goal of the kinds that have one, with its allowed range and default. */
export const GOALS: Partial<Record<HomeworkKind, { min: number; max: number; default: number; unit: string }>> = {
  sortDay: { min: 50, max: 100, default: 80, unit: '%' },
  speed: { min: 1, max: 60, default: 10, unit: 'câu đúng' },
}

export function goalProblem(kind: HomeworkKind, goal: number | undefined | null): string | null {
  const g = GOALS[kind]
  if (!g) return null
  if (goal == null) return null
  if (!Number.isInteger(goal) || goal < g.min || goal > g.max) return `Mục tiêu phải từ ${g.min} đến ${g.max} ${g.unit}.`
  return null
}
export const goalOf = (kind: HomeworkKind, goal: number | undefined | null) => goal ?? GOALS[kind]?.default ?? null

// ─── Giving several pieces at once ("giỏ bài") ───────────────────────────────

/**
 * One piece of a bundle. Several `photo` / `sentences` pieces can go to the same lesson
 * day (each with its own instructions — "Bài 3 tr.12" and "Bài 5 tr.14"); an app-detected
 * kind only once per day (it is about the day's words, two would be the same work).
 */
export interface BundleItem { kind: HomeworkKind; goal?: number | null; title?: string | null; instructions?: string | null }
export interface BundleDay {
  /** Kinds the day already has. */
  given: readonly HomeworkKind[]
  /** Class words of the day, and how many of them can be sorted into the class's boxes. */
  dayWords: number
  sortableWords: number
}

/**
 * "Bài nhiều phần" (owner 12/12): the pieces of a bundle given as ONE assignment. The student
 * sees one card and it is done only when every part is; +20 ⭐ once; at most one part is
 * handed in, so the teacher gives one score for the whole thing.
 */
export interface BundleSet { title?: string | null }
export const SET_MIN_PARTS = 2
export const SET_HAND_IN_PARTS = 1

/** First problem of the bundle (Vietnamese, shown as is), or null — nothing is given unless every piece is fine. */
export function bundleProblem(items: readonly BundleItem[], day: BundleDay, set?: BundleSet | null): string | null {
  if (!items.length) return 'Chọn ít nhất 1 bài để giao.'
  if (items.length > HOMEWORK_LIMITS.perBundle) return `Mỗi lần giao tối đa ${HOMEWORK_LIMITS.perBundle} bài.`
  if (day.given.length + items.length > HOMEWORK_LIMITS.perDay) {
    return `Mỗi buổi tối đa ${HOMEWORK_LIMITS.perDay} bài — buổi này đã có ${day.given.length} bài.`
  }
  if (set) {
    if (items.length < SET_MIN_PARTS) return `Bài nhiều phần cần ít nhất ${SET_MIN_PARTS} phần.`
    if ((set.title ?? '').trim().length > HOMEWORK_LIMITS.title) return `Tên bài tối đa ${HOMEWORK_LIMITS.title} ký tự.`
    if (items.filter((i) => !isAutoKind(i.kind)).length > SET_HAND_IN_PARTS) {
      return 'Bài nhiều phần chỉ có 1 phần nộp bài (ảnh vở hoặc viết câu) — cô chấm 1 điểm chung cho cả bài. Phần nộp bài kia giao thành bài riêng nhé.'
    }
  }
  const word = set ? 'Phần' : 'Bài'
  const seen = new Set<HomeworkKind>()
  for (const [i, item] of items.entries()) {
    // "Bài 2: …" / "Phần 2: …" when there are several; a lone piece reads as a sentence.
    const n = (m: string) => (items.length > 1 ? `${word} ${i + 1}: ${m}` : m[0].toUpperCase() + m.slice(1))
    const goalIssue = goalProblem(item.kind, item.goal)
    if (goalIssue) return items.length > 1 ? `${word} ${i + 1}: ${goalIssue}` : goalIssue
    if (isAutoKind(item.kind)) {
      if (day.given.includes(item.kind)) return n(`buổi này đã có bài loại này rồi — sửa hạn nộp ở bài đó.`)
      if (seen.has(item.kind)) return n(`bài loại này chỉ giao 1 lần mỗi buổi (cùng là từ của buổi).`)
      seen.add(item.kind)
    }
    if ((item.title ?? '').trim().length > HOMEWORK_LIMITS.title) return n(`tên bài tối đa ${HOMEWORK_LIMITS.title} ký tự.`)
    if ((item.instructions ?? '').length > HOMEWORK_LIMITS.instructions) return n(`đề bài dài quá.`)
    if (!isAutoKind(item.kind) && !(item.instructions ?? '').trim()) return n(`ghi đề bài để học sinh biết phải làm gì nhé.`)
    if (DAY_WORD_KINDS.includes(item.kind) && !day.dayWords) return n(`buổi này chưa có từ của lớp — thêm từ trước rồi giao bài.`)
    if (item.kind === 'sortDay' && !day.sortableWords) return n(`từ của buổi này chưa có loại từ nằm trong các hộp của lớp — chưa xếp loại được.`)
  }
  return null
}

/**
 * Header of each board column: the piece's own name, else the kind's short label —
 * numbered when the day has several of the same kind without a name ("Ảnh vở 1", "Ảnh vở 2").
 */
export function columnLabels(pieces: readonly { kind: HomeworkKind; title?: string | null }[], shortOf: (k: HomeworkKind) => string): string[] {
  const unnamed = new Map<HomeworkKind, number>()
  for (const p of pieces) if (!p.title?.trim()) unnamed.set(p.kind, (unnamed.get(p.kind) ?? 0) + 1)
  const seen = new Map<HomeworkKind, number>()
  return pieces.map((p) => {
    const title = p.title?.trim()
    if (title) return title
    const k = (seen.get(p.kind) ?? 0) + 1
    seen.set(p.kind, k)
    return (unnamed.get(p.kind) ?? 0) > 1 ? `${shortOf(p.kind)} ${k}` : shortOf(p.kind)
  })
}

/** Name of a "bài nhiều phần": the teacher's, else "Bài tập buổi 11/12". */
export function setName(title: string | null | undefined, lessonDate: string): string {
  const t = title?.trim()
  if (t) return t
  const [, m, d] = lessonDate.split('-')
  return `Bài tập buổi ${d}/${m}`
}

/**
 * What the student sees as ONE assignment: the parts of a set (same `setId`), or a lone
 * piece. First-appearance order; parts keep their order. `id` = the set id, else the piece's.
 */
export function homeworkUnits<A extends { id: string; setId?: string | null }>(pieces: readonly A[]): { id: string; isSet: boolean; parts: A[] }[] {
  const out: { id: string; isSet: boolean; parts: A[] }[] = []
  const bySet = new Map<string, { id: string; isSet: boolean; parts: A[] }>()
  for (const p of pieces) {
    if (!p.setId) { out.push({ id: p.id, isSet: false, parts: [p] }); continue }
    const unit = bySet.get(p.setId)
    if (unit) { unit.parts.push(p); continue }
    const fresh = { id: p.setId, isSet: true, parts: [p] }
    bySet.set(p.setId, fresh)
    out.push(fresh)
  }
  return out
}

/**
 * Status of a whole set from its parts (a lone piece: unchanged). Done only when every part
 * is (waiting while the handed-in part is not graded); late if any part was; `at` = when the
 * last part got there; score = the handed-in part's (one score for the set); progress =
 * parts done / parts.
 */
export function unitStatus(parts: readonly { kind: HomeworkKind; status: HomeworkStatus }[]): HomeworkStatus {
  if (parts.length === 1) return parts[0].status
  const handIn = parts.find((p) => !isAutoKind(p.kind))
  const done = parts.filter((p) => p.status.state !== 'missing').length
  const base = { score: handIn?.status.score ?? null, done, total: parts.length }
  if (done < parts.length) return { state: 'missing', late: false, at: null, ...base }
  const at = Math.max(...parts.map((p) => p.status.at ?? Number.NEGATIVE_INFINITY))
  return {
    state: parts.some((p) => p.status.state === 'waiting') ? 'waiting' : 'done',
    late: parts.some((p) => p.status.late),
    at: Number.isFinite(at) ? at : null,
    ...base,
  }
}

/** Photos are deleted this many days after the teacher graded them (score + comment stay). */
export const PHOTO_KEEP_DAYS_AFTER_GRADING = 60

const DAY = 24 * 60 * 60 * 1000
const HOUR = 60 * 60 * 1000

// ─── Completion of the automatic kinds ───────────────────────────────────────

/** A word that can be read aloud (has a letter) — the same test as the app's listening questions. */
export const isHearable = (word: string) => /\p{L}/u.test(word)

const toMs = (d: Date | string | number) => (typeof d === 'number' ? d : new Date(d).getTime())

export interface Completion {
  /** When it became done; null = not done. */
  doneAt: number | null
  /** Progress for display: done / total (words, % or right answers). */
  done: number
  total: number
}

/**
 * When the day's words were added and when the homework was given. "Done" is an EVENT in
 * time: it counts the words of the day as they were when the homework was given, or later
 * up to the moment the student got there. A word the teacher adds AFTER that moment does
 * not undo it (⭐ already earned are never taken back — pointsController computes them when
 * read). Without it every word counts from the start.
 */
export interface WordTimes { addedAt: ReadonlyMap<string, Date | string | number>; assignedAt: Date | string | number }

/** Number of words that make `percent` % of `total` (at least 1). */
export const wordsNeeded = (total: number, percent: number) => Math.max(1, Math.ceil((total * percent) / 100 - 1e-9))

/**
 * "Xếp loại từ": done at the first moment T when `percent` % of the words of the day (as
 * of max(T, given)) had been sorted right by T. Progress = today's words.
 */
export function shareCompletion(
  wordIds: readonly string[], firstRight: ReadonlyMap<string, Date | string | number>, percent: number, when?: WordTimes,
): Completion {
  const right = wordIds.filter((id) => firstRight.has(id))
  const progress = { done: right.length, total: wordIds.length }
  const assigned = when ? toMs(when.assignedAt) : Number.NEGATIVE_INFINITY
  const added = (id: string) => (when?.addedAt.has(id) ? toMs(when.addedAt.get(id)!) : Number.NEGATIVE_INFINITY)
  const moments = [...new Set(right.map((id) => toMs(firstRight.get(id)!)))].sort((a, b) => a - b)
  for (const t of moments) {
    const cutoff = Math.max(t, assigned)
    const pool = wordIds.filter((id) => added(id) <= cutoff)
    if (!pool.length) continue
    const byThen = pool.filter((id) => firstRight.has(id) && toMs(firstRight.get(id)!) <= t).length
    if (byThen >= wordsNeeded(pool.length, percent)) return { doneAt: t, ...progress }
  }
  return { doneAt: null, ...progress }
}

/**
 * Every word answered right at least once (learnDay / listenDay). `firstRight` = earliest
 * right answer per word id. An empty list cannot be done (assigning it is refused).
 */
export function allWordsCompletion(wordIds: readonly string[], firstRight: ReadonlyMap<string, Date | string | number>, when?: WordTimes): Completion {
  return shareCompletion(wordIds, firstRight, 100, when)
}

/** "⚡ Ôn nhanh": the first round from the lesson day on with ≥ goal right answers. Progress = best round. */
export function speedCompletion(rounds: readonly { day: string; correct: number; at: Date | string | number }[], lessonDate: string, goal: number): Completion {
  const counted = rounds.filter((r) => r.day >= lessonDate)
  const best = counted.reduce((m, r) => Math.max(m, r.correct), 0)
  const hits = counted.filter((r) => r.correct >= goal).map((r) => toMs(r.at))
  return { doneAt: hits.length ? Math.min(...hits) : null, done: best, total: goal }
}

// ─── Status of one student on one assignment ─────────────────────────────────

export type HomeworkState = 'missing' | 'waiting' | 'done'
export interface HomeworkStatus {
  /** missing = nothing yet; waiting = handed in, the teacher has not graded; done. */
  state: HomeworkState
  /** Done / handed in after the due time. */
  late: boolean
  /** When it was done / first handed in (ms); null = not yet. */
  at: number | null
  /** Teacher's score (photo / sentences), null otherwise. */
  score: number | null
  /** Progress of an automatic kind. */
  done?: number
  total?: number
}

export interface SubmissionLite { submittedAt?: Date | string | null; gradedAt?: Date | string | null; score?: number | null }

export function statusOf(a: { kind: HomeworkKind; dueAt: Date | string }, input: { completion?: Completion; submission?: SubmissionLite | null }): HomeworkStatus {
  const due = toMs(a.dueAt)
  if (isAutoKind(a.kind)) {
    const c = input.completion ?? { doneAt: null, done: 0, total: 0 }
    return { state: c.doneAt === null ? 'missing' : 'done', late: c.doneAt !== null && c.doneAt > due, at: c.doneAt, score: null, done: c.done, total: c.total }
  }
  const s = input.submission
  if (!s?.submittedAt) return { state: 'missing', late: false, at: null, score: null }
  const at = toMs(s.submittedAt)
  const graded = !!s.gradedAt && s.score != null
  return { state: graded ? 'done' : 'waiting', late: at > due, at, score: graded ? s.score! : null }
}

/** Handed in / done (waiting for grading counts): what the TV board shows as ✅. */
export const isHandedIn = (s: Pick<HomeworkStatus, 'state'>) => s.state !== 'missing'

/**
 * The day (center time zone, via `dayOf`) the +20 ⭐ is counted on, or null (not on time).
 * Work done before the assignment existed is counted on the day it was assigned, so the
 * star shows up in the current week instead of rewriting an old one.
 */
export function onTimeBonusAt(status: Pick<HomeworkStatus, 'at' | 'late'>, assignedAt: Date | string): number | null {
  if (status.at === null || status.late) return null
  return Math.max(status.at, toMs(assignedAt))
}

// ─── Reminders ───────────────────────────────────────────────────────────────

export const REMINDERS = [
  { key: 'day', before: DAY },
  { key: 'hours', before: 2 * HOUR },
] as const
export type ReminderKey = (typeof REMINDERS)[number]['key']

/**
 * Reminders of one assignment to send now. A reminder whose time came before the
 * assignment was even created is skipped (no "1 day left" for work given 3 hours before
 * it is due). If the server slept through several, only the latest is sent and the
 * earlier ones are marked done. Nothing after the due time.
 * Returns { send: the one to send or null, mark: every key to record as handled }.
 */
export function remindersDue(a: { dueAt: Date | string; createdAt: Date | string }, now: Date | number, sent: ReadonlySet<string>): { send: ReminderKey | null; mark: ReminderKey[] } {
  const t = toMs(now)
  const due = toMs(a.dueAt)
  const created = toMs(a.createdAt)
  if (t >= due) return { send: null, mark: [] }
  const reached = REMINDERS.filter((r) => !sent.has(r.key) && due - r.before >= created && t >= due - r.before)
  if (!reached.length) return { send: null, mark: [] }
  return { send: reached[reached.length - 1].key, mark: reached.map((r) => r.key) }
}

/** Text of the push notification: no names, no homework content (owner's choice). */
export function reminderText(count: number, earliestDue: Date | string, now: Date | number, timeZone = 'Asia/Ho_Chi_Minh'): { title: string; body: string } {
  return { title: 'Sổ Từ', body: `📌 Em còn ${count} bài sắp hết hạn (${dueLabel(earliestDue, now, timeZone)}).` }
}

// ─── Labels ──────────────────────────────────────────────────────────────────

const partsIn = (d: Date, timeZone: string) => {
  const f = new Intl.DateTimeFormat('en-GB', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short', hourCycle: 'h23' })
  const p = Object.fromEntries(f.formatToParts(d).map((x) => [x.type, x.value]))
  return { day: `${p.year}-${p.month}-${p.day}`, dm: `${p.day}/${p.month}`, time: `${p.hour}:${p.minute}`, hour: Number(p.hour), weekday: p.weekday as string }
}
const VI_WEEKDAY: Record<string, string> = { Mon: 'Thứ 2', Tue: 'Thứ 3', Wed: 'Thứ 4', Thu: 'Thứ 5', Fri: 'Thứ 6', Sat: 'Thứ 7', Sun: 'Chủ nhật' }
const nextDay = (day: string, n: number) => {
  const [y, m, d] = day.split('-').map(Number)
  const t = new Date(Date.UTC(y, m - 1, d + n))
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}-${String(t.getUTCDate()).padStart(2, '0')}`
}

/** "tối nay 21:00", "sáng mai 08:00", "Thứ 5 11/12, 21:00", "đã quá hạn 2 ngày". */
export function dueLabel(dueAt: Date | string, now: Date | number, timeZone = 'Asia/Ho_Chi_Minh'): string {
  const due = new Date(toMs(dueAt))
  const t = toMs(now)
  if (due.getTime() <= t) {
    const days = Math.floor((t - due.getTime()) / DAY)
    return days >= 1 ? `đã quá hạn ${days} ngày` : 'đã quá hạn'
  }
  const d = partsIn(due, timeZone)
  const today = partsIn(new Date(t), timeZone).day
  const part = d.hour < 11 ? 'sáng' : d.hour < 13 ? 'trưa' : d.hour < 18 ? 'chiều' : 'tối'
  if (d.day === today) return `${part === 'tối' ? 'tối nay' : `${part} nay`} ${d.time}`
  if (d.day === nextDay(today, 1)) return `${part} mai ${d.time}`
  return `${VI_WEEKDAY[d.weekday] ?? ''} ${d.dm}, ${d.time}`
}

export type Urgency = 'overdue' | 'soon' | 'later'
/** Card colour: overdue, due within 24 h, or later. */
export function urgencyOf(dueAt: Date | string, now: Date | number): Urgency {
  const left = toMs(dueAt) - toMs(now)
  return left <= 0 ? 'overdue' : left <= DAY ? 'soon' : 'later'
}

// ─── Defaults / housekeeping ─────────────────────────────────────────────────

/**
 * Default due time: 21:00 (center time) of the day after the lesson; if that is already
 * past, 21:00 of tomorrow. Returned as an ISO string; Vietnam has no daylight saving (UTC+7).
 */
export function defaultDueAt(lessonDate: string, now: Date | number, utcOffsetHours = 7): string {
  const at21 = (day: string) => {
    const [y, m, d] = day.split('-').map(Number)
    return Date.UTC(y, m - 1, d, 21 - utcOffsetHours, 0, 0)
  }
  const t = toMs(now)
  const todayLocal = new Date(t + utcOffsetHours * HOUR).toISOString().slice(0, 10)
  let due = at21(nextDay(lessonDate, 1))
  if (due <= t) due = at21(nextDay(todayLocal, 1))
  return new Date(due).toISOString()
}

/**
 * Changing the due time must never take ⭐ back (points are computed when read): a new
 * time that is already past AND earlier than the old one would turn on-time work late.
 * Any future time is fine (everything done so far stays on time), and so is a later one.
 */
export function dueChangeProblem(oldDue: Date | string, newDue: Date | string, now: Date | number): string | null {
  const next = toMs(newDue)
  if (Number.isNaN(next)) return 'Hạn nộp không hợp lệ.'
  if (next <= toMs(now) && next < toMs(oldDue)) return 'Không dời hạn về lúc đã qua — bài các em đã làm đúng hạn sẽ thành nộp muộn. Chọn một lúc sau bây giờ nhé.'
  return null
}

/** Same for the goal: once someone has reached it, it can only get easier (both goals: lower = easier). */
export function goalChangeProblem(oldGoal: number | null, newGoal: number, someoneDone: boolean): string | null {
  if (someoneDone && oldGoal != null && newGoal > oldGoal) return 'Đã có em đạt mục tiêu cũ — chỉ hạ được mục tiêu, không nâng (các em sẽ mất ⭐ đã có).'
  return null
}

/** A graded hand-in's photos are deleted after this time. */
export const photosDeleteAfter = (gradedAt: Date | string) => toMs(gradedAt) + PHOTO_KEEP_DAYS_AFTER_GRADING * DAY

export function scoreProblem(score: unknown): string | null {
  if (typeof score !== 'number' || !Number.isFinite(score) || score < 0 || score > HOMEWORK_LIMITS.scoreMax || Math.round(score * 2) !== score * 2) {
    return `Điểm từ 0 đến ${HOMEWORK_LIMITS.scoreMax} (được lẻ 0,5).`
  }
  return null
}

/** Why a hand-in cannot be sent yet, or null. */
export function handInProblem(kind: HomeworkKind, photoCount: number, text: string): string | null {
  if (kind === 'photo' && photoCount < 1) return 'Em chụp ít nhất 1 ảnh bài làm nhé.'
  if (kind === 'sentences' && !text.trim()) return 'Em viết bài vào ô trước khi nộp nhé.'
  if (text.length > HOMEWORK_LIMITS.text) return `Bài viết dài quá (tối đa ${HOMEWORK_LIMITS.text} ký tự).`
  return null
}

// ─── Blind boxes for homework (owner 09/12) ─────────────────────────────────

/** Rare box after this many homework days in a row (of one class) all done on time. */
export const HOMEWORK_STREAK_EVERY = 3

/**
 * When a lesson day's homework earned its common box, or null: EVERY assignment the day
 * has now is done on time (hand-ins: when handed in, not graded). Checked where the
 * student looks and right after a hand-in; a box once given is never taken back, so
 * homework the teacher adds later does not cost it. (Not "was there a moment when all
 * given so far were done": a student who had done the first assignment before the teacher
 * gave the other two would get the box from the first one alone.)
 */
export function homeworkDayEarnedAt(items: { createdAt: Date | string; status: Pick<HomeworkStatus, 'state' | 'late' | 'at'> }[]): number | null {
  if (!items.length) return null
  let t = Number.NEGATIVE_INFINITY
  for (const { createdAt, status: s } of items) {
    if (s.state === 'missing' || s.late || s.at === null) return null
    t = Math.max(t, s.at, toMs(createdAt))
  }
  return t
}

/**
 * Lesson days (of one class) whose rare box is due: the 3rd, 6th… homework day in a row
 * that earned its common box. Days with no homework are not in `homeworkDays`, so they
 * neither count nor break the run.
 */
export function homeworkStreakDays(homeworkDays: Iterable<string>, earned: Set<string>): { date: string; run: number }[] {
  const out: { date: string; run: number }[] = []
  let run = 0
  for (const date of [...new Set(homeworkDays)].sort()) {
    run = earned.has(date) ? run + 1 : 0
    if (run > 0 && run % HOMEWORK_STREAK_EVERY === 0) out.push({ date, run })
  }
  return out
}

// ─── Follow-ups for the teacher ─────────────────────────────────────────────
/** Window of homework the teacher is told about, and how many late hand-ins = "often late". */
export const FOLLOW_UP_DAYS = 14
export const OFTEN_LATE = 2

/** One assignment as the student sees it; a "bài nhiều phần" carries its name (`set`). */
export interface FollowUpAssignment { id: string; kind: HomeworkKind; date: string; dueAt: Date | string | number; set?: string | null }
export interface FollowUp {
  studentId: string
  name: string
  /** Past due and not done / not handed in at all. */
  overdue: FollowUpAssignment[]
  /** Done or handed in after the due time. */
  late: number
}

/**
 * Who the teacher should follow up: a student with homework past due and nothing done,
 * or late OFTEN_LATE times or more. Only assignments already past due count — one still
 * open is nobody's fault yet. Most overdue first.
 */
export function homeworkFollowUps(input: {
  assignments: FollowUpAssignment[]
  students: { id: string; name: string }[]
  status: (assignmentId: string, studentId: string) => Pick<HomeworkStatus, 'state' | 'late'> | undefined
  now: number
}): FollowUp[] {
  const past = input.assignments.filter((a) => toMs(a.dueAt) < input.now).sort((x, y) => toMs(x.dueAt) - toMs(y.dueAt))
  const out: FollowUp[] = []
  for (const s of input.students) {
    const overdue: FollowUpAssignment[] = []
    let late = 0
    for (const a of past) {
      const st = input.status(a.id, s.id)
      if (!st || st.state === 'missing') overdue.push(a)
      else if (st.late) late += 1
    }
    if (overdue.length || late >= OFTEN_LATE) out.push({ studentId: s.id, name: s.name, overdue, late })
  }
  return out.sort((x, y) => y.overdue.length - x.overdue.length || y.late - x.late || x.name.localeCompare(y.name, 'vi'))
}
