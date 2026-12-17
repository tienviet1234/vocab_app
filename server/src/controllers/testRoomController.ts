import type { Request, Response } from 'express'
import jwt from 'jsonwebtoken'
import { env } from '../config/env.js'
import { ClassModel } from '../models/Class.js'
import { User } from '../models/User.js'
import { Test, TestAttempt, TestEntry } from '../models/Test.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { badRequest, conflict, fail, forbidden, notFound, ok } from '../utils/response.js'
import { hashToken } from '../utils/tokens.js'
import { afterWrongPicture, pictureLockMinutes } from '../utils/familyRules.js'
import {
  ROOM_PICTURE_MAX_FAILS, ROOM_SESSION_MS, ROOM_TICKET_MS, acceptedSteps, codeFromDigest, roomCodeMsLeft, roomStep,
} from '../utils/roomRules.js'
import { logActivity } from '../services/activityLog.js'
import type { AuthRequest } from '../middleware/auth.js'
import { issueSession } from './authController.js'
import { liveOf, roomStateOf, teacherTest, testView, type AttemptLean, type TestLean } from './testController.js'

const userOf = (req: Request) => (req as AuthRequest).user!

/** The room's code in one 30-second step: worked out from the server's secret, never stored. */
const codeOf = (testId: unknown, step: number) => codeFromDigest(hashToken(`room:${String(testId)}:${step}`))

/** After a right code: this browser may pick a name in that room for a few minutes. */
const signTicket = (testId: string) => jwt.sign({ room: testId }, env.JWT_ACCESS_SECRET, { expiresIn: ROOM_TICKET_MS / 1000, audience: 'room' })
function testIdOfTicket(ticket: string): string | null {
  try { return (jwt.verify(ticket, env.JWT_ACCESS_SECRET, { audience: 'room' }) as { room?: string }).room ?? null } catch { return null }
}
const TICKET_GONE = 'Hết thời gian chọn tên. Em quét lại mã trên bảng nhé.'

/** The open room a ticket is for (answers the request itself when there is none). */
async function roomOfTicket(req: Request, res: Response) {
  const id = testIdOfTicket((req.body as { ticket: string }).ticket)
  const t = id ? ((await Test.findOne({ _id: id, room: true }).lean()) as unknown as TestLean | null) : null
  if (!t) { conflict(res, TICKET_GONE, 'ROOM_TICKET'); return null }
  if (roomStateOf(t, Date.now()) === 'closed') { conflict(res, 'Bài kiểm tra đã đóng.', 'TEST_CLOSED'); return null }
  return t
}
const enter = (t: TestLean, studentId: string, how: 'code' | 'teacher') =>
  TestEntry.updateOne({ testId: t._id, studentId }, { $setOnInsert: { testId: t._id, classId: t.classId, studentId, how } }, { upsert: true })
const whereTo = (t: TestLean) => ({ testId: String(t._id), classId: String(t.classId) })

// ─── Students ────────────────────────────────────────────────────────────────

/** POST /api/room-codes { code } — the code scanned (or typed) from the board → a ticket + the names to pick from. */
export const openTicket = asyncHandler(async (req: Request, res: Response) => {
  const { code } = req.body as { code: string }
  const now = Date.now()
  const rooms = (await Test.find({ room: true, closesAt: { $gt: new Date(now) } }).lean()) as unknown as TestLean[]
  const steps = acceptedSteps(now)
  const match = rooms.filter((t) => steps.some((s) => codeOf(t._id, s) === code))
  // Two rooms showing the same 6 digits in the same minute: never let a child into the wrong class.
  if (match.length !== 1) { notFound(res, match.length ? 'Em đợi mã trên bảng đổi rồi quét lại nhé.' : 'Mã này đã đổi hoặc không đúng. Em quét lại mã đang hiện trên bảng nhé.'); return }
  const t = match[0]
  const cls = await ClassModel.findById(t.classId, 'name joinCode studentIds').lean()
  if (!cls) { notFound(res, 'Không tìm thấy lớp.'); return }
  const [students, entries] = await Promise.all([
    User.find({ _id: { $in: cls.studentIds }, isActive: true }, 'name +picture').lean(),
    TestEntry.find({ testId: t._id }, 'studentId').lean(),
  ])
  const inside = new Set(entries.map((e) => String(e.studentId)))
  ok(res, {
    ...whereTo(t), ticket: signTicket(String(t._id)), title: t.title, className: cls.name, joinCode: cls.joinCode,
    students: students.map((s) => ({ id: String(s._id), name: s.name, joined: inside.has(String(s._id)), hasPicture: !!s.picture })).sort((a, b) => a.name.localeCompare(b.name, 'vi')),
  })
})

/** POST /api/room-entries { ticket } — already logged in on this device: straight into the room. */
export const joinRoom = asyncHandler(async (req: Request, res: Response) => {
  const t = await roomOfTicket(req, res)
  if (!t) return
  const id = userOf(req).id
  if (!(await ClassModel.exists({ _id: t.classId, studentIds: id }))) { forbidden(res, 'Em không ở trong lớp này.'); return }
  await enter(t, id, 'code')
  ok(res, whereTo(t))
})

/**
 * POST /api/auth/room-sessions { ticket, studentId, picture } — no card, no password: the code
 * on the board + the child's own secret animal. Weaker than a card, so: 3 wrong animals rest the
 * login, it ends after a few hours, and the teacher sees on the list who came in.
 */
export const roomLogin = asyncHandler(async (req: Request, res: Response) => {
  const { studentId, picture } = req.body as { studentId: string; picture: string }
  const t = await roomOfTicket(req, res)
  if (!t) return
  const inClass = await ClassModel.exists({ _id: t.classId, studentIds: studentId })
  const user = inClass ? await User.findOne({ _id: studentId, role: 'student', isActive: true }).select('+picture') : null
  if (!user) { notFound(res, 'Không thấy tên này trong lớp.'); return }
  if (!user.picture) { forbidden(res, 'Em chưa có con vật bí mật. Em nhờ cô đặt nhé.'); return }
  const now = Date.now()
  const rest = pictureLockMinutes(user, now)
  if (rest) { fail(res, 429, 'Em chọn sai nhiều lần. Em nhờ cô đặt lại con vật nhé.', 'CARD_RESTING', { lockMinutes: rest }); return }
  if (picture !== user.picture) {
    const next = afterWrongPicture(user, now, ROOM_PICTURE_MAX_FAILS)
    await User.updateOne({ _id: user._id }, { $set: next })
    const left = next.pictureLockedUntil ? 0 : ROOM_PICTURE_MAX_FAILS - next.pictureFails
    fail(res, 401, left ? `Chưa đúng con vật của em. Thử lại nhé (còn ${left} lần).` : 'Em chọn sai nhiều lần. Em nhờ cô đặt lại con vật nhé.', 'WRONG_PICTURE', { left })
    return
  }
  if (user.pictureFails || user.pictureLockedUntil) await User.updateOne({ _id: user._id }, { $unset: { pictureFails: 1, pictureLockedUntil: 1 } })
  await enter(t, studentId, 'code')
  ok(res, { ...(await issueSession(res, user, new Date(now + ROOM_SESSION_MS))), ...whereTo(t) })
})

// ─── Teacher ─────────────────────────────────────────────────────────────────

async function teacherRoom(req: Request, res: Response) {
  const found = await teacherTest(req, res)
  if (!found) return null
  if (!found.t.room) { badRequest(res, 'Bài này không phải kiểm tra tại lớp bằng mã.'); return null }
  return found
}

/** GET /api/tests/:id/room — the board: the code right now, who is in, who is not, how far everybody is. */
export const roomBoard = asyncHandler(async (req: Request, res: Response) => {
  const found = await teacherRoom(req, res)
  if (!found) return
  const { t, access } = found
  const now = Date.now()
  const state = roomStateOf(t, now)
  const [users, entries, attempts] = await Promise.all([
    User.find({ _id: { $in: access.cls.studentIds } }, 'name').lean(),
    TestEntry.find({ testId: t._id }, 'studentId how').lean(),
    TestAttempt.find({ testId: t._id }, '-questions.options').lean() as unknown as Promise<AttemptLean[]>,
  ])
  const how = new Map(entries.map((e) => [String(e.studentId), e.how]))
  const by = new Map(attempts.map((a) => [String(a.studentId), a]))
  ok(res, {
    test: testView(t, now), className: access.cls.name, state, serverNow: now,
    code: state === 'closed' ? null : codeOf(t._id, roomStep(now)), codeMsLeft: roomCodeMsLeft(now),
    students: users.map((u) => {
      const id = String(u._id)
      const a = by.get(id) ?? null
      return { id, name: u.name, joined: how.get(id) ?? null, live: liveOf(t, a, how.has(id), now), answered: a ? a.questions.filter((q) => q.given != null).length : 0, total: a?.total ?? t.questionCount }
    }).sort((a, b) => a.name.localeCompare(b.name, 'vi')),
  })
})

/** POST /api/tests/:id/room-start — everybody starts; the test closes `minutes` later for all (late = less time). */
export const startRoom = asyncHandler(async (req: Request, res: Response) => {
  const found = await teacherRoom(req, res)
  if (!found) return
  const { t, access } = found
  const now = Date.now()
  const joined = await TestEntry.countDocuments({ testId: t._id })
  if (!joined) { conflict(res, 'Chưa có em nào vào phòng.', 'ROOM_EMPTY'); return }
  const updated = (await Test.findOneAndUpdate(
    { _id: t._id, roomStartedAt: null, closesAt: { $gt: new Date(now) } },
    { $set: { roomStartedAt: new Date(now), closesAt: new Date(now + t.minutes * 60_000) } }, { new: true },
  ).lean()) as unknown as TestLean | null
  if (!updated) {
    // Pressed twice: it is already running. Otherwise the room has closed.
    const fresh = (await Test.findById(t._id).lean()) as unknown as TestLean
    if (roomStateOf(fresh, now) === 'running') { ok(res, testView(fresh, now)); return }
    conflict(res, 'Phòng kiểm tra đã đóng. Cô tạo bài mới nhé.', 'TEST_CLOSED'); return
  }
  await logActivity({ classId: t.classId, actorId: access.userId, actorRole: 'teacher', action: 'test.roomStart', details: { testId: String(t._id), title: t.title, joined } })
  ok(res, testView(updated, now))
})

/** POST /api/tests/:id/room-entries { studentId } — the teacher lets a child in (borrowed device, broken camera). */
export const letIn = asyncHandler(async (req: Request, res: Response) => {
  const found = await teacherRoom(req, res)
  if (!found) return
  const { t, access } = found
  const { studentId } = req.body as { studentId: string }
  if (!access.cls.studentIds.some((s) => String(s) === studentId)) { notFound(res, 'Em không có trong lớp.'); return }
  if (roomStateOf(t, Date.now()) === 'closed') { conflict(res, 'Bài kiểm tra đã đóng.', 'TEST_CLOSED'); return }
  const r = await enter(t, studentId, 'teacher')
  if (r.upsertedCount) await logActivity({ classId: t.classId, actorId: access.userId, actorRole: 'teacher', studentId, action: 'test.letIn', details: { testId: String(t._id), title: t.title } })
  ok(res, { joined: true })
})
