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

// ─── Vocabulary — limits mirror VOCAB_LIMITS (utils/vocabRules.ts) ──────────
const lessonDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày phải có dạng YYYY-MM-DD.')
const vocabKind = z.enum(['lesson', 'assigned', 'notMemorized', 'notUnderstood'])
// Lengths are checked per item by planVocabInsert (an over-long row is reported
// back as skipped, not a reason to refuse the whole paste) — so only a loose cap here.
const vocabItem = z.object({
  word: z.string().max(1000),
  meaning: z.string().max(3000).optional(),
  example: z.string().max(5000).optional(),
})

export const vocabDaysQuery = z.object({ studentId: objectId.optional() })
export const vocabListQuery = z.object({ classId: objectId, date: lessonDate, studentId: objectId.optional() })
export const vocabCreateBody = z.object({
  classId: objectId,
  date: lessonDate,
  scope: z.enum(['class', 'student']),
  studentId: objectId.optional(),
  kind: vocabKind,
  items: z.array(vocabItem).min(1).max(200, 'Mỗi lần lưu tối đa 200 từ.'),
})
export const vocabUpdateBody = z.object({
  word: z.string().max(1000).optional(),
  meaning: z.string().max(3000).optional(),
  example: z.string().max(5000).optional(),
  kind: vocabKind.optional(),
})

// ─── Study ───────────────────────────────────────────────────────────────────
export const studyItemsQuery = z.object({ date: lessonDate.optional() })
export const reviewBody = z.object({
  answerId: z.string().regex(/^[A-Za-z0-9-]{8,64}$/, 'Mã câu trả lời không hợp lệ.'),
  wordId: objectId,
  // 'flashcard' is only shown, never graded — not accepted here.
  mode: z.enum(['meaningToWord', 'wordToMeaning', 'typing', 'selfGrade']),
  correct: z.boolean(),
  msSpent: z.number().min(0).max(24 * 60 * 60 * 1000),
})

// ─── Monitoring ──────────────────────────────────────────────────────────────
export const monitoringQuery = z.object({ days: z.enum(['7', '14', '30']).default('14') })
