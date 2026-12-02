import { z } from 'zod'

export const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Mã không hợp lệ.')
export const idParams = z.object({ id: objectId })
export const classStudentParams = z.object({ id: objectId, studentId: objectId })

export const registerTeacherBody = z.object({
  name: z.string().trim().min(1).max(80),
  email: z.string().trim().email().max(200),
  password: z.string().max(100),
  inviteCode: z.string().max(100),
})

export const registerStudentBody = z.object({
  name: z.string().trim().min(1).max(80),
  username: z.string().max(30),
  password: z.string().max(100),
  joinCode: z.string().max(20),
})

export const loginBody = z.object({
  identifier: z.string().trim().min(1).max(200),
  password: z.string().min(1).max(100),
})

export const joinCodeParams = z.object({ code: z.string().max(20) })
export const joinBody = z.object({ joinCode: z.string().max(20) })

export const classCreateBody = z.object({ name: z.string().trim().min(1).max(80) })
export const classUpdateBody = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  archived: z.boolean().optional(),
})
export const resetPasswordBody = z.object({ password: z.string().max(100) })
