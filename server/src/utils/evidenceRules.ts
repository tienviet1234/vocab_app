/**
 * Evidence kept for the teacher and parents (owner's choice 13/12: "giữ cố định 180 ngày").
 * Pure rules, shared with the app (no package imports).
 *
 * - Every answer, round, hand-in, grade and teacher action is kept at least
 *   `EVIDENCE_KEEP_DAYS` days, and nobody (teacher included) can edit or delete it.
 * - Answers (ReviewLog / PosSortLog / SpeedRound) are never deleted at all: ⭐ is computed
 *   from them (pointsRules.ts), so they must outlive every other record.
 * - Workbook photos: the full photo stays `PHOTO_FULL_KEEP_DAYS` after grading, then only a
 *   small "evidence copy" (made on the device at upload) stays until the 180 days are over.
 */

export const EVIDENCE_KEEP_DAYS = 180
/** The full-size photo is replaced by its evidence copy this long after grading. */
export const PHOTO_FULL_KEEP_DAYS = 60

/** Evidence copy of a workbook photo: small, but handwriting still readable. */
export const EVIDENCE_PHOTO_MAX_BYTES = 60 * 1024
export const EVIDENCE_PHOTO_TARGET_BYTES = 40 * 1024
export const EVIDENCE_PHOTO_STEPS: readonly { side: number; quality: number }[] = [
  { side: 800, quality: 0.5 },
  { side: 720, quality: 0.45 },
  { side: 640, quality: 0.42 },
  { side: 560, quality: 0.4 },
]

/** What the student typed / picked, kept with the answer (short: it is a word or a meaning). */
export const GIVEN_MAX = 120
/** A device clock further off than this is not trusted for the answer's time. */
export const ANSWERED_AT_MAX_PAST_DAYS = 14
export const ANSWERED_AT_MAX_FUTURE_MS = 2 * 60 * 1000

const DAY = 24 * 60 * 60 * 1000
const toMs = (d: Date | string | number) => new Date(d).getTime()

export const evidenceKeptUntil = (at: Date | string | number) => toMs(at) + EVIDENCE_KEEP_DAYS * DAY

/** The text kept as "what the student answered" — trimmed, one line, capped. */
export function cleanGiven(raw: unknown): string {
  if (typeof raw !== 'string') return ''
  return raw.replace(/\s+/g, ' ').trim().slice(0, GIVEN_MAX)
}

/**
 * When the student really answered (the device's clock): an answer saved offline reaches the
 * server later. Null when absent or implausible — then the server's receive time is the time.
 */
export function clientAnsweredAt(raw: unknown, serverNow: number): Date | null {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return null
  if (raw > serverNow + ANSWERED_AT_MAX_FUTURE_MS) return null
  if (raw < serverNow - ANSWERED_AT_MAX_PAST_DAYS * DAY) return null
  return new Date(Math.min(raw, serverNow))
}

export type PhotoStage = 'keep' | 'shrink' | 'delete'

/**
 * What to do with the photos of one hand-in now. Ungraded hand-ins keep their photos (the
 * teacher has not seen them yet). Graded: full photos until 60 days after grading, then the
 * evidence copy, deleted once BOTH 180 days after handing in and 60 days after grading passed.
 * A photo with no evidence copy (uploaded before 13/12) keeps its full size until deleted.
 */
export function photoStage(sub: { submittedAt?: Date | string | null; gradedAt?: Date | string | null }, now: Date | number): PhotoStage {
  if (!sub.gradedAt) return 'keep'
  const t = toMs(now)
  const graded = toMs(sub.gradedAt)
  const handedIn = sub.submittedAt ? toMs(sub.submittedAt) : graded
  const shrinkAt = graded + PHOTO_FULL_KEEP_DAYS * DAY
  const deleteAt = Math.max(shrinkAt, evidenceKeptUntil(handedIn))
  if (t >= deleteAt) return 'delete'
  if (t >= shrinkAt) return 'shrink'
  return 'keep'
}

/** A grade is history-worthy when it really changed (same score + comment again = nothing). */
export function gradeChanged(prev: { score?: number | null; comment?: string | null; gradedAt?: Date | string | null }, next: { score: number; comment: string }): boolean {
  if (!prev.gradedAt) return false
  return prev.score !== next.score || (prev.comment ?? '') !== next.comment
}

/** Earlier grades / texts kept on a hand-in (each change adds one; the oldest go first). */
export const HISTORY_MAX = 30

// ─── Teacher / student actions log ──────────────────────────────────────────

export const ACTIVITY_ACTIONS = [
  'class.create', 'class.update', 'class.joinCode', 'class.join', 'class.removeStudent', 'class.resetPassword',
  'family.signUp', 'card.issue', 'card.picture',
  'vocab.update', 'vocab.delete',
  'assignment.create', 'assignment.update', 'assignment.delete',
  'submission.handIn', 'submission.grade',
  'goal.create', 'goal.stop', 'selfWork.handIn', 'selfWork.review',
  'report.create', 'report.revoke',
  'test.create', 'test.update', 'test.close', 'test.delete', 'test.start', 'test.finish',
  'test.roomStart', 'test.letIn', 'test.check',
] as const
export type ActivityAction = (typeof ACTIVITY_ACTIONS)[number]

/** Shown in the teacher's log ("Nhật ký"), in Vietnamese. */
export const ACTIVITY_LABEL: Record<ActivityAction, string> = {
  'class.create': 'Tạo lớp',
  'class.update': 'Sửa thông tin lớp',
  'class.joinCode': 'Đổi mã lớp',
  'class.join': 'Em vào lớp',
  'class.removeStudent': 'Xóa em khỏi lớp',
  'class.resetPassword': 'Đặt lại mật khẩu cho em',
  'family.signUp': 'Phụ huynh đăng ký cho em vào lớp',
  'card.issue': 'Cấp thẻ đăng nhập mới cho em',
  'card.picture': 'Đặt lại con vật bí mật cho em',
  'vocab.update': 'Sửa từ',
  'vocab.delete': 'Xóa từ',
  'assignment.create': 'Giao bài',
  'assignment.update': 'Sửa bài tập',
  'assignment.delete': 'Xóa bài tập',
  'submission.handIn': 'Em nộp bài',
  'submission.grade': 'Chấm bài',
  'goal.create': 'Em đặt lời hứa',
  'goal.stop': 'Em dừng lời hứa',
  'selfWork.handIn': 'Em tự nộp bài (cô không giao)',
  'selfWork.review': 'Cô xem bài em tự nộp',
  'report.create': 'Tạo phiếu phụ huynh',
  'report.revoke': 'Thu hồi phiếu phụ huynh',
  'test.create': 'Tạo bài kiểm tra',
  'test.update': 'Sửa bài kiểm tra',
  'test.close': 'Đóng bài kiểm tra sớm',
  'test.delete': 'Xóa bài kiểm tra',
  'test.start': 'Em bắt đầu làm bài kiểm tra',
  'test.finish': 'Em nộp bài kiểm tra',
  'test.roomStart': 'Bắt đầu kiểm tra tại lớp',
  'test.letIn': 'Cô cho em vào phòng kiểm tra',
  'test.check': 'Cô hỏi lại em sau bài kiểm tra',
}

type Changes = Record<string, { from: unknown; to: unknown }>
/** Only the fields whose value really changed (dates compared by time). */
export function changedFields(before: Record<string, unknown>, after: Record<string, unknown>): Changes {
  const out: Changes = {}
  const norm = (v: unknown) => (v instanceof Date ? v.toISOString() : Array.isArray(v) ? JSON.stringify(v) : v ?? null)
  for (const key of Object.keys(after)) {
    if (after[key] === undefined) continue
    if (norm(before[key]) !== norm(after[key])) out[key] = { from: norm(before[key]), to: norm(after[key]) }
  }
  return out
}
