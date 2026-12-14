/**
 * "Phiếu tiến độ" for parents (owner 12/12) — pure rules, unit tested (reportRules.test.ts)
 * and imported by the frontend, so it imports nothing but other relative rule files.
 *
 * Privacy first: parents have no account. The class's teacher DECIDES what is sent —
 * which child, which period, which parts — sees exactly that page first, and gets one
 * private view-only link per child to send herself (Zalo…). The page is a SNAPSHOT taken
 * when the link is made (what the teacher saw is what the parent sees), the link works
 * REPORT_LIMITS.linkDays days and the teacher can take it back at any time.
 * Never on it: the class ranking, other children, photos of hand-ins, login names.
 */
import { isAutoKind, type HomeworkKind, type HomeworkStatus } from './homeworkRules.js'

export const REPORT_SECTIONS = ['stars', 'words', 'studyLog', 'homework', 'tests', 'grades', 'collection'] as const
export type ReportSection = (typeof REPORT_SECTIONS)[number]
export const DEFAULT_SECTIONS: readonly ReportSection[] = ['stars', 'words', 'homework', 'grades']
export const SECTION_INFO: Record<ReportSection, { emoji: string; label: string; hint: string }> = {
  stars: { emoji: '⭐', label: 'Điểm sao', hint: 'Sao trong kỳ, tổng sao, những ngày có học' },
  words: { emoji: '📚', label: 'Từ vựng', hint: 'Số từ đã thuộc, số ngày học, độ chính xác' },
  studyLog: { emoji: '🕒', label: 'Nhật ký học', hint: 'Từng buổi em học trong app: ngày, giờ, số phút, số câu đúng' },
  homework: { emoji: '📝', label: 'Bài tập', hint: 'Từng bài: đúng hạn, muộn hay chưa làm' },
  tests: { emoji: '⏱️', label: 'Bài kiểm tra', hint: 'Điểm từng bài kiểm tra có tính giờ (trên 10), bài nào em chưa làm' },
  grades: { emoji: '✍️', label: 'Điểm & nhận xét', hint: 'Điểm cô chấm bài ảnh vở / viết câu, kèm lời nhận xét' },
  collection: { emoji: '🎁', label: 'Bộ sưu tập', hint: 'Linh vật đã mở, các bộ đã gom đủ' },
}

/** Period covered, in days (ending today). */
export const REPORT_PERIODS = [7, 14, 30] as const
export type ReportPeriod = (typeof REPORT_PERIODS)[number]
export const isReportPeriod = (n: unknown): n is ReportPeriod => REPORT_PERIODS.some((p) => p === n)

export const REPORT_LIMITS = {
  note: 500,
  /** Children per "Tạo phiếu" (a whole class at once). */
  studentsPerRequest: 60,
  /** The link works this many days. */
  linkDays: 7,
  /** The record is deleted this many days after the link stopped working. */
  keepDays: 60,
} as const

// ─── What is in a report ─────────────────────────────────────────────────────

/** How a piece of homework stands, for a parent. */
export type ParentHomeworkState = 'onTime' | 'late' | 'waiting' | 'missing' | 'open'
export interface ReportHomeworkItem { date: string; kind: HomeworkKind; name: string; dueAt: string; state: ParentHomeworkState }
export interface ReportGradeItem { date: string; name: string; score: number; comment: string }
/** One study session for parents: when, how long, how many answers — no word list. */
export interface ReportStudySession { start: number; end: number; minutes: number; answers: number; correct: number }
export const STUDY_LOG_MAX = 60
/** A timed test for a parent: the score only — never the questions or answers. */
export type ParentTestState = 'done' | 'timedOut' | 'running' | 'open' | 'missed'
export interface ReportTestItem { title: string; closesAt: string; questionCount: number; state: ParentTestState; score: number | null; correct: number | null; total: number | null }
/** From the attempt (if any) and whether the test is still open. */
export function parentTestStateOf(attempt: { finishedAt: number | null; deadline: number; handedIn: boolean } | null, closesAt: number, now: number): ParentTestState {
  if (!attempt) return now >= closesAt ? 'missed' : 'open'
  if (attempt.finishedAt == null && now < attempt.deadline) return 'running'
  return attempt.handedIn ? 'done' : 'timedOut'
}

/** Everything that CAN be on the page; `pickSections` keeps only what the teacher chose. */
export interface FullReport {
  /** The name the class calls the child by (no family name) — all a leaked link would show. */
  child: { name: string; mascotId: string | null; frame: string | null }
  className: string
  teacherName: string
  period: { from: string; to: string; days: number }
  stars: { inPeriod: number; total: number; activeDays: number; byDay: { day: string; points: number }[] }
  words: { total: number; mastered: number; learning: number; studyDays: number; minutes: number; accuracy: number | null }
  /** Sessions in the app (utils/recordRules.ts groupSessions), newest first, at most STUDY_LOG_MAX. */
  studyLog: { studyDays: number; sessions: number; minutes: number; items: ReportStudySession[] }
  homework: { counts: Record<ParentHomeworkState, number>; items: ReportHomeworkItem[] }
  /** Timed tests open during the period, oldest first. */
  tests: { items: ReportTestItem[] }
  grades: { items: ReportGradeItem[] }
  collection: { mascots: number; ofTotal: number; sets: { id: string; name: string; emoji: string; have: number; total: number; complete: boolean }[] }
}
export type ReportData = Pick<FullReport, 'child' | 'className' | 'teacherName' | 'period'>
  & Partial<Pick<FullReport, ReportSection>> & { note: string }

/**
 * The page as sent: only the chosen parts (an unchosen part is not just hidden — it is not
 * in the data at all, so it never reaches the parent's phone).
 */
export function pickSections(full: FullReport, sections: readonly ReportSection[], note: string): ReportData {
  const out: ReportData = { child: full.child, className: full.className, teacherName: full.teacherName, period: full.period, note: note.trim() }
  for (const s of REPORT_SECTIONS) {
    if (!sections.includes(s)) continue
    // Each part is copied, never shared with `full`.
    ;(out as Record<string, unknown>)[s] = JSON.parse(JSON.stringify(full[s]))
  }
  // Without "collection" the picture stays a plain mascot: the frame comes from the collection.
  if (!sections.includes('collection')) out.child = { ...out.child, frame: null }
  return out
}

export function reportRequestProblem(input: { sections: readonly string[]; note: string; studentIds: readonly string[] }): string | null {
  if (!input.studentIds.length) return 'Chọn ít nhất 1 em.'
  if (input.studentIds.length > REPORT_LIMITS.studentsPerRequest) return `Mỗi lần tạo tối đa ${REPORT_LIMITS.studentsPerRequest} phiếu.`
  if (new Set(input.studentIds).size !== input.studentIds.length) return 'Danh sách em bị trùng.'
  if (!input.sections.length && !input.note.trim()) return 'Chọn ít nhất 1 mục, hoặc viết lời nhắn cho phụ huynh.'
  if (input.sections.some((s) => !(REPORT_SECTIONS as readonly string[]).includes(s))) return 'Mục không hợp lệ.'
  if (input.note.length > REPORT_LIMITS.note) return `Lời nhắn tối đa ${REPORT_LIMITS.note} ký tự.`
  return null
}

/** "Lê Minh An" → "Minh An" (the last two words, as on the leaderboard); short names stay whole. */
export function childName(full: string): string {
  const words = full.trim().split(/\s+/)
  return words.length >= 3 ? words.slice(-2).join(' ') : words.join(' ')
}

/** How a piece stands for a parent, from the app's status of it. */
export function parentStateOf(status: Pick<HomeworkStatus, 'state' | 'late'>, dueAt: Date | string | number, now: Date | number): ParentHomeworkState {
  if (status.state === 'missing') return new Date(dueAt).getTime() <= new Date(now).getTime() ? 'missing' : 'open'
  if (status.state === 'waiting') return status.late ? 'late' : 'waiting'
  return status.late ? 'late' : 'onTime'
}

export function homeworkCounts(items: readonly { state: ParentHomeworkState }[]): Record<ParentHomeworkState, number> {
  const c: Record<ParentHomeworkState, number> = { onTime: 0, late: 0, waiting: 0, missing: 0, open: 0 }
  for (const i of items) c[i.state]++
  return c
}

/** A graded hand-in kind (photo / sentences) — only those have a score. */
export const isGradedKind = (k: HomeworkKind) => !isAutoKind(k)

// ─── The link ────────────────────────────────────────────────────────────────

export type LinkState = 'active' | 'expired' | 'revoked'
export function linkState(r: { expiresAt: Date | string | number; revokedAt?: Date | string | number | null }, now: Date | number): LinkState {
  if (r.revokedAt) return 'revoked'
  return new Date(r.expiresAt).getTime() > new Date(now).getTime() ? 'active' : 'expired'
}

/** A link token: letters, digits, - and _ only (base64url), never guessable. */
export const isReportToken = (t: string) => /^[A-Za-z0-9_-]{22,64}$/.test(t)
