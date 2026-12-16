/**
 * "Em tự học" (đợt 13 bước 5, utils/promiseRules.ts): goals students set for themselves and work
 * they hand in without being asked. Gives no ⭐ and no boxes; nothing here is ever deleted or edited.
 */
import type { Request, Response } from 'express'
import { Types } from 'mongoose'
import { ClassModel } from '../models/Class.js'
import { SubmissionPhoto } from '../models/Homework.js'
import { SelfWork, StudentGoal, type ISelfWork } from '../models/SelfStudy.js'
import { User } from '../models/User.js'
import { VocabWord } from '../models/VocabWord.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { badRequest, conflict, created, forbidden, notFound, ok } from '../utils/response.js'
import { EVIDENCE_PHOTO_MAX_BYTES, HISTORY_MAX } from '../utils/evidenceRules.js'
import { HOMEWORK_LIMITS, isHearable } from '../utils/homeworkRules.js'
import { imageProblem, sniffImageType } from '../utils/imageRules.js'
import { photoUrlOf } from '../utils/imageSign.js'
import {
  SELF_WORK_LIMITS, goalName, goalProblem, goalWhen, isCancelled, reviewChanged, reviewProblem, selfWorkProblem, type GoalRule, type NewGoal,
} from '../utils/promiseRules.js'
import { dayInZone } from '../utils/srsRules.js'
import { isValidLessonDate } from '../utils/vocabRules.js'
import { logActivity } from '../services/activityLog.js'
import { loadGoals, type StudentGoals } from '../services/studentGoals.js'
import type { AuthRequest } from '../middleware/auth.js'

const WORKS_LISTED = 100

/** The class, and whether the caller is its teacher or a student in it. Answers the request itself when neither. */
async function classFor(req: Request, res: Response, classId: string) {
  const cls = await ClassModel.findById(classId, 'name teacherId studentIds').lean()
  if (!cls) { notFound(res, 'Không tìm thấy lớp.'); return null }
  const user = (req as AuthRequest).user!
  const isTeacher = user.role === 'teacher' && String(cls.teacherId) === user.id
  const isStudent = user.role === 'student' && cls.studentIds.some((s) => String(s) === user.id)
  if (!isTeacher && !isStudent) { forbidden(res, user.role === 'teacher' ? 'Đây không phải lớp của bạn.' : 'Em không ở trong lớp này.'); return null }
  return { cls, isStudent, userId: user.id }
}

const isDuplicate = (err: unknown) => (err as { code?: number })?.code === 11000
/** A goal stopped the day it was made counts for nothing: only the record and the log show it. */
const visible = (s: StudentGoals | undefined): StudentGoals => ({
  goals: (s?.goals ?? []).filter((g) => g.state !== 'cancelled'), streak: s?.streak ?? 0, kept: s?.kept ?? 0, settled: s?.settled ?? 0,
})
const myWords = (classId: unknown, studentId: string) => ({ classId, $or: [{ scope: 'class' }, { scope: 'student', studentId }] })

/** What the student's card shows. */
async function studentGoals(classId: unknown, studentId: string) {
  const [goals, words] = await Promise.all([loadGoals(classId, [studentId]), VocabWord.countDocuments(myWords(classId, studentId))])
  return { today: dayInZone(new Date()), words, ...visible(goals.get(studentId)) }
}

// ─── Goals ───────────────────────────────────────────────────────────────────

/** GET /api/classes/:id/goals — student: their own; teacher: every student of the class who has any. */
export const listGoals = asyncHandler(async (req: Request, res: Response) => {
  const ctx = await classFor(req, res, req.params.id)
  if (!ctx) return
  if (ctx.isStudent) { ok(res, await studentGoals(ctx.cls._id, ctx.userId)); return }
  const [goals, names] = await Promise.all([
    loadGoals(ctx.cls._id, ctx.cls.studentIds.map(String)),
    User.find({ _id: { $in: ctx.cls.studentIds } }, 'name').lean(),
  ])
  ok(res, {
    today: dayInZone(new Date()),
    students: names.map((u) => ({ studentId: String(u._id), name: u.name, ...visible(goals.get(String(u._id))) }))
      .filter((s) => s.goals.length).sort((a, b) => a.name.localeCompare(b.name, 'vi')),
  })
})

/** POST /api/classes/:id/goals — the student makes a promise. */
export const createGoal = asyncHandler(async (req: Request, res: Response) => {
  const ctx = await classFor(req, res, req.params.id)
  if (!ctx) return
  const body = req.body as NewGoal & { clientId: string }
  const today = dayInZone(new Date())
  if (await StudentGoal.exists({ studentId: ctx.userId, clientId: body.clientId })) { ok(res, await studentGoals(ctx.cls._id, ctx.userId)); return }
  if (![body.from, body.to, body.lessonDate].every((d) => !d || isValidLessonDate(d))) { badRequest(res, 'Ngày không hợp lệ.'); return }
  const listen = body.kind === 'listenDay'
  const [goals, words, dayWords] = await Promise.all([
    StudentGoal.find({ classId: ctx.cls._id, studentId: ctx.userId, to: { $gte: today } }).lean() as unknown as Promise<GoalRule[]>,
    VocabWord.countDocuments(myWords(ctx.cls._id, ctx.userId)),
    listen && body.lessonDate ? VocabWord.find({ classId: ctx.cls._id, scope: 'class', date: body.lessonDate }, 'word').lean() : [],
  ])
  const hearable = dayWords.filter((w) => isHearable(w.word))
  const issue = goalProblem(body, { today, words, dayWords: hearable.length, goals })
  if (issue) { badRequest(res, issue); return }
  const goal = {
    kind: body.kind, from: listen ? today : body.from ?? today, to: body.to, perDay: listen ? null : body.perDay, lessonDate: listen ? body.lessonDate : null,
  }
  try {
    const doc = await StudentGoal.create({ ...goal, clientId: body.clientId, classId: ctx.cls._id, studentId: ctx.userId, wordIds: hearable.map((w) => w._id), createdOn: today })
    await logActivity({
      classId: ctx.cls._id, actorId: ctx.userId, actorRole: 'student', studentId: ctx.userId, action: 'goal.create',
      details: { goalId: String(doc._id), name: goalName(goal), when: goalWhen(goal), ...goal },
    })
  } catch (err) {
    // The same tap sent twice at once: the other one was saved.
    if (!isDuplicate(err)) throw err
  }
  created(res, await studentGoals(ctx.cls._id, ctx.userId))
})

/** PATCH /api/goals/:id { stopped: true } — stop a running goal (its days up to today still count). */
export const stopGoal = asyncHandler(async (req: Request, res: Response) => {
  const userId = (req as AuthRequest).user!.id
  const goal = await StudentGoal.findOne({ _id: req.params.id, studentId: userId }).lean()
  if (!goal) { notFound(res, 'Không tìm thấy lời hứa này.'); return }
  const ctx = await classFor(req, res, String(goal.classId))
  if (!ctx) return
  const today = dayInZone(new Date())
  if (goal.to < today) { conflict(res, 'Lời hứa này đã hết hạn rồi.', 'ENDED'); return }
  // Only the first stop is written: pressing again cannot move the day.
  const stopped = await StudentGoal.findOneAndUpdate({ _id: goal._id, stoppedOn: null }, { $set: { stoppedOn: today } }, { new: true }).lean()
  if (stopped) {
    await logActivity({
      classId: goal.classId, actorId: userId, actorRole: 'student', studentId: userId, action: 'goal.stop',
      details: { goalId: String(goal._id), name: goalName(goal), when: goalWhen(goal), cancelled: isCancelled({ from: goal.from, createdOn: goal.createdOn, stoppedOn: today }) },
    })
  }
  ok(res, await studentGoals(goal.classId, userId))
})

// ─── "Bài em tự nộp" ─────────────────────────────────────────────────────────

type SelfWorkLean = Pick<ISelfWork, 'title' | 'text' | 'photoIds' | 'photoCount' | 'submittedAt' | 'score' | 'comment' | 'reviewedAt' | 'photosDeletedAt' | 'reviewHistory' | 'studentId'> & { _id: Types.ObjectId }
const workView = (w: SelfWorkLean) => ({
  id: String(w._id), title: w.title, text: w.text ?? '', submittedAt: w.submittedAt,
  photos: (w.photoIds ?? []).map((p) => ({ id: String(p), url: photoUrlOf(p) })), photosDeletedAt: w.photosDeletedAt ?? null,
  score: w.score ?? null, comment: w.comment ?? '', reviewedAt: w.reviewedAt ?? null,
})

/** GET /api/classes/:id/self-works — student: their own; teacher: the class's, not looked at yet first (oldest first). */
export const listSelfWorks = asyncHandler(async (req: Request, res: Response) => {
  const ctx = await classFor(req, res, req.params.id)
  if (!ctx) return
  if (ctx.isStudent) {
    const works = await SelfWork.find({ classId: ctx.cls._id, studentId: ctx.userId }).sort({ submittedAt: -1 }).limit(WORKS_LISTED).lean()
    ok(res, { items: works.map((w) => workView(w as SelfWorkLean)) })
    return
  }
  const inClass = { classId: ctx.cls._id, studentId: { $in: ctx.cls.studentIds } }
  const [waiting, seen, names] = await Promise.all([
    SelfWork.find({ ...inClass, reviewedAt: null }).sort({ submittedAt: 1 }).limit(WORKS_LISTED).lean(),
    SelfWork.find({ ...inClass, reviewedAt: { $ne: null } }).sort({ submittedAt: -1 }).limit(WORKS_LISTED).lean(),
    User.find({ _id: { $in: ctx.cls.studentIds } }, 'name').lean(),
  ])
  const nameOf = new Map(names.map((u) => [String(u._id), u.name]))
  ok(res, {
    items: [...waiting, ...seen].map((w) => ({ ...workView(w as SelfWorkLean), studentId: String(w.studentId), studentName: nameOf.get(String(w.studentId)) ?? '' })),
  })
})

/** POST /api/classes/:id/self-works { clientId, title, text, photos } — handed in once, in one request. */
export const createSelfWork = asyncHandler(async (req: Request, res: Response) => {
  const ctx = await classFor(req, res, req.params.id)
  if (!ctx) return
  const body = req.body as { clientId: string; title: string; text: string; photos: { data: string; evidence?: string }[] }
  const already = () => SelfWork.findOne({ studentId: ctx.userId, clientId: body.clientId }).lean()
  const sent = await already()
  if (sent) { ok(res, workView(sent as SelfWorkLean)); return }

  const now = new Date()
  const day = dayInZone(now)
  const mine = { classId: ctx.cls._id, studentId: new Types.ObjectId(ctx.userId) }
  const [today, waiting] = await Promise.all([SelfWork.countDocuments({ ...mine, day }), SelfWork.countDocuments({ ...mine, reviewedAt: null })])
  const title = body.title.trim()
  const text = body.text.trim()
  const issue = selfWorkProblem({ title, text, photos: body.photos.length }, { today, waiting })
  if (issue) { badRequest(res, issue); return }

  const workId = new Types.ObjectId()
  const photos = []
  for (const p of body.photos) {
    const bytes = Buffer.from(p.data, 'base64')
    const small = p.evidence ? Buffer.from(p.evidence, 'base64') : null
    const bad = imageProblem(bytes, HOMEWORK_LIMITS.photoMaxBytes) ?? (small && imageProblem(small, EVIDENCE_PHOTO_MAX_BYTES))
    if (bad) { badRequest(res, bad); return }
    photos.push({
      submissionId: workId, owner: 'self' as const, ...mine, mime: sniffImageType(bytes)!, data: bytes, size: bytes.length,
      evidence: small ? { mime: sniffImageType(small)!, data: small, size: small.length } : null,
    })
  }
  if (photos.length && await SubmissionPhoto.countDocuments({ classId: ctx.cls._id, owner: 'self', shrunkAt: null }) + photos.length > SELF_WORK_LIMITS.photosPerClass) {
    conflict(res, 'Lớp đã đầy chỗ lưu ảnh tự nộp. Em nộp bài viết, hoặc báo cô nhé.', 'PHOTO_LIMIT')
    return
  }
  // Photos first: a hand-in never points at a photo that was not saved. Anything failing after removes them.
  let work: ISelfWork
  try {
    const saved = photos.length ? await SubmissionPhoto.insertMany(photos) : []
    work = await SelfWork.create({ _id: workId, clientId: body.clientId, ...mine, title, text, photoIds: saved.map((p) => p._id), photoCount: saved.length, submittedAt: now, day })
  } catch (err) {
    await SubmissionPhoto.deleteMany({ submissionId: workId })
    // The same hand-in sent twice at once: the other one was saved.
    const other = isDuplicate(err) ? await already() : null
    if (!other) throw err
    ok(res, workView(other as SelfWorkLean))
    return
  }
  await logActivity({
    classId: ctx.cls._id, actorId: ctx.userId, actorRole: 'student', studentId: ctx.userId, action: 'selfWork.handIn',
    details: { selfWorkId: String(workId), title, textLength: text.length, photoCount: work.photoCount },
  })
  created(res, workView(work as unknown as SelfWorkLean))
})

/** PUT /api/self-works/:id/review { score | null, comment } — the class's teacher looked at it. */
export const reviewSelfWork = asyncHandler(async (req: Request, res: Response) => {
  const work = await SelfWork.findById(req.params.id).lean()
  if (!work) { notFound(res, 'Không tìm thấy bài này.'); return }
  const ctx = await classFor(req, res, String(work.classId))
  if (!ctx) return
  const body = req.body as { score: number | null; comment: string }
  const issue = reviewProblem(body.score)
  if (issue) { badRequest(res, issue); return }
  const next = { score: body.score, comment: body.comment.trim() }
  const replaced = reviewChanged(work, next)
  // The same review saved again changes nothing (the time she first looked stays).
  if (work.reviewedAt && !replaced) { ok(res, workView(work as SelfWorkLean)); return }
  const updated = await SelfWork.findOneAndUpdate(
    { _id: work._id },
    {
      $set: { ...next, reviewedAt: new Date(), reviewedBy: ctx.userId },
      ...(replaced ? { $push: { reviewHistory: { $each: [{ score: work.score ?? null, comment: work.comment ?? '', reviewedAt: work.reviewedAt, reviewedBy: work.reviewedBy ?? null }], $slice: -HISTORY_MAX } } } : {}),
    },
    { new: true },
  ).lean()
  await logActivity({
    classId: work.classId, actorId: ctx.userId, actorRole: 'teacher', studentId: work.studentId, action: 'selfWork.review',
    details: { selfWorkId: String(work._id), title: work.title, from: replaced ? { score: work.score ?? null, comment: work.comment ?? '' } : null, to: next },
  })
  ok(res, workView(updated as SelfWorkLean))
})
