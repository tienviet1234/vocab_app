import crypto from 'node:crypto'
import type { Request, Response } from 'express'
import bcrypt from 'bcryptjs'
import { Types } from 'mongoose'
import { ClassModel } from '../models/Class.js'
import { User } from '../models/User.js'
import { RefreshToken } from '../models/RefreshToken.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { badRequest, conflict, created, fail, forbidden, notFound, ok, unauthorized } from '../utils/response.js'
import { hashToken } from '../utils/tokens.js'
import { normalizeJoinCode, normalizeUsername, passwordProblem, usernameProblem } from '../utils/accountRules.js'
import {
  PICTURE_MAX_FAILS, afterWrongPicture, autoUsername, familySignUpProblem, isPictureId, pictureLockMinutes, type FamilySignUpInput,
} from '../utils/familyRules.js'
import { childName } from '../utils/reportRules.js'
import type { AuthRequest } from '../middleware/auth.js'
import { logActivity } from '../services/activityLog.js'
import { issueSession } from './authController.js'

const userOf = (req: Request) => (req as AuthRequest).user!
const newCardToken = () => crypto.randomBytes(32).toString('base64url')
const isDuplicateKey = (err: unknown) => (err as { code?: number })?.code === 11000
/** Same name with accents/case/spaces ignored — "Bảo  Anh" and "bảo anh" are the same child to a parent. */
const sameName = (a: string, b: string) => a.normalize('NFC').trim().toLowerCase().replace(/\s+/g, ' ') === b.normalize('NFC').trim().toLowerCase().replace(/\s+/g, ' ')

/**
 * POST /api/auth/family-signups — a PARENT opens the child's account from the class QR:
 * child's name + secret animal (+ optionally a username/password for an older child).
 * Creates the account and the first login card, joins the class. No consent step (owner, 15/12).
 * Does NOT log this device in (it is the parent's phone): the reply carries the card token once.
 */
export const familySignUp = asyncHandler(async (req: Request, res: Response) => {
  const b = req.body as FamilySignUpInput & { joinCode: string; username?: string; password?: string; sameNameOk?: boolean }
  const problem = familySignUpProblem(b)
  if (problem) { badRequest(res, problem); return }
  const ownLogin = !!(b.username || b.password)
  if (ownLogin) {
    const p = usernameProblem(normalizeUsername(b.username ?? '')) ?? passwordProblem(b.password ?? '', 'student')
    if (p) { badRequest(res, p); return }
  }
  const cls = await ClassModel.findOne({ joinCode: normalizeJoinCode(b.joinCode), archived: false })
  if (!cls) { notFound(res, 'Mã lớp không đúng hoặc lớp đã đóng.'); return }

  // Scanning twice must not quietly make a second account for the same child.
  if (!b.sameNameOk) {
    const classmates = await User.find({ _id: { $in: cls.studentIds } }, 'name').lean()
    if (classmates.some((s) => sameName(s.name, b.childName))) {
      conflict(res, `Lớp đã có em tên "${b.childName.trim()}". Nếu con đã có tài khoản, hỏi cô thẻ đăng nhập của con. Nếu là một em khác trùng tên, bấm đăng ký lại.`, 'SAME_NAME')
      return
    }
  }

  const token = newCardToken()
  const base = {
    name: b.childName.trim(), role: 'student' as const, cardHash: hashToken(token), cardIssuedAt: new Date(),
    picture: b.picture,
    // A card-only account still needs a hash: a random one nobody knows (no password login).
    passwordHash: await bcrypt.hash(ownLogin ? b.password! : crypto.randomBytes(24).toString('hex'), 10),
  }
  let user
  for (let attempt = 0; !user; attempt++) {
    const username = ownLogin ? normalizeUsername(b.username!) : autoUsername(b.childName, crypto.randomInt)
    try {
      user = await User.create({ ...base, username })
    } catch (err) {
      if (!isDuplicateKey(err)) throw err
      if (ownLogin) { conflict(res, 'Tên đăng nhập này đã có người dùng, chọn tên khác.', 'USERNAME_TAKEN'); return }
      if (attempt >= 5) throw err
    }
  }
  await ClassModel.updateOne({ _id: cls._id }, { $addToSet: { studentIds: user._id } })
  await logActivity({
    classId: cls._id, actorId: String(user._id), actorRole: 'student', studentId: user._id, action: 'family.signUp',
    details: { ownLogin },
  })
  created(res, {
    cardToken: token,
    child: { id: String(user._id), name: user.name, shortName: childName(user.name), username: user.username },
    joinedClass: { id: String(cls._id), name: cls.name },
  })
})

/** The active student a card token belongs to (null for an old / wrong card). */
const studentOfCard = (token: string, select = '') =>
  User.findOne({ cardHash: hashToken(token), role: 'student', isActive: true }).select(select)

const CARD_GONE = 'Thẻ này không dùng được nữa (cô đã cấp thẻ mới cho em) hoặc không đúng. Em hỏi cô nhé.'

/** POST /api/auth/card-lookups — after a scan: whose card (short name, as printed on it), is it resting? */
export const cardLookup = asyncHandler(async (req: Request, res: Response) => {
  const user = await studentOfCard(req.body.token, '+picture')
  if (!user) { notFound(res, CARD_GONE); return }
  // The id lets a shared tablet tell "same child, already in" from "another child is logged in".
  ok(res, { id: String(user._id), name: childName(user.name), lockMinutes: pictureLockMinutes(user, Date.now()), hasPicture: !!user.picture })
})

/** POST /api/auth/card-sessions — card + the right secret animal = logged in. */
export const cardLogin = asyncHandler(async (req: Request, res: Response) => {
  const { token, picture } = req.body as { token: string; picture: string }
  const user = await studentOfCard(token, '+picture')
  if (!user) { unauthorized(res, CARD_GONE); return }
  const now = Date.now()
  const rest = pictureLockMinutes(user, now)
  if (rest) { fail(res, 429, `Em chọn sai nhiều lần. Đợi ${rest} phút rồi thử lại, hoặc nhờ cô.`, 'CARD_RESTING', { lockMinutes: rest }); return }
  if (!user.picture) { forbidden(res, 'Cô chưa đặt con vật bí mật cho em. Em nhờ cô nhé.'); return }
  if (picture !== user.picture) {
    const next = afterWrongPicture(user, now)
    await User.updateOne({ _id: user._id }, { $set: next })
    const left = next.pictureLockedUntil ? 0 : PICTURE_MAX_FAILS - next.pictureFails
    fail(res, 401, left ? `Chưa đúng con vật của em. Thử lại nhé (còn ${left} lần).` : 'Em chọn sai nhiều lần. Đợi 15 phút rồi thử lại, hoặc nhờ cô.', 'WRONG_PICTURE', { left })
    return
  }
  if (user.pictureFails || user.pictureLockedUntil) await User.updateOne({ _id: user._id }, { $unset: { pictureFails: 1, pictureLockedUntil: 1 } })
  ok(res, await issueSession(res, user))
})

async function teacherClass(req: Request, res: Response) {
  const cls = await ClassModel.findById(req.params.id)
  if (!cls) { notFound(res, 'Không tìm thấy lớp.'); return null }
  if (String(cls.teacherId) !== userOf(req).id) { forbidden(res, 'Đây không phải lớp của bạn.'); return null }
  return cls
}

/**
 * POST /api/classes/:id/login-cards — new cards for some children of the class (to print).
 * Each new card replaces the old one at once (a lost card stops working) and signs the child
 * out everywhere. Tokens are returned this once only — the server keeps just their hash.
 */
export const issueCards = asyncHandler(async (req: Request, res: Response) => {
  const cls = await teacherClass(req, res)
  if (!cls) return
  const ids: string[] = req.body.studentIds
  const inClass = new Set(cls.studentIds.map(String))
  if (new Set(ids).size !== ids.length) { badRequest(res, 'Danh sách em bị trùng.'); return }
  if (ids.some((id) => !inClass.has(id))) { notFound(res, 'Có em không còn trong lớp.'); return }
  const students = await User.find({ _id: { $in: ids }, role: 'student' }).select('name +picture').lean()
  const items = []
  for (const s of students) {
    const token = newCardToken()
    await User.updateOne({ _id: s._id }, { $set: { cardHash: hashToken(token), cardIssuedAt: new Date() } })
    await RefreshToken.updateMany({ userId: s._id, revokedAt: { $exists: false } }, { $set: { revokedAt: new Date() } })
    await RefreshToken.updateMany({ userId: s._id, graceUntil: { $exists: true } }, { $unset: { graceUntil: 1 } })
    await logActivity({ classId: cls._id, actorId: userOf(req).id, actorRole: 'teacher', studentId: s._id, action: 'card.issue' })
    items.push({ studentId: String(s._id), name: s.name, shortName: childName(s.name), token, hasPicture: !!s.picture })
  }
  items.sort((a, b) => a.name.localeCompare(b.name, 'vi'))
  ok(res, { className: cls.name, items })
})

/** PUT /api/classes/:id/students/:studentId/picture — the teacher sets a new secret animal with the child. */
export const setPicture = asyncHandler(async (req: Request, res: Response) => {
  const cls = await teacherClass(req, res)
  if (!cls) return
  const studentId = req.params.studentId
  if (!cls.studentIds.some((id) => String(id) === studentId)) { notFound(res, 'Học sinh không có trong lớp.'); return }
  if (!isPictureId(req.body.picture)) { badRequest(res, 'Chọn một con vật trong danh sách.'); return }
  await User.updateOne({ _id: new Types.ObjectId(studentId), role: 'student' }, { $set: { picture: req.body.picture }, $unset: { pictureFails: 1, pictureLockedUntil: 1 } })
  // Which animal is never written into the log — only that it was changed.
  await logActivity({ classId: cls._id, actorId: userOf(req).id, actorRole: 'teacher', studentId, action: 'card.picture' })
  ok(res, { set: true })
})
