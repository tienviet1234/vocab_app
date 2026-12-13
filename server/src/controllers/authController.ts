import type { Request, Response } from 'express'
import bcrypt from 'bcryptjs'
import { env } from '../config/env.js'
import { User, publicUser, type IUser } from '../models/User.js'
import { RefreshToken } from '../models/RefreshToken.js'
import { ClassModel } from '../models/Class.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { ok, created, badRequest, unauthorized, conflict, notFound, forbidden } from '../utils/response.js'
import { hashToken, newRefreshToken, signAccessToken } from '../utils/tokens.js'
import {
  REFRESH_GRACE_MS, loginLookup, normalizeEmail, normalizeJoinCode, normalizeUsername, passwordProblem, refreshTokenUsable, usernameProblem,
} from '../utils/accountRules.js'
import type { AuthRequest } from '../middleware/auth.js'
import { logActivity } from '../services/activityLog.js'

const COOKIE = 'vocab_rt'
const cookieOptions = () => ({
  httpOnly: true,
  secure: env.isProd,
  // Frontend (Vercel) and API (Render) are different sites in production.
  sameSite: (env.isProd ? 'none' : 'lax') as 'none' | 'lax',
  path: '/api/auth',
  maxAge: env.REFRESH_DAYS * 24 * 60 * 60 * 1000,
})

async function issueSession(res: Response, user: Pick<IUser, 'name' | 'role' | 'email' | 'username'> & { _id: unknown }) {
  const token = newRefreshToken()
  await RefreshToken.create({
    userId: user._id,
    tokenHash: hashToken(token),
    expiresAt: new Date(Date.now() + env.REFRESH_DAYS * 24 * 60 * 60 * 1000),
  })
  res.cookie(COOKIE, token, cookieOptions())
  return { accessToken: signAccessToken({ sub: String(user._id), role: user.role }), user: publicUser(user) }
}

function isDuplicateKey(err: unknown): boolean {
  return (err as { code?: number })?.code === 11000
}

/** POST /api/auth/teachers — needs the center's invite code. */
export const registerTeacher = asyncHandler(async (req: Request, res: Response) => {
  const { name, email, password, inviteCode } = req.body as { name: string; email: string; password: string; inviteCode: string }
  if (inviteCode.trim() !== env.TEACHER_INVITE_CODE) { forbidden(res, 'Mã mời giáo viên không đúng.'); return }
  const pwProblem = passwordProblem(password, 'teacher')
  if (pwProblem) { badRequest(res, pwProblem); return }
  try {
    const user = await User.create({
      name, role: 'teacher', email: normalizeEmail(email), passwordHash: await bcrypt.hash(password, 10),
    })
    created(res, await issueSession(res, user))
  } catch (err) {
    if (isDuplicateKey(err)) { conflict(res, 'Email này đã có tài khoản.', 'EMAIL_TAKEN'); return }
    throw err
  }
})

/** POST /api/auth/students — creates the account AND joins the class of the code. */
export const registerStudent = asyncHandler(async (req: Request, res: Response) => {
  const body = req.body as { name: string; username: string; password: string; joinCode: string }
  const username = normalizeUsername(body.username)
  const unProblem = usernameProblem(username)
  if (unProblem) { badRequest(res, unProblem); return }
  const pwProblem = passwordProblem(body.password, 'student')
  if (pwProblem) { badRequest(res, pwProblem); return }

  // Check the class BEFORE creating the account: a wrong code must not leave an orphan account.
  const cls = await ClassModel.findOne({ joinCode: normalizeJoinCode(body.joinCode), archived: false })
  if (!cls) { notFound(res, 'Mã lớp không đúng hoặc lớp đã đóng.'); return }

  let user
  try {
    user = await User.create({
      name: body.name, role: 'student', username, passwordHash: await bcrypt.hash(body.password, 10),
    })
  } catch (err) {
    if (isDuplicateKey(err)) { conflict(res, 'Tên đăng nhập này đã có người dùng, chọn tên khác.', 'USERNAME_TAKEN'); return }
    throw err
  }
  await ClassModel.updateOne({ _id: cls._id }, { $addToSet: { studentIds: user._id } })
  await logActivity({ classId: cls._id, actorId: String(user._id), actorRole: 'student', studentId: user._id, action: 'class.join', details: { signUp: true } })
  created(res, { ...(await issueSession(res, user)), joinedClass: { id: String(cls._id), name: cls.name } })
})

/** POST /api/auth/sessions — login with email (teacher) or username (student). */
export const login = asyncHandler(async (req: Request, res: Response) => {
  const { identifier, password } = req.body as { identifier: string; password: string }
  const user = await User.findOne(loginLookup(identifier)).select('+passwordHash')
  // Same message whether the account exists or not.
  if (!user || !user.isActive || !(await bcrypt.compare(password, user.passwordHash))) {
    unauthorized(res, 'Sai tên đăng nhập/email hoặc mật khẩu.')
    return
  }
  ok(res, await issueSession(res, user))
})

/** POST /api/auth/refresh — rotates the single-use refresh token from the cookie. */
export const refresh = asyncHandler(async (req: Request, res: Response) => {
  const token = (req.cookies as Record<string, string> | undefined)?.[COOKIE]
  if (!token) { unauthorized(res, 'Chưa đăng nhập.'); return }
  const now = new Date()
  const tokenHash = hashToken(token)
  // First use rotates it (with a grace: see REFRESH_GRACE_MS); a lost reply lets the device retry.
  const record = await RefreshToken.findOneAndUpdate(
    { tokenHash, revokedAt: { $exists: false }, expiresAt: { $gt: now } },
    { $set: { revokedAt: now, graceUntil: new Date(now.getTime() + REFRESH_GRACE_MS) } },
  ) ?? await RefreshToken.findOne({ tokenHash }).then((t) => (t && refreshTokenUsable(t, now.getTime()) ? t : null))
  if (!record) {
    res.clearCookie(COOKIE, { ...cookieOptions(), maxAge: undefined })
    unauthorized(res, 'Phiên đăng nhập đã hết hạn, đăng nhập lại.')
    return
  }
  const user = await User.findById(record.userId)
  if (!user || !user.isActive) { unauthorized(res, 'Tài khoản không còn hoạt động.'); return }
  ok(res, await issueSession(res, user))
})

/** DELETE /api/auth/sessions — logout. */
export const logout = asyncHandler(async (req: Request, res: Response) => {
  const token = (req.cookies as Record<string, string> | undefined)?.[COOKIE]
  if (token) {
    const record = await RefreshToken.findOneAndUpdate({ tokenHash: hashToken(token) }, { $set: { revokedAt: new Date() }, $unset: { graceUntil: 1 } })
    // Signing out also ends the grace of this device's previous (just rotated) token.
    if (record) await RefreshToken.updateMany({ userId: record.userId, graceUntil: { $exists: true } }, { $unset: { graceUntil: 1 } })
  }
  res.clearCookie(COOKIE, { ...cookieOptions(), maxAge: undefined })
  ok(res, { loggedOut: true })
})

/** GET /api/auth/me */
export const me = asyncHandler(async (req: Request, res: Response) => {
  const user = await User.findById((req as AuthRequest).user!.id).lean()
  if (!user) { notFound(res); return }
  ok(res, publicUser(user))
})
