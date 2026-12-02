import type { NextFunction, Request, Response } from 'express'
import type { AnyZodObject, ZodError } from 'zod'
import { badRequest } from '../utils/response.js'

export function validate(schemas: { body?: AnyZodObject; params?: AnyZodObject; query?: AnyZodObject }) {
  return (req: Request, res: Response, next: NextFunction): void => {
    try {
      if (schemas.body) req.body = schemas.body.parse(req.body)
      if (schemas.params) req.params = schemas.params.parse(req.params)
      if (schemas.query) req.query = schemas.query.parse(req.query)
      next()
    } catch (err) {
      const issues = (err as ZodError).issues ?? []
      const errors = Object.fromEntries(issues.map((i) => [i.path.join('.') || 'root', i.message]))
      badRequest(res, 'Dữ liệu gửi lên không hợp lệ.', errors)
    }
  }
}
