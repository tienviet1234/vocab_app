import type { Request, Response } from 'express'
import { Types } from 'mongoose'
import { ClassModel } from '../models/Class.js'
import { User } from '../models/User.js'
import { ActivityLog } from '../models/ActivityLog.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { badRequest, forbidden, notFound, ok } from '../utils/response.js'
import { ACTIVITY_LABEL, EVIDENCE_KEEP_DAYS } from '../utils/evidenceRules.js'
import { groupSessions, inCenterZone, isRecordPeriod, minutesByDay, periodDays, summarize, weekHourMap } from '../utils/recordRules.js'
import { dayInZone } from '../utils/srsRules.js'
import { ReviewLog } from '../models/Study.js'
import { VocabWord } from '../models/VocabWord.js'
import { Assignment, Submission } from '../models/Homework.js'
import { classProgress } from '../services/homeworkProgress.js'
import { KIND_NAME } from '../services/progressReport.js'
import { loadAnswerRows, loadRecordEvents } from '../services/studentRecord.js'
import { TEST_RAN, Test, TestAttempt } from '../models/Test.js'
import { attemptViewForTeacher, testView, type AttemptLean, type TestLean } from './testController.js'
import type { AuthRequest } from '../middleware/auth.js'
import { WeeklyCheck } from '../models/WeeklyCheck.js'
import { weekLabel } from '../utils/weeklyRules.js'
import { WEEKS_LISTED } from './weeklyController.js'
import { SelfWork } from '../models/SelfStudy.js'
import { loadGoals } from '../services/studentGoals.js'

const PAGE_MAX = 200

/**
 * GET /api/classes/:id/activity-logs?studentId=&before=&limit= — the class's log of actions,
 * newest first (teacher of the class only). `before` = createdAt of the last line already shown.
 * Read-only: no route changes or deletes a line.
 */
export const listActivityLogs = asyncHandler(async (req: Request, res: Response) => {
  const cls = await ClassModel.findById(req.params.id, 'teacherId').lean()
  if (!cls) { notFound(res, 'Không tìm thấy lớp.'); return }
  if (String(cls.teacherId) !== (req as AuthRequest).user!.id) { forbidden(res, 'Đây không phải lớp của bạn.'); return }
  const q = req.query as { studentId?: string; before?: string; limit?: string }
  const limit = Math.min(Math.max(Number(q.limit) || 100, 1), PAGE_MAX)
  const filter: Record<string, unknown> = { classId: cls._id }
  if (q.studentId) filter.studentId = new Types.ObjectId(q.studentId)
  if (q.before) filter.createdAt = { $lt: new Date(q.before) }
  const lines = await ActivityLog.find(filter).sort({ createdAt: -1, _id: -1 }).limit(limit + 1).lean()
  const page = lines.slice(0, limit)
  const people = await User.find({ _id: { $in: [...new Set(page.flatMap((l) => [String(l.actorId), ...(l.studentId ? [String(l.studentId)] : [])]))] } }, 'name').lean()
  const names = new Map(people.map((u) => [String(u._id), u.name]))
  ok(res, {
    keepDays: EVIDENCE_KEEP_DAYS,
    items: page.map((l) => ({
      id: String(l._id), at: l.createdAt, action: l.action, label: ACTIVITY_LABEL[l.action],
      actorRole: l.actorRole, actorName: names.get(String(l.actorId)) ?? '',
      studentId: l.studentId ? String(l.studentId) : null, studentName: l.studentId ? names.get(String(l.studentId)) ?? '' : null,
      details: l.details ?? {},
    })),
    more: lines.length > limit,
  })
})

// ─── "Hồ sơ học tập" of one student (đợt 13 bước 2) ──────────────────────────

const DAY = 86400_000

/** The class's teacher, about a student who is (or was — removed students keep their evidence) in it. */
async function teacherAndStudent(req: Request, res: Response) {
  const cls = await ClassModel.findById(req.params.id, 'name teacherId studentIds posBoxes').lean()
  if (!cls) { notFound(res, 'Không tìm thấy lớp.'); return null }
  if (String(cls.teacherId) !== (req as AuthRequest).user!.id) { forbidden(res, 'Đây không phải lớp của bạn.'); return null }
  const studentId = req.params.studentId
  const inClass = cls.studentIds.some((s) => String(s) === studentId)
  const sid = new Types.ObjectId(studentId)
  const wasHere = inClass || !!(await ActivityLog.exists({ classId: cls._id, studentId: sid })) || !!(await ReviewLog.exists({ classId: cls._id, studentId: sid }))
  const student = wasHere ? await User.findOne({ _id: sid, role: 'student' }, 'name username').lean() : null
  if (!student) { notFound(res, 'Học sinh này chưa từng học ở lớp này.'); return null }
  return { cls, student, inClass }
}

/** The period's days and the time window to read (a day of margin: days are in the center's time zone). */
function windowOf(days: number, now: Date) {
  const list = periodDays(dayInZone(now), days)
  return { list, set: new Set(list), fromMs: Date.parse(`${list[0]}T00:00:00Z`) - DAY, toMs: now.getTime() + 60_000 }
}

/**
 * GET /api/classes/:id/students/:studentId/record?days= — everything kept about one student in
 * the class for the period: sessions, minutes per day, the week × hour map, homework (every
 * hand-in, every grade), words the student wrote, and the actions log about them.
 */
export const studentRecord = asyncHandler(async (req: Request, res: Response) => {
  const ctx = await teacherAndStudent(req, res)
  if (!ctx) return
  const days = Number((req.query as { days?: string }).days ?? 30)
  if (!isRecordPeriod(days)) { badRequest(res, 'Khoảng thời gian không hợp lệ.'); return }
  const now = new Date()
  const w = windowOf(days, now)
  const studentId = String(ctx.student._id)
  const classId = String(ctx.cls._id)
  const events = (await loadRecordEvents(classId, studentId, w.fromMs, w.toMs)).filter((e) => w.set.has(inCenterZone(e.at).day))
  const sessions = groupSessions(events)

  const from = w.list[0]
  const to = w.list[w.list.length - 1]
  const [assignments, subs, notebook, lines, tests] = await Promise.all([
    Assignment.find({ classId: ctx.cls._id, date: { $gte: from, $lte: to } }).sort({ date: 1, createdAt: 1 }).lean(),
    Submission.find({ classId: ctx.cls._id, studentId }, 'assignmentId submittedAt text photoIds score comment gradedAt handIns gradeHistory photosDeletedAt').lean(),
    VocabWord.find({ classId: ctx.cls._id, scope: 'student', studentId, createdBy: studentId, createdAt: { $gte: new Date(w.fromMs) } }, 'word meaning kind date createdAt').sort({ createdAt: 1 }).lean(),
    ActivityLog.find({ classId: ctx.cls._id, studentId, createdAt: { $gte: new Date(w.fromMs) } }).sort({ createdAt: -1 }).limit(500).lean(),
    // Timed tests open at some point in the period (not the ones still to come).
    Test.find({ ...TEST_RAN, classId: ctx.cls._id, opensAt: { $lte: now }, closesAt: { $gte: new Date(w.fromMs) } }).sort({ opensAt: 1 }).limit(200).lean() as unknown as Promise<TestLean[]>,
  ])
  const attempts = (await TestAttempt.find({ studentId, testId: { $in: tests.map((t) => t._id) } }).lean()) as unknown as AttemptLean[]
  // Every weekly check of the student in this class (not only the period: it is a short list).
  const weekly = await WeeklyCheck.find({ classId: ctx.cls._id, studentId }).sort({ week: -1 }).limit(WEEKS_LISTED).lean()
  // What the student did without being asked: goals running or ended in the period, work handed in during it.
  const [goalsOf, selfWorks] = await Promise.all([
    loadGoals(ctx.cls._id, [studentId], now, days - 1),
    SelfWork.find({ classId: ctx.cls._id, studentId, day: { $gte: from, $lte: to } }).sort({ submittedAt: -1 }).lean(),
  ])
  const promise = goalsOf.get(studentId) ?? { goals: [], streak: 0, kept: 0, settled: 0 }
  const attemptOf = new Map(attempts.map((a) => [String(a.testId), a]))
  const { statuses } = await classProgress(ctx.cls, assignments, [studentId])
  const subOf = new Map(subs.map((s) => [String(s.assignmentId), s]))
  const actors = new Map((await User.find({ _id: { $in: [...new Set(lines.map((l) => String(l.actorId)))] } }, 'name').lean()).map((u) => [String(u._id), u.name]))

  ok(res, {
    student: { id: studentId, name: ctx.student.name, username: ctx.student.username, inClass: ctx.inClass },
    className: ctx.cls.name,
    period: { from, to, days },
    keepDays: EVIDENCE_KEEP_DAYS,
    summary: summarize(events, sessions),
    byDay: minutesByDay(events, w.list),
    heat: weekHourMap(events),
    sessions: sessions.reverse(),
    homework: assignments.map((a) => {
      const st = statuses.get(String(a._id))?.get(studentId)
      const sub = subOf.get(String(a._id))
      return {
        id: String(a._id), date: a.date, kind: a.kind, name: a.title?.trim() || KIND_NAME[a.kind], setName: a.setId ? a.setTitle || null : null,
        dueAt: a.dueAt, state: st?.state ?? 'missing', late: st?.late ?? false, at: st?.at ?? null, done: st?.done ?? null, total: st?.total ?? null,
        submission: sub ? {
          submittedAt: sub.submittedAt ?? null, text: sub.text ?? '', photos: sub.photoIds?.length ?? 0, photosDeletedAt: sub.photosDeletedAt ?? null,
          score: sub.score ?? null, comment: sub.comment ?? '', gradedAt: sub.gradedAt ?? null,
          handIns: (sub.handIns ?? []).map((h) => ({ text: h.text, photoCount: h.photoCount, at: h.at })),
          gradeHistory: (sub.gradeHistory ?? []).map((g) => ({ score: g.score, comment: g.comment, gradedAt: g.gradedAt })),
        } : null,
      }
    }),
    tests: tests.map((t) => {
      const a = attemptOf.get(String(t._id))
      return { ...testView(t, now.getTime()), attempt: a ? attemptViewForTeacher(a, now.getTime()) : null }
    }),
    weeks: weekly.map((c) => ({ week: c.week, label: weekLabel(c.week), stats: c.stats, prev: c.prev, reasons: c.reasons, takenAt: c.createdAt })),
    promise,
    selfWorks: selfWorks.map((s) => ({
      id: String(s._id), title: s.title, text: s.text, photos: s.photoCount, submittedAt: s.submittedAt, photosDeletedAt: s.photosDeletedAt ?? null,
      score: s.score ?? null, comment: s.comment, reviewedAt: s.reviewedAt ?? null,
      reviewHistory: s.reviewHistory.map((h) => ({ score: h.score, comment: h.comment, reviewedAt: h.reviewedAt })),
    })),
    notebook: notebook.map((v) => ({ word: v.word, meaning: v.meaning ?? '', kind: v.kind, date: v.date, at: v.createdAt })),
    activity: lines.map((l) => ({
      id: String(l._id), at: l.createdAt, action: l.action, label: ACTIVITY_LABEL[l.action], actorRole: l.actorRole,
      actorName: actors.get(String(l.actorId)) ?? '', details: l.details ?? {},
    })),
  })
})

/**
 * GET /api/classes/:id/students/:studentId/answers?from=&to= — every answer (ms times) in the
 * window, oldest first, at most ANSWER_PAGE; `more` = ask again from the last one's time.
 */
export const ANSWER_PAGE = 5000
export const studentAnswers = asyncHandler(async (req: Request, res: Response) => {
  const ctx = await teacherAndStudent(req, res)
  if (!ctx) return
  const q = req.query as { from: string; to: string }
  const fromMs = Number(q.from)
  const toMs = Number(q.to)
  if (!(toMs > fromMs) || toMs - fromMs > (EVIDENCE_KEEP_DAYS + 2) * DAY) { badRequest(res, 'Khoảng thời gian không hợp lệ.'); return }
  const rows = await loadAnswerRows(String(ctx.cls._id), String(ctx.student._id), fromMs, toMs)
  ok(res, { items: rows.slice(0, ANSWER_PAGE), more: rows.length > ANSWER_PAGE })
})
