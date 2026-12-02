import { Router } from 'express'
import rateLimit from 'express-rate-limit'
import { authenticate, requireRole } from '../middleware/auth.js'
import { validate } from '../middleware/validate.js'
import * as auth from '../controllers/authController.js'
import * as classes from '../controllers/classController.js'
import {
  classCreateBody, classStudentParams, classUpdateBody, idParams, joinBody, joinCodeParams,
  loginBody, registerStudentBody, registerTeacherBody, resetPasswordBody,
} from '../schemas/index.js'

// A whole class often signs up from ONE school wifi (one IP): keep the general
// limit generous, count only FAILED logins strictly.
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 300, standardHeaders: true, legacyHeaders: false })
const failedLoginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, limit: 40, skipSuccessfulRequests: true, standardHeaders: true, legacyHeaders: false,
  message: { success: false, code: 'RATE_LIMIT', message: 'Đăng nhập sai quá nhiều lần, thử lại sau 15 phút.' },
})
const joinPreviewLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 120, standardHeaders: true, legacyHeaders: false })

export const apiRouter = Router()

apiRouter.use('/auth', authLimiter)
apiRouter.post('/auth/teachers', validate({ body: registerTeacherBody }), auth.registerTeacher)
apiRouter.post('/auth/students', validate({ body: registerStudentBody }), auth.registerStudent)
apiRouter.post('/auth/sessions', failedLoginLimiter, validate({ body: loginBody }), auth.login)
apiRouter.delete('/auth/sessions', auth.logout)
apiRouter.post('/auth/refresh', auth.refresh)
apiRouter.get('/auth/me', authenticate, auth.me)

apiRouter.get('/join-codes/:code', joinPreviewLimiter, validate({ params: joinCodeParams }), classes.previewJoinCode)
apiRouter.post('/class-memberships', authenticate, requireRole('student'), validate({ body: joinBody }), classes.joinClass)

apiRouter.get('/classes', authenticate, classes.listClasses)
apiRouter.post('/classes', authenticate, requireRole('teacher'), validate({ body: classCreateBody }), classes.createClass)
apiRouter.get('/classes/:id', authenticate, validate({ params: idParams }), classes.getClass)
apiRouter.put('/classes/:id', authenticate, requireRole('teacher'), validate({ params: idParams, body: classUpdateBody }), classes.updateClass)
apiRouter.post('/classes/:id/join-code', authenticate, requireRole('teacher'), validate({ params: idParams }), classes.regenerateJoinCode)
apiRouter.delete('/classes/:id/students/:studentId', authenticate, requireRole('teacher'), validate({ params: classStudentParams }), classes.removeStudent)
apiRouter.put(
  '/classes/:id/students/:studentId/password', authenticate, requireRole('teacher'),
  validate({ params: classStudentParams, body: resetPasswordBody }), classes.resetStudentPassword,
)
