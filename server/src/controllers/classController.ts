import crypto from 'node:crypto'
import type { Request, Response } from 'express'
import bcrypt from 'bcryptjs'
import { Types } from 'mongoose'
import { ClassModel, type IClass } from '../models/Class.js'
import { User } from '../models/User.js'
import { RefreshToken } from '../models/RefreshToken.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { ok, created, badRequest, forbidden, notFound } from '../utils/response.js'
import { generateJoinCode, isJoinCodeShape, normalizeJoinCode, passwordProblem } from '../utils/accountRules.js'
import type { AuthRequest } from '../middleware/auth.js'
import { logActivity } from '../services/activityLog.js'
import { changedFields } from '../utils/evidenceRules.js'
import { cleanPosBoxes, posBoxesOf } from '../utils/posSortRules.js'

const userOf = (req: Request) => (req as AuthRequest).user!

/** Write with a fresh unique join code, retrying on the rare collision. */
async function withUniqueCode<T>(write: (code: string) => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await write(generateJoinCode((n) => crypto.randomInt(n)))
    } catch (err) {
      if ((err as { code?: number })?.code !== 11000 || attempt >= 5) throw err
    }
  }
}

function teacherView(cls: Pick<IClass, 'name' | 'joinCode' | 'archived' | 'studentIds' | 'createdAt' | 'posBoxes' | 'leaderboardOn'> & { _id: unknown }) {
  return {
    id: String(cls._id), name: cls.name, joinCode: cls.joinCode, archived: cls.archived,
    studentCount: cls.studentIds.length, createdAt: cls.createdAt, posBoxes: posBoxesOf(cls),
    leaderboardOn: cls.leaderboardOn !== false,
  }
}

type WithTeacher = { teacherId: { name: string } | null }

/** GET /api/classes — teacher: classes they teach; student: classes they joined. */
export const listClasses = asyncHandler(async (req: Request, res: Response) => {
  const user = userOf(req)
  if (user.role === 'teacher') {
    const classes = await ClassModel.find({ teacherId: user.id }).sort({ archived: 1, createdAt: -1 }).lean()
    ok(res, classes.map(teacherView))
    return
  }
  const classes = await ClassModel.find({ studentIds: user.id }).populate<WithTeacher>('teacherId', 'name').lean()
  ok(res, classes.map((c) => ({ id: String(c._id), name: c.name, teacherName: c.teacherId?.name ?? '', archived: c.archived })))
})

/** POST /api/classes */
export const createClass = asyncHandler(async (req: Request, res: Response) => {
  const user = userOf(req)
  const cls = await withUniqueCode((joinCode) => ClassModel.create({ name: req.body.name, teacherId: user.id, joinCode }))
  await logActivity({ classId: cls._id, actorId: user.id, actorRole: 'teacher', action: 'class.create', details: { name: cls.name } })
  created(res, teacherView(cls))
})

async function ownClass(req: Request, res: Response) {
  const cls = await ClassModel.findById(req.params.id)
  if (!cls) { notFound(res, 'Không tìm thấy lớp.'); return null }
  if (String(cls.teacherId) !== userOf(req).id) { forbidden(res, 'Đây không phải lớp của bạn.'); return null }
  return cls
}

/** GET /api/classes/:id — teacher sees the student list; student sees the basics. */
export const getClass = asyncHandler(async (req: Request, res: Response) => {
  const user = userOf(req)
  if (user.role === 'student') {
    const cls = await ClassModel.findOne({ _id: req.params.id, studentIds: user.id }).populate<WithTeacher>('teacherId', 'name').lean()
    if (!cls) { notFound(res, 'Không tìm thấy lớp.'); return }
    ok(res, { id: String(cls._id), name: cls.name, teacherName: cls.teacherId?.name ?? '', archived: cls.archived, posBoxes: posBoxesOf(cls), leaderboardOn: cls.leaderboardOn !== false })
    return
  }
  const cls = await ownClass(req, res)
  if (!cls) return
  const students = await User.find({ _id: { $in: cls.studentIds } }).select('name username createdAt cardIssuedAt +picture').sort({ name: 1 }).lean()
  ok(res, {
    ...teacherView(cls),
    // Login card status (familyController): the animal itself never leaves the server.
    students: students.map((s) => ({
      id: String(s._id), name: s.name, username: s.username, joinedAt: s.createdAt,
      cardIssuedAt: s.cardIssuedAt ?? null, hasPicture: !!s.picture,
    })),
  })
})

/** PUT /api/classes/:id — rename / archive / boxes of the "Xếp loại từ" exercise / leaderboard on-off. */
export const updateClass = asyncHandler(async (req: Request, res: Response) => {
  const cls = await ownClass(req, res)
  if (!cls) return
  const { name, archived, posBoxes, leaderboardOn } = req.body as { name?: string; archived?: boolean; posBoxes?: string[]; leaderboardOn?: boolean }
  const before = { name: cls.name, archived: cls.archived, posBoxes: posBoxesOf(cls), leaderboardOn: cls.leaderboardOn !== false }
  if (posBoxes !== undefined) {
    const boxes = cleanPosBoxes(posBoxes)
    if (!boxes) { badRequest(res, 'Chọn từ 2 đến 4 loại từ khác nhau.'); return }
    cls.posBoxes = boxes
  }
  if (name !== undefined) cls.name = name
  if (archived !== undefined) cls.archived = archived
  if (leaderboardOn !== undefined) cls.leaderboardOn = leaderboardOn
  await cls.save()
  const changes = changedFields(before, { name, archived, posBoxes: posBoxes !== undefined ? posBoxesOf(cls) : undefined, leaderboardOn })
  if (Object.keys(changes).length) await logActivity({ classId: cls._id, actorId: userOf(req).id, actorRole: 'teacher', action: 'class.update', details: { changes } })
  ok(res, teacherView(cls))
})

/** POST /api/classes/:id/join-code — new code; the old one stops working (for a leaked code). */
export const regenerateJoinCode = asyncHandler(async (req: Request, res: Response) => {
  const cls = await ownClass(req, res)
  if (!cls) return
  const updated = await withUniqueCode((joinCode) =>
    ClassModel.findOneAndUpdate({ _id: cls._id }, { $set: { joinCode } }, { new: true }))
  await logActivity({ classId: cls._id, actorId: userOf(req).id, actorRole: 'teacher', action: 'class.joinCode', details: { from: cls.joinCode, to: updated!.joinCode } })
  ok(res, teacherView(updated!))
})

/** DELETE /api/classes/:id/students/:studentId — remove from class (the account is kept). */
export const removeStudent = asyncHandler(async (req: Request, res: Response) => {
  const cls = await ownClass(req, res)
  if (!cls) return
  const studentId = req.params.studentId
  if (!cls.studentIds.some((id) => String(id) === studentId)) { notFound(res, 'Học sinh không có trong lớp.'); return }
  const student = await User.findById(studentId, 'name username').lean()
  await logActivity({ classId: cls._id, actorId: userOf(req).id, actorRole: 'teacher', studentId, action: 'class.removeStudent', details: { name: student?.name ?? '', username: student?.username ?? '' } })
  await ClassModel.updateOne({ _id: cls._id }, { $pull: { studentIds: new Types.ObjectId(studentId) } })
  ok(res, { removed: studentId })
})

/** PUT /api/classes/:id/students/:studentId/password — teacher sets a new password
 *  for a child who forgot it. Logs the child out on every device. */
export const resetStudentPassword = asyncHandler(async (req: Request, res: Response) => {
  const cls = await ownClass(req, res)
  if (!cls) return
  const studentId = req.params.studentId
  if (!cls.studentIds.some((id) => String(id) === studentId)) { notFound(res, 'Học sinh không có trong lớp.'); return }
  const problem = passwordProblem(req.body.password, 'student')
  if (problem) { badRequest(res, problem); return }
  await User.updateOne({ _id: studentId, role: 'student' }, { $set: { passwordHash: await bcrypt.hash(req.body.password, 10) } })
  await RefreshToken.updateMany({ userId: studentId, revokedAt: { $exists: false } }, { $set: { revokedAt: new Date() } })
  await RefreshToken.updateMany({ userId: studentId, graceUntil: { $exists: true } }, { $unset: { graceUntil: 1 } })
  // Never the password itself — only that it was reset, by whom, when.
  await logActivity({ classId: cls._id, actorId: userOf(req).id, actorRole: 'teacher', studentId, action: 'class.resetPassword' })
  ok(res, { reset: true })
})

/** GET /api/join-codes/:code — public preview: "you are joining class X of teacher Y". */
export const previewJoinCode = asyncHandler(async (req: Request, res: Response) => {
  const code = normalizeJoinCode(req.params.code)
  const cls = isJoinCodeShape(code)
    ? await ClassModel.findOne({ joinCode: code, archived: false }).populate<WithTeacher>('teacherId', 'name').lean()
    : null
  if (!cls) { notFound(res, 'Mã lớp không đúng hoặc lớp đã đóng.'); return }
  ok(res, { className: cls.name, teacherName: cls.teacherId?.name ?? '' })
})

/** POST /api/class-memberships — a logged-in student joins another class. */
export const joinClass = asyncHandler(async (req: Request, res: Response) => {
  const user = userOf(req)
  const cls = await ClassModel.findOne({ joinCode: normalizeJoinCode(req.body.joinCode), archived: false })
  if (!cls) { notFound(res, 'Mã lớp không đúng hoặc lớp đã đóng.'); return }
  const already = cls.studentIds.some((id) => String(id) === user.id)
  if (!already) {
    await ClassModel.updateOne({ _id: cls._id }, { $addToSet: { studentIds: user.id } })
    await logActivity({ classId: cls._id, actorId: user.id, actorRole: 'student', studentId: user.id, action: 'class.join' })
  }
  created(res, { id: String(cls._id), name: cls.name, alreadyMember: already })
})
