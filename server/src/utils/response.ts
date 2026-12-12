import type { Response } from 'express'

export function ok<T>(res: Response, data: T): void {
  res.json({ success: true, data })
}
export function created<T>(res: Response, data: T): void {
  res.status(201).json({ success: true, data })
}
export function fail(res: Response, status: number, message: string, code?: string, extra?: Record<string, unknown>): void {
  res.status(status).json({ success: false, message, ...(code ? { code } : {}), ...extra })
}
export const badRequest = (res: Response, message: string, errors?: Record<string, string>) =>
  fail(res, 400, message, 'BAD_REQUEST', errors ? { errors } : undefined)
export const unauthorized = (res: Response, message = 'Bạn cần đăng nhập.') => fail(res, 401, message, 'UNAUTHORIZED')
export const forbidden = (res: Response, message = 'Bạn không có quyền làm việc này.') => fail(res, 403, message, 'FORBIDDEN')
export const notFound = (res: Response, message = 'Không tìm thấy.') => fail(res, 404, message, 'NOT_FOUND')
export const conflict = (res: Response, message: string, code = 'CONFLICT') => fail(res, 409, message, code)
export const gone = (res: Response, message: string, code = 'GONE') => fail(res, 410, message, code)
