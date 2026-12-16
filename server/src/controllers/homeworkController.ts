import type { Request, Response } from 'express'
import { Types } from 'mongoose'
import { ClassModel } from '../models/Class.js'
import { User } from '../models/User.js'
import { VocabWord } from '../models/VocabWord.js'
import { Assignment, HomeworkCompletion, Submission, SubmissionPhoto } from '../models/Homework.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { badRequest, conflict, created, forbidden, notFound, ok } from '../utils/response.js'
import {
  DAY_WORD_KINDS, FOLLOW_UP_DAYS, bundleProblem, type BundleItem, type BundleSet, HOMEWORK_LIMITS, homeworkFollowUps, dueChangeProblem, goalChangeProblem, goalOf, goalProblem, handInProblem, isAutoKind, scoreProblem, type HomeworkStatus,
} from '../utils/homeworkRules.js'
import { isValidLessonDate } from '../utils/vocabRules.js'
import { isSortable, posBoxesOf } from '../utils/posSortRules.js'
import { imageProblem, sniffImageType } from '../utils/imageRules.js'
import { grantHomeworkBoxes } from './boxController.js'
import { isValidPhotoSignature, photoUrlOf } from '../utils/imageSign.js'
import { addDays, dayInZone } from '../utils/srsRules.js'
import { classProgress, unitStatusOf, unitsOf, type AssignmentLean, type SubmissionLean } from '../services/homeworkProgress.js'
import { logActivity } from '../services/activityLog.js'
import { EVIDENCE_PHOTO_MAX_BYTES, HISTORY_MAX, changedFields, gradeChanged } from '../utils/evidenceRules.js'
import type { AuthRequest } from '../middleware/auth.js'

const userOf = (req: Request) => (req as AuthRequest).user!
/** Student list without a date: homework of the last 30 days + anything still open. */
const RECENT_DAYS = 30

async function classFor(req: Request, classId: string) {
  const cls = await ClassModel.findById(classId, 'name teacherId studentIds posBoxes').lean()
  if (!cls) return null
  const user = userOf(req)
  return {
    cls,
    isTeacher: user.role === 'teacher' && String(cls.teacherId) === user.id,
    isStudent: user.role === 'student' && cls.studentIds.some((s) => String(s) === user.id),
    userId: user.id,
  }
}

function assignmentView(a: AssignmentLean) {
  return {
    id: String(a._id), classId: String(a.classId), date: a.date, kind: a.kind, goal: goalOf(a.kind, a.goal),
    title: a.title ?? '', instructions: a.instructions ?? '', dueAt: a.dueAt, createdAt: a.createdAt,
    setId: a.setId ? String(a.setId) : null, setTitle: a.setTitle ?? '',
  }
}

function submissionView(s: SubmissionLean | null | undefined) {
  if (!s) return null
  return {
    id: String(s._id), text: s.text ?? '', submittedAt: s.submittedAt ?? null,
    photos: (s.photoIds ?? []).map((p) => ({ id: String(p), url: photoUrlOf(p) })),
    score: s.score ?? null, comment: s.comment ?? '', gradedAt: s.gradedAt ?? null, photosDeletedAt: s.photosDeletedAt ?? null,
  }
}

const countsOf = (row: Map<string, HomeworkStatus> | undefined) => {
  const list = [...(row?.values() ?? [])]
  return {
    students: list.length,
    handedIn: list.filter((s) => s.state !== 'missing').length,
    waiting: list.filter((s) => s.state === 'waiting').length,
    late: list.filter((s) => s.state !== 'missing' && s.late).length,
  }
}

/**
 * GET /api/classes/:id/assignments?date= — the class's homework (one lesson day, or without a
 * date: last 30 days + still open). Teacher: with class counts; student: with their own status.
 */
export const listAssignments = asyncHandler(async (req: Request, res: Response) => {
  const ctx = await classFor(req, req.params.id)
  if (!ctx) { notFound(res, 'Không tìm thấy lớp.'); return }
  if (!ctx.isTeacher && !ctx.isStudent) { forbidden(res, 'Bạn không ở trong lớp này.'); return }
  const { date } = req.query as { date?: string }
  const since = addDays(dayInZone(new Date()), -RECENT_DAYS)
  const filter = date
    ? { classId: ctx.cls._id, date }
    : { classId: ctx.cls._id, $or: [{ date: { $gte: since } }, { dueAt: { $gte: new Date() } }] }
  if (ctx.isStudent) await grantHomeworkBoxes(ctx.userId)
  const assignments = await Assignment.find(filter).sort({ date: -1, dueAt: 1, _id: 1 }).lean()
  const students = ctx.isTeacher ? ctx.cls.studentIds.map(String) : [ctx.userId]
  const { statuses, submissions } = await classProgress(ctx.cls, assignments, students)
  ok(res, assignments.map((a) => {
    const id = String(a._id)
    return ctx.isTeacher
      ? { ...assignmentView(a), counts: countsOf(statuses.get(id)) }
      : { ...assignmentView(a), status: statuses.get(id)?.get(ctx.userId), submission: submissionView(submissions.get(id)?.get(ctx.userId)) }
  }))
})

/**
 * GET /api/me/homework — the student's homework not done yet, every class (home page card).
 * Pieces; the parts of one "bài nhiều phần" share `setId` (the app shows them as one).
 */
export const myHomework = asyncHandler(async (req: Request, res: Response) => {
  const me = userOf(req).id
  await grantHomeworkBoxes(me)
  // A closed class (archived) only stops new students joining: its students keep their homework.
  const classes = await ClassModel.find({ studentIds: me }, 'name posBoxes studentIds').lean()
  const since = addDays(dayInZone(new Date()), -RECENT_DAYS)
  const out = []
  for (const cls of classes) {
    const assignments = await Assignment.find({ classId: cls._id, date: { $gte: since } }).lean()
    const { statuses } = await classProgress(cls, assignments, [me])
    // A "bài nhiều phần" not finished comes with ALL its parts (the card shows which are left).
    for (const unit of unitsOf(assignments)) {
      if (unitStatusOf(unit, statuses, me)?.state !== 'missing') continue
      for (const a of unit.parts) out.push({ ...assignmentView(a), className: cls.name, status: statuses.get(String(a._id))!.get(me)! })
    }
  }
  out.sort((x, y) => new Date(x.dueAt).getTime() - new Date(y.dueAt).getTime())
  ok(res, out)
})

/**
 * Gives `items` to one lesson day of the class, all with the same due time. Every piece is
 * checked first (bundleProblem): nothing is given unless all are fine. Replies itself on a
 * problem and returns null.
 */
async function giveBundle(req: Request, res: Response, classId: string, date: string, dueAtRaw: string, items: BundleItem[], set?: BundleSet | null) {
  const ctx = await classFor(req, classId)
  if (!ctx) { notFound(res, 'Không tìm thấy lớp.'); return null }
  if (!ctx.isTeacher) { forbidden(res, 'Đây không phải lớp của bạn.'); return null }
  if (!isValidLessonDate(date)) { badRequest(res, 'Ngày học không hợp lệ.'); return null }
  const dueAt = new Date(dueAtRaw)
  if (Number.isNaN(dueAt.getTime()) || dueAt.getTime() <= Date.now()) { badRequest(res, 'Hạn nộp phải ở sau lúc này.'); return null }
  const [given, words] = await Promise.all([
    Assignment.find({ classId: ctx.cls._id, date }, 'kind').lean(),
    items.some((i) => DAY_WORD_KINDS.includes(i.kind)) ? VocabWord.find({ classId: ctx.cls._id, scope: 'class', date }, 'pos').lean() : Promise.resolve([]),
  ])
  const boxes = posBoxesOf(ctx.cls)
  const issue = bundleProblem(items, {
    given: given.map((g) => g.kind), dayWords: words.length, sortableWords: words.filter((w) => isSortable(w.pos, boxes)).length,
  }, set)
  if (issue) {
    if (/đã có bài loại này/.test(issue)) conflict(res, issue, 'DUPLICATE')
    else badRequest(res, issue)
    return null
  }
  // One insert: every piece is valid (checked above + schema), so they go in together.
  const setPart = set ? { setId: new Types.ObjectId(), setTitle: set.title?.trim() ?? '' } : {}
  const docs = await Assignment.insertMany(items.map((i) => ({
    classId: ctx.cls._id, date, kind: i.kind, ...(i.goal != null ? { goal: i.goal } : {}),
    title: i.title?.trim() ?? '', instructions: i.instructions?.trim() ?? '', dueAt, createdBy: ctx.userId, ...setPart,
  })))
  await logActivity({
    classId: ctx.cls._id, actorId: ctx.userId, actorRole: 'teacher', action: 'assignment.create',
    details: {
      date, dueAt, setTitle: set ? (set.title?.trim() || null) : undefined,
      items: docs.map((d) => ({ id: String(d._id), kind: d.kind, title: d.title, goal: d.goal ?? null })),
    },
  })
  return docs.map((d) => assignmentView(d.toObject()))
}

/** POST /api/assignments — one piece (kept for apps opened before "giỏ bài"). */
export const createAssignment = asyncHandler(async (req: Request, res: Response) => {
  const body = req.body as { classId: string; date: string; dueAt: string } & BundleItem
  const views = await giveBundle(req, res, body.classId, body.date, body.dueAt, [body])
  if (views) created(res, views[0])
})

/**
 * POST /api/classes/:id/assignments { date, dueAt, items, set? } — several pieces for one lesson
 * day at once; with `set` they are the parts of ONE "bài nhiều phần".
 */
export const createAssignmentBundle = asyncHandler(async (req: Request, res: Response) => {
  const body = req.body as { date: string; dueAt: string; items: BundleItem[]; set?: BundleSet }
  const views = await giveBundle(req, res, String(req.params.id), body.date, body.dueAt, body.items, body.set ?? null)
  if (views) created(res, views)
})

async function loadAssignment(req: Request, res: Response, need: 'teacher' | 'member') {
  const a = await Assignment.findById(req.params.id).lean()
  if (!a) { notFound(res, 'Không tìm thấy bài tập này (có thể cô đã xóa).'); return null }
  const ctx = await classFor(req, String(a.classId))
  if (!ctx || (need === 'teacher' ? !ctx.isTeacher : !ctx.isTeacher && !ctx.isStudent)) {
    forbidden(res, need === 'teacher' ? 'Đây không phải lớp của bạn.' : 'Bạn không ở trong lớp này.')
    return null
  }
  return { a, ...ctx }
}

/** Students of the class who have done (or handed in) this assignment. */
async function doneCount(loaded: { a: AssignmentLean; cls: Parameters<typeof classProgress>[0] & { studentIds: unknown[] } }) {
  const id = String(loaded.a._id)
  const { statuses } = await classProgress(loaded.cls, [loaded.a], loaded.cls.studentIds.map(String))
  return [...(statuses.get(id)?.values() ?? [])].filter((st) => st.state !== 'missing').length
}

/**
 * PUT /api/assignments/:id { title?, dueAt?, instructions?, goal?, setTitle? } — the due time and
 * `setTitle` of a "bài nhiều phần" are the whole set's: changed on every part.
 */
export const updateAssignment = asyncHandler(async (req: Request, res: Response) => {
  const loaded = await loadAssignment(req, res, 'teacher')
  if (!loaded) return
  const body = req.body as { title?: string; dueAt?: string; instructions?: string; goal?: number; setTitle?: string }
  if (body.setTitle !== undefined && !loaded.a.setId) { badRequest(res, 'Bài này không phải bài nhiều phần.'); return }
  const set: Record<string, unknown> = {}
  const whole: Record<string, unknown> = {}
  if (body.title !== undefined) set.title = body.title.trim()
  if (body.setTitle !== undefined) whole.setTitle = body.setTitle.trim()
  if (body.dueAt !== undefined) {
    const issue = dueChangeProblem(loaded.a.dueAt, body.dueAt, Date.now())
    if (issue) { badRequest(res, issue); return }
    whole.dueAt = new Date(body.dueAt)
  }
  if (body.instructions !== undefined) set.instructions = body.instructions.trim()
  if (body.goal !== undefined) {
    const issue = goalProblem(loaded.a.kind, body.goal) ?? goalChangeProblem(goalOf(loaded.a.kind, loaded.a.goal), body.goal, (await doneCount(loaded)) > 0)
    if (issue) { badRequest(res, issue); return }
    set.goal = body.goal
  }
  if (Object.keys(whole).length) {
    if (loaded.a.setId) await Assignment.updateMany({ setId: loaded.a.setId }, { $set: whole })
    else Object.assign(set, whole)
  }
  const updated = await Assignment.findOneAndUpdate({ _id: loaded.a._id }, { $set: set }, { new: true }).lean()
  const changes = changedFields(loaded.a as unknown as Record<string, unknown>, { ...set, ...whole })
  if (Object.keys(changes).length) {
    await logActivity({
      classId: loaded.a.classId, actorId: loaded.userId, actorRole: 'teacher', action: 'assignment.update',
      details: { assignmentId: String(loaded.a._id), date: loaded.a.date, kind: loaded.a.kind, title: loaded.a.title, setId: loaded.a.setId ? String(loaded.a.setId) : null, changes },
    })
  }
  ok(res, assignmentView(updated!))
})

/**
 * DELETE /api/assignments/:id — refused once a student has handed something in (their work would
 * be lost). A part of a "bài nhiều phần" deletes the WHOLE set (checked on every part).
 */
export const deleteAssignment = asyncHandler(async (req: Request, res: Response) => {
  const loaded = await loadAssignment(req, res, 'teacher')
  if (!loaded) return
  const parts = loaded.a.setId ? await Assignment.find({ setId: loaded.a.setId }).lean() : [loaded.a]
  const ids = parts.map((p) => p._id)
  const what = loaded.a.setId ? 'bài nhiều phần này' : 'bài này'
  const handedIn = await Submission.countDocuments({ assignmentId: { $in: ids }, $or: [{ submittedAt: { $ne: null } }, { 'photoIds.0': { $exists: true } }, { text: { $ne: '' } }] })
  if (handedIn) { conflict(res, `Đã có ${handedIn} em nộp ${what} — không xóa được (sẽ mất bài của các em). Có thể đổi hạn nộp.`, 'HAS_WORK'); return }
  // App kinds have no hand-in: deleting one somebody already finished would take their ⭐ back
  // (a part done counts too: the set's ⭐ would be gone with it).
  let done = 0
  for (const p of parts) if (isAutoKind(p.kind)) done = Math.max(done, await doneCount({ a: p, cls: loaded.cls }))
  if (done) { conflict(res, `Đã có ${done} em làm xong ${loaded.a.setId ? 'phần của ' : ''}${what} — không xóa được (các em sẽ mất ⭐ đã có). Có thể đổi hạn nộp.`, 'HAS_WORK'); return }
  // Logged BEFORE deleting: what was given stays on record.
  await logActivity({
    classId: loaded.a.classId, actorId: loaded.userId, actorRole: 'teacher', action: 'assignment.delete',
    details: { date: loaded.a.date, dueAt: loaded.a.dueAt, setTitle: loaded.a.setTitle || null, items: parts.map((p) => ({ id: String(p._id), kind: p.kind, title: p.title })) },
  })
  const drafts = await Submission.find({ assignmentId: { $in: ids } }, '_id').lean()
  await SubmissionPhoto.deleteMany({ submissionId: { $in: drafts.map((d) => d._id) } })
  await Submission.deleteMany({ assignmentId: { $in: ids } })
  await HomeworkCompletion.deleteMany({ assignmentId: { $in: ids } })
  await Assignment.deleteMany({ _id: { $in: ids } })
  ok(res, { id: String(loaded.a._id), ids: ids.map(String) })
})

/**
 * GET /api/classes/:id/homework-board?date= — the class's results for one lesson day:
 * every student × every assignment of that day (teacher only; shown on the TV too).
 */
export const homeworkBoard = asyncHandler(async (req: Request, res: Response) => {
  const ctx = await classFor(req, req.params.id)
  if (!ctx) { notFound(res, 'Không tìm thấy lớp.'); return }
  if (!ctx.isTeacher) { forbidden(res, 'Chỉ cô/thầy của lớp xem bảng kết quả.'); return }
  const { date } = req.query as { date: string }
  const [assignments, students] = await Promise.all([
    Assignment.find({ classId: ctx.cls._id, date }).sort({ dueAt: 1, _id: 1 }).lean(),
    User.find({ _id: { $in: ctx.cls.studentIds } }, 'name').lean(),
  ])
  const studentIds = students.map((s) => String(s._id))
  const { statuses, submissions, dayWordCount } = await classProgress(ctx.cls, assignments, studentIds)
  ok(res, {
    date,
    className: ctx.cls.name,
    dayWords: dayWordCount.get(date) ?? null,
    assignments: assignments.map((a) => ({ ...assignmentView(a), counts: countsOf(statuses.get(String(a._id))) })),
    students: students.map((s) => ({ id: String(s._id), name: s.name })).sort((x, y) => x.name.localeCompare(y.name, 'vi')),
    cells: Object.fromEntries(assignments.map((a) => {
      const id = String(a._id)
      return [id, Object.fromEntries(studentIds.map((sid) => [sid, { ...statuses.get(id)!.get(sid)!, submissionId: submissions.get(id)?.get(sid) ? String(submissions.get(id)!.get(sid)!._id) : null }]))]
    })),
  })
})

/**
 * GET /api/classes/:id/homework-followups — who the teacher should follow up: homework
 * past due (last FOLLOW_UP_DAYS days) with nothing done, or often late.
 */
export const homeworkFollowUpList = asyncHandler(async (req: Request, res: Response) => {
  const ctx = await classFor(req, req.params.id)
  if (!ctx) { notFound(res, 'Không tìm thấy lớp.'); return }
  if (!ctx.isTeacher) { forbidden(res, 'Đây không phải lớp của bạn.'); return }
  const now = Date.now()
  const [assignments, students] = await Promise.all([
    Assignment.find({ classId: ctx.cls._id, dueAt: { $gte: new Date(now - FOLLOW_UP_DAYS * 86_400_000), $lt: new Date(now) } }).lean(),
    User.find({ _id: { $in: ctx.cls.studentIds } }, 'name').lean(),
  ])
  // Every part of a set shares its due time, so the window takes whole sets.
  const { statuses } = await classProgress(ctx.cls, assignments, students.map((s) => String(s._id)))
  const units = unitsOf(assignments)
  const byId = new Map(units.map((u) => [u.id, u]))
  ok(res, {
    days: FOLLOW_UP_DAYS,
    students: homeworkFollowUps({
      // A "bài nhiều phần" counts once (unitsOf), named by the set.
      assignments: units.map((u) => ({ id: u.id, kind: u.parts[0].kind, date: u.date, dueAt: u.dueAt, set: u.isSet ? u.name : null })),
      students: students.map((s) => ({ id: String(s._id), name: s.name })),
      status: (unitId, s) => { const u = byId.get(unitId); return u ? unitStatusOf(u, statuses, s) : undefined },
      now,
    }),
  })
})

/** GET /api/assignments/:id/submissions — the teacher's grading view: every hand-in with its photos. */
export const listSubmissions = asyncHandler(async (req: Request, res: Response) => {
  const loaded = await loadAssignment(req, res, 'teacher')
  if (!loaded) return
  const subs = await Submission.find({ assignmentId: loaded.a._id, submittedAt: { $ne: null } }).sort({ submittedAt: 1 }).lean()
  const names = new Map((await User.find({ _id: { $in: subs.map((s) => s.studentId) } }, 'name').lean()).map((u) => [String(u._id), u.name]))
  const due = new Date(loaded.a.dueAt).getTime()
  ok(res, {
    assignment: assignmentView(loaded.a),
    submissions: subs.map((s) => ({
      ...submissionView(s as SubmissionLean)!, studentId: String(s.studentId), studentName: names.get(String(s.studentId)) ?? '',
      late: !!s.submittedAt && new Date(s.submittedAt).getTime() > due,
      // Teacher only (evidence): every "Nộp bài" and every grade this one replaced.
      handIns: (s.handIns ?? []).map((h) => ({ text: h.text, photoCount: h.photoCount, at: h.at })),
      gradeHistory: (s.gradeHistory ?? []).map((g) => ({ score: g.score, comment: g.comment, gradedAt: g.gradedAt })),
    })),
  })
})

/** PUT /api/submissions/:id/grade { score, comment } */
export const gradeSubmission = asyncHandler(async (req: Request, res: Response) => {
  const sub = await Submission.findById(req.params.id).lean()
  if (!sub || !sub.submittedAt) { notFound(res, 'Không tìm thấy bài nộp.'); return }
  const ctx = await classFor(req, String(sub.classId))
  if (!ctx?.isTeacher) { forbidden(res, 'Đây không phải lớp của bạn.'); return }
  const { score, comment } = req.body as { score: number; comment?: string }
  const issue = scoreProblem(score)
  if (issue) { badRequest(res, issue); return }
  const next = { score, comment: (comment ?? '').trim() }
  // A changed grade keeps the one it replaces (evidence: who graded what, when).
  const replaced = gradeChanged(sub, next)
  const updated = await Submission.findOneAndUpdate(
    { _id: sub._id },
    {
      $set: { ...next, gradedAt: new Date(), gradedBy: ctx.userId },
      ...(replaced ? { $push: { gradeHistory: { $each: [{ score: sub.score ?? null, comment: sub.comment ?? '', gradedAt: sub.gradedAt, gradedBy: sub.gradedBy ?? null }], $slice: -HISTORY_MAX } } } : {}),
    },
    { new: true },
  ).lean()
  if (!sub.gradedAt || replaced) {
    const a = await Assignment.findById(sub.assignmentId, 'date kind title').lean()
    await logActivity({
      classId: sub.classId, actorId: ctx.userId, actorRole: 'teacher', studentId: sub.studentId, action: 'submission.grade',
      details: {
        submissionId: String(sub._id), assignmentId: String(sub.assignmentId), date: a?.date, kind: a?.kind, title: a?.title,
        from: sub.gradedAt ? { score: sub.score ?? null, comment: sub.comment ?? '' } : null, to: next,
      },
    })
  }
  ok(res, submissionView(updated as SubmissionLean))
})

// ─── The student's hand-in ───────────────────────────────────────────────────

async function loadForHandIn(req: Request, res: Response) {
  const loaded = await loadAssignment(req, res, 'member')
  if (!loaded) return null
  if (!loaded.isStudent) { forbidden(res, 'Chỉ học sinh nộp bài.'); return null }
  if (isAutoKind(loaded.a.kind)) { badRequest(res, 'Bài này app tự ghi nhận khi em học — không cần nộp.'); return null }
  const sub = await Submission.findOne({ assignmentId: loaded.a._id, studentId: loaded.userId }).lean()
  if (sub?.gradedAt) { conflict(res, 'Cô đã chấm bài này rồi, em không sửa được nữa.', 'GRADED'); return null }
  return { ...loaded, sub }
}

/** GET /api/assignments/:id — one assignment; a student also gets their own hand-in and status. */
export const getAssignment = asyncHandler(async (req: Request, res: Response) => {
  const loaded = await loadAssignment(req, res, 'member')
  if (!loaded) return
  if (!loaded.isStudent) { ok(res, { ...assignmentView(loaded.a), className: loaded.cls.name }); return }
  // A part of a "bài nhiều phần": the other parts come too (the page says what is left).
  const parts = loaded.a.setId ? await Assignment.find({ setId: loaded.a.setId }).sort({ _id: 1 }).lean() : [loaded.a]
  const { statuses, submissions } = await classProgress(loaded.cls, parts, [loaded.userId])
  const id = String(loaded.a._id)
  const unit = loaded.a.setId ? unitsOf(parts)[0] : null
  ok(res, {
    ...assignmentView(loaded.a), className: loaded.cls.name,
    status: statuses.get(id)?.get(loaded.userId), submission: submissionView(submissions.get(id)?.get(loaded.userId)),
    set: unit ? {
      id: unit.id, name: unit.name, status: unitStatusOf(unit, statuses, loaded.userId),
      parts: unit.parts.map((p) => ({ ...assignmentView(p), status: statuses.get(String(p._id))?.get(loaded.userId) })),
    } : null,
  })
})

/** POST /api/assignments/:id/submission-photos { data } — add one photo (already shrunk on the device). */
export const addSubmissionPhoto = asyncHandler(async (req: Request, res: Response) => {
  const ctx = await loadForHandIn(req, res)
  if (!ctx) return
  if (ctx.a.kind !== 'photo') { badRequest(res, 'Bài này không nộp bằng ảnh.'); return }
  if ((ctx.sub?.photoIds.length ?? 0) >= HOMEWORK_LIMITS.photos) { badRequest(res, `Mỗi bài tối đa ${HOMEWORK_LIMITS.photos} ảnh.`); return }
  const body = req.body as { data: string; evidence?: string }
  const bytes = Buffer.from(body.data, 'base64')
  const issue = imageProblem(bytes, HOMEWORK_LIMITS.photoMaxBytes)
  if (issue) { badRequest(res, issue); return }
  const evidence = body.evidence ? Buffer.from(body.evidence, 'base64') : null
  const evidenceIssue = evidence && imageProblem(evidence, EVIDENCE_PHOTO_MAX_BYTES)
  if (evidenceIssue) { badRequest(res, evidenceIssue); return }
  // Only full-size photos count: evidence copies are small (kept 180 days, evidenceRules.ts).
  // Photos students hand in on their own have their own limit (promiseRules.ts): they never take homework's room.
  if (await SubmissionPhoto.countDocuments({ classId: ctx.cls._id, shrunkAt: null, owner: { $ne: 'self' } }) >= HOMEWORK_LIMITS.photosPerClass) {
    conflict(res, 'Lớp đã đầy chỗ lưu ảnh bài nộp — báo cô nhé.', 'PHOTO_LIMIT')
    return
  }
  const sub = ctx.sub ?? (await Submission.findOneAndUpdate(
    { assignmentId: ctx.a._id, studentId: ctx.userId },
    { $setOnInsert: { classId: ctx.cls._id, text: '', photoIds: [], comment: '' } },
    { upsert: true, new: true },
  ).lean())!
  const photo = await SubmissionPhoto.create({
    submissionId: sub._id, classId: ctx.cls._id, studentId: ctx.userId, mime: sniffImageType(bytes)!, data: bytes, size: bytes.length,
    evidence: evidence ? { mime: sniffImageType(evidence)!, data: evidence, size: evidence.length } : null,
  })
  // Only while still ungraded and below the limit (two uploads at once cannot make 4).
  const updated = await Submission.findOneAndUpdate(
    { _id: sub._id, gradedAt: null, [`photoIds.${HOMEWORK_LIMITS.photos - 1}`]: { $exists: false } },
    { $push: { photoIds: photo._id } },
    { new: true },
  ).lean()
  if (!updated) {
    await SubmissionPhoto.deleteOne({ _id: photo._id })
    conflict(res, `Mỗi bài tối đa ${HOMEWORK_LIMITS.photos} ảnh.`, 'PHOTO_LIMIT')
    return
  }
  created(res, submissionView(updated as SubmissionLean))
})

/** DELETE /api/submission-photos/:id — the student removes one of their photos (until graded). */
export const removeSubmissionPhoto = asyncHandler(async (req: Request, res: Response) => {
  const photo = await SubmissionPhoto.findById(req.params.id, 'submissionId studentId owner').lean()
  // A self-made hand-in is sent once and then nobody changes it (selfStudyController.ts).
  if (!photo || photo.owner === 'self' || String(photo.studentId) !== userOf(req).id) { notFound(res, 'Không tìm thấy ảnh.'); return }
  const updated = await Submission.findOneAndUpdate({ _id: photo.submissionId, gradedAt: null }, { $pull: { photoIds: photo._id } }, { new: true }).lean()
  if (!updated) { conflict(res, 'Cô đã chấm bài này rồi, em không sửa được nữa.', 'GRADED'); return }
  await SubmissionPhoto.deleteOne({ _id: photo._id })
  ok(res, submissionView(updated as SubmissionLean))
})

/** PUT /api/assignments/:id/submission { text } — "Nộp bài" (again: changes it, until graded). */
export const handIn = asyncHandler(async (req: Request, res: Response) => {
  const ctx = await loadForHandIn(req, res)
  if (!ctx) return
  const text = ((req.body as { text?: string }).text ?? '').trim()
  const issue = handInProblem(ctx.a.kind, ctx.sub?.photoIds.length ?? 0, text)
  if (issue) { badRequest(res, issue); return }
  const updated = await Submission.findOneAndUpdate(
    { assignmentId: ctx.a._id, studentId: ctx.userId, gradedAt: null },
    { $set: { text }, $setOnInsert: { classId: ctx.cls._id, photoIds: [], comment: '' } },
    { upsert: true, new: true },
  ).lean()
  // Lateness is judged on the FIRST hand-in: changing it later does not make it late.
  const now = new Date()
  const first = !updated!.submittedAt
  if (first) await Submission.updateOne({ _id: updated!._id, submittedAt: null }, { $set: { submittedAt: now } })
  // Every press of "Nộp bài" is kept (what was handed in, when) — a later change does not erase it.
  await Submission.updateOne({ _id: updated!._id }, { $push: { handIns: { $each: [{ text, photoCount: updated!.photoIds.length, at: now }], $slice: -HISTORY_MAX } } })
  await logActivity({
    classId: ctx.cls._id, actorId: ctx.userId, actorRole: 'student', studentId: ctx.userId, action: 'submission.handIn',
    details: {
      submissionId: String(updated!._id), assignmentId: String(ctx.a._id), date: ctx.a.date, kind: ctx.a.kind, title: ctx.a.title,
      again: !first, textLength: text.length, photoCount: updated!.photoIds.length, late: now.getTime() > new Date(ctx.a.dueAt).getTime() && first,
    },
  })
  // The last piece of the day handed in on time can earn the day's blind box.
  const earnedBoxes = await grantHomeworkBoxes(ctx.userId)
  ok(res, { ...submissionView(await Submission.findById(updated!._id).lean() as SubmissionLean), earnedBoxes })
})

/** GET /api/submission-photos/:id?s= — a photo for an <img>; the signed address is the permission. */
export const getSubmissionPhoto = asyncHandler(async (req: Request, res: Response) => {
  if (!isValidPhotoSignature(req.params.id, (req.query as { s?: string }).s)) { notFound(res, 'Không tìm thấy ảnh.'); return }
  const photo = await SubmissionPhoto.findById(req.params.id, 'mime data').lean()
  if (!photo) { notFound(res, 'Ảnh này đã được xóa.'); return }
  const raw = photo.data as unknown
  const data = Buffer.isBuffer(raw) ? raw : Buffer.from((raw as { buffer: Uint8Array }).buffer)
  res.set({ 'Content-Type': photo.mime, 'Content-Length': String(data.length), 'Cache-Control': 'private, max-age=31536000, immutable', 'Content-Disposition': 'inline' })
  res.end(data)
})

