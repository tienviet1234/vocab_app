import type { NextFunction, Request, Response } from 'express'
import { User, type UserRole } from '../models/User.js'
import { verifyAccessToken } from '../utils/tokens.js'
import { forbidden, unauthorized } from '../utils/response.js'

export interface AuthRequest extends Request {
  user?: { id: string; name: string; role: UserRole }
}

export async function authenticate(req: Request, res: Response, next: NextFunction): Promise<void> {
  const header = req.headers.authorization
  const token = header?.startsWith('Bearer ') ? header.slice(7) : undefined
  if (!token) { unauthorized(res); return }
  let sub: string
  try {
    sub = verifyAccessToken(token).sub
  } catch {
    unauthorized(res, 'Phiên đăng nhập đã hết hạn.')
    return
  }
  try {
    const user = await User.findById(sub, 'name role isActive').lean()
    if (!user || !user.isActive) { unauthorized(res, 'Tài khoản không còn hoạt động.'); return }
    ;(req as AuthRequest).user = { id: String(user._id), name: user.name, role: user.role }
    next()
  } catch (err) {
    next(err)
  }
}

export function requireRole(role: UserRole) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const user = (req as AuthRequest).user
    if (!user) { unauthorized(res); return }
    if (user.role !== role) { forbidden(res); return }
    next()
  }
}
