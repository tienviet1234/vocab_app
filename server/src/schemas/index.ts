import { z } from 'zod'
import { POS_CODES, POS_MAX } from '../utils/dictionaryRules.js'
import { GROUP_EMOJIS, GROUP_LIMITS } from '../utils/groupRules.js'
import { SPEED_KINDS, SPEED_ROUND } from '../utils/speedRules.js'
import { IMAGE_MAX_BASE64 } from '../utils/imageRules.js'
import { HOMEWORK_KINDS, HOMEWORK_LIMITS } from '../utils/homeworkRules.js'
import { EVIDENCE_PHOTO_MAX_BYTES } from '../utils/evidenceRules.js'
import { TEST_KINDS, TEST_LIMITS } from '../utils/testRules.js'
import { GOAL_KINDS } from '../utils/promiseRules.js'

/** Device clock (ms) of an answer — checked again by evidenceRules.clientAnsweredAt. */
const deviceTime = z.number().finite().optional()
import { REPORT_LIMITS, REPORT_SECTIONS, isReportPeriod, isReportToken } from '../utils/reportRules.js'

export const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Mã không hợp lệ.')
export const idParams = z.object({ id: objectId })
export const classStudentParams = z.object({ id: objectId, studentId: objectId })

export const registerTeacherBody = z.object({
  name: z.string().trim().min(1).max(80),
  email: z.string().trim().email().max(200),
  password: z.string().max(100),
  inviteCode: z.string().max(100),
})

// Family sign-up (utils/familyRules.ts checks the content and answers in Vietnamese).
export const familySignUpBody = z.object({
  joinCode: z.string().max(20),
  childName: z.string().max(200),
  picture: z.string().max(40),
  username: z.string().max(30).optional(),
  password: z.string().max(100).optional(),
  sameNameOk: z.boolean().optional(),
})
const cardToken = z.string().regex(/^[A-Za-z0-9_-]{43}$/, 'Thẻ không đúng.')
export const cardLookupBody = z.object({ token: cardToken })
export const cardLoginBody = z.object({ token: cardToken, picture: z.string().max(40) })
export const issueCardsBody = z.object({ studentIds: z.array(objectId).min(1).max(80) })
export const pictureBody = z.object({ picture: z.string().max(40) })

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
  // 2–4 distinct boxes — checked by cleanPosBoxes (utils/posSortRules.ts), message in Vietnamese.
  posBoxes: z.array(z.enum(POS_CODES)).max(10).optional(),
  leaderboardOn: z.boolean().optional(),
})
// Daily ⭐ goal: one of DAILY_GOALS (utils/pointsRules.ts).
export const dailyGoalBody = z.object({ goal: z.union([z.literal(50), z.literal(100), z.literal(200)]) })
// Avatar frame: a set id, or null to take it off — checked by frameProblem (utils/collectionRules.ts).
export const avatarFrameBody = z.object({ frame: z.string().max(40).nullable() })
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
  ipaUS: z.string().max(300).optional(),
  ipaUK: z.string().max(300).optional(),
  pos: z.array(z.enum(POS_CODES)).max(POS_MAX).optional(),
})

export const vocabDaysQuery = z.object({ studentId: objectId.optional() })
export const vocabListQuery = z.object({ classId: objectId, date: lessonDate.optional(), studentId: objectId.optional() })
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
  ipaUS: z.string().max(300).optional(),
  ipaUK: z.string().max(300).optional(),
  pos: z.array(z.enum(POS_CODES)).max(POS_MAX).optional(),
  kind: vocabKind.optional(),
  // Teacher only (checked in the controller); content checked by emojiProblem (utils/imageRules.ts).
  emoji: z.string().max(64).optional(),
})

// Word pictures (utils/imageRules.ts): base64 of the picture the device already shrank.
export const wordImageBody = z.object({
  data: z.string().min(1).max(IMAGE_MAX_BASE64 + 4, 'Ảnh quá nặng.').regex(/^[A-Za-z0-9+/]+={0,2}$/, 'Ảnh không hợp lệ.'),
})
export const wordImageQuery = z.object({ s: z.string().max(64) })
export const emojiFillBody = z.object({ date: lessonDate.optional() })

// Dictionary: ?words=apple&words=ice%20cream (axios sends words[]=… — both accepted).
export const dictionaryQuery = z.object({
  words: z.union([z.string().max(100), z.array(z.string().max(100)).max(200, 'Mỗi lần tra tối đa 200 từ.')])
    .transform((v) => (Array.isArray(v) ? v : [v])),
})
export const dictionaryFillBody = z.object({ date: lessonDate.optional() })

// ─── Study ───────────────────────────────────────────────────────────────────
export const studyItemsQuery = z.object({ date: lessonDate.optional(), groupId: objectId.optional(), mode: z.enum(['difficult']).optional() })
export const reviewBody = z.object({
  answerId: z.string().regex(/^[A-Za-z0-9-]{8,64}$/, 'Mã câu trả lời không hợp lệ.'),
  wordId: objectId,
  // 'flashcard' is only shown, never graded — not accepted here.
  mode: z.enum(['meaningToWord', 'wordToMeaning', 'typing', 'selfGrade', 'listenChoose', 'listenType', 'pictureChoose']),
  correct: z.boolean(),
  msSpent: z.number().min(0).max(24 * 60 * 60 * 1000),
  /** What the student typed / picked (kept as evidence, cut to GIVEN_MAX). */
  given: z.string().max(400).optional(),
  answeredAt: deviceTime,
})

// ─── Xếp loại từ ─────────────────────────────────────────────────────────────
// mode=day needs a date — checked in the controller (validate() takes plain objects only).
export const posSortItemsQuery = z.object({ date: lessonDate.optional(), mode: z.enum(['day', 'mistakes']).default('day') })
// ─── Ôn nhanh 60 giây — limits mirror SPEED_ROUND (utils/speedRules.ts) ────
export const speedRoundBody = z.object({
  answerId: z.string().regex(/^[A-Za-z0-9-]{8,64}$/, 'Mã lượt chơi không hợp lệ.'),
  classId: objectId,
  answers: z.array(z.object({
    wordId: objectId,
    kind: z.enum(SPEED_KINDS as [string, ...string[]]),
    picked: z.string().max(400),
  })).max(SPEED_ROUND.maxAnswers, 'Lượt chơi có quá nhiều câu trả lời.'),
  msPlayed: z.number().min(0).max(24 * 60 * 60 * 1000),
  playedAt: deviceTime,
})

export const posSortAnswerBody = z.object({
  answerId: z.string().regex(/^[A-Za-z0-9-]{8,64}$/, 'Mã câu trả lời không hợp lệ.'),
  wordId: objectId,
  chosen: z.enum(POS_CODES),
  msSpent: z.number().min(0).max(24 * 60 * 60 * 1000),
  answeredAt: deviceTime,
})

// ─── Nhóm từ của học sinh — limits mirror GROUP_LIMITS (utils/groupRules.ts) ────
export const groupListQuery = z.object({ classId: objectId, studentId: objectId.optional() })
export const groupCreateBody = z.object({ classId: objectId, name: z.string().max(200), emoji: z.enum(GROUP_EMOJIS).optional() })
export const groupUpdateBody = z.object({ name: z.string().max(200).optional(), emoji: z.enum(GROUP_EMOJIS).optional() })
export const groupWordsBody = z.object({ wordIds: z.array(objectId).min(1).max(GROUP_LIMITS.wordsPerRequest, `Mỗi lần thêm tối đa ${GROUP_LIMITS.wordsPerRequest} từ.`) })
export const groupWordParams = z.object({ id: objectId, wordId: objectId })

// ─── Monitoring ──────────────────────────────────────────────────────────────
export const activityLogQuery = z.object({
  studentId: objectId.optional(),
  before: z.string().datetime({ offset: true }).optional(),
  limit: z.string().regex(/^\d{1,3}$/).optional(),
})
export const studentRecordQuery = z.object({ days: z.enum(['7', '14', '30', '90', '180']).default('30') })
export const studentAnswersQuery = z.object({ from: z.string().regex(/^\d{10,14}$/), to: z.string().regex(/^\d{10,14}$/) })
export const monitoringQuery = z.object({ days: z.enum(['7', '14', '30']).default('14') })
export const weeklyChecksQuery = z.object({ week: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() })

// ─── Parents' progress report (utils/reportRules.ts) ─────────────────────────
const reportDays = z.coerce.number().refine(isReportPeriod, 'Chọn 7, 14 hoặc 30 ngày.')
export const reportPreviewQuery = z.object({ studentId: objectId, days: reportDays })
export const reportCreateBody = z.object({
  studentIds: z.array(objectId).min(1, 'Chọn ít nhất 1 em.').max(REPORT_LIMITS.studentsPerRequest, `Mỗi lần tạo tối đa ${REPORT_LIMITS.studentsPerRequest} phiếu.`),
  days: z.number().refine(isReportPeriod, 'Chọn 7, 14 hoặc 30 ngày.'),
  sections: z.array(z.enum(REPORT_SECTIONS)).max(REPORT_SECTIONS.length),
  note: z.string().max(REPORT_LIMITS.note, `Lời nhắn tối đa ${REPORT_LIMITS.note} ký tự.`).optional(),
})
export const reportTokenParams = z.object({ token: z.string().refine(isReportToken, 'Đường link không đúng.') })

// ─── Homework (utils/homeworkRules.ts) ───────────────────────────────────────
const isoDateTime = z.string().max(40).refine((v) => !Number.isNaN(Date.parse(v)), 'Thời gian không hợp lệ.')
export const assignmentListQuery = z.object({ date: lessonDate.optional() })
const assignmentTitle = z.string().max(HOMEWORK_LIMITS.title, `Tên bài tối đa ${HOMEWORK_LIMITS.title} ký tự.`)
export const assignmentCreateBody = z.object({
  classId: objectId,
  date: lessonDate,
  kind: z.enum(HOMEWORK_KINDS),
  goal: z.number().int().optional(),
  title: assignmentTitle.optional(),
  instructions: z.string().max(HOMEWORK_LIMITS.instructions).optional(),
  dueAt: isoDateTime,
})
/** Several pieces for one lesson day, one due time ("giỏ bài"). */
export const assignmentBundleBody = z.object({
  date: lessonDate,
  dueAt: isoDateTime,
  items: z.array(z.object({
    kind: z.enum(HOMEWORK_KINDS),
    goal: z.number().int().optional(),
    title: assignmentTitle.optional(),
    instructions: z.string().max(HOMEWORK_LIMITS.instructions).optional(),
  })).min(1, 'Chọn ít nhất 1 bài để giao.').max(HOMEWORK_LIMITS.perBundle, `Mỗi lần giao tối đa ${HOMEWORK_LIMITS.perBundle} bài.`),
  /** The pieces are the parts of ONE "bài nhiều phần" (homeworkRules.ts bundleProblem). */
  set: z.object({ title: assignmentTitle.optional() }).optional(),
})
export const assignmentUpdateBody = z.object({
  title: assignmentTitle.optional(),
  /** Name of the "bài nhiều phần" this piece is a part of (changed on every part). */
  setTitle: assignmentTitle.optional(),
  dueAt: isoDateTime.optional(),
  instructions: z.string().max(HOMEWORK_LIMITS.instructions).optional(),
  goal: z.number().int().optional(),
})
export const boardQuery = z.object({ date: lessonDate })
// One photo per request (already shrunk on the device), base64.
const base64 = /^[A-Za-z0-9+/]+={0,2}$/
export const submissionPhotoBody = z.object({
  data: z.string().min(1).max(Math.ceil(HOMEWORK_LIMITS.photoMaxBytes / 3) * 4 + 4, 'Ảnh quá nặng.').regex(base64, 'Ảnh không hợp lệ.'),
  /** Small copy kept as evidence after the full photo goes (evidenceRules.ts). Older apps send none. */
  evidence: z.string().min(1).max(Math.ceil(EVIDENCE_PHOTO_MAX_BYTES / 3) * 4 + 4, 'Ảnh lưu trữ quá nặng.').regex(base64, 'Ảnh không hợp lệ.').optional(),
})
export const handInBody = z.object({ text: z.string().max(HOMEWORK_LIMITS.text, 'Bài viết dài quá.').optional() })
export const gradeBody = z.object({ score: z.number(), comment: z.string().max(HOMEWORK_LIMITS.comment).optional() })
// ─── "Em tự học" (utils/promiseRules.ts) ─────────────────────────────────────
/** Made on the device: the same tap sent twice is one goal / one hand-in. */
const clientId = z.string().regex(/^[A-Za-z0-9-]{8,64}$/, 'Mã không hợp lệ.')
export const goalCreateBody = z.object({
  clientId,
  kind: z.enum(GOAL_KINDS),
  from: lessonDate.optional(),
  to: lessonDate,
  perDay: z.number().int().optional(),
  lessonDate: lessonDate.optional(),
})
export const goalStopBody = z.object({ stopped: z.literal(true) })
export const selfWorkBody = z.object({
  clientId,
  title: z.string().max(200),
  text: z.string().max(HOMEWORK_LIMITS.text, 'Bài viết dài quá.').default(''),
  photos: z.array(submissionPhotoBody).max(HOMEWORK_LIMITS.photos, `Mỗi bài tối đa ${HOMEWORK_LIMITS.photos} ảnh.`).default([]),
})
/** `score` null = the teacher only looked / commented. */
export const selfReviewBody = z.object({ score: z.number().nullable(), comment: z.string().max(HOMEWORK_LIMITS.comment).default('') })
export const photoQuery = z.object({ s: z.string().max(64) })
export const pushSubscribeBody = z.object({
  endpoint: z.string().url().max(1000).refine((u) => u.startsWith('https://'), 'Địa chỉ không hợp lệ.'),
  keys: z.object({ p256dh: z.string().min(1).max(200), auth: z.string().min(1).max(100) }),
})
export const pushUnsubscribeQuery = z.object({ endpoint: z.string().max(1000) })

// ─── Timed tests (utils/testRules.ts — the limits themselves are checked there) ──────────────
const testFields = {
  title: z.string().max(TEST_LIMITS.title + 20),
  dates: z.array(lessonDate).max(TEST_LIMITS.datesMax),
  questionCount: z.number().int(),
  kinds: z.array(z.enum(TEST_KINDS)).min(1, 'Chọn ít nhất 1 kiểu câu hỏi.').max(TEST_KINDS.length),
  minutes: z.number().int(),
  opensAt: isoDateTime,
  closesAt: isoDateTime,
}
export const testCreateBody = z.object({ ...testFields, room: z.boolean().optional() })
/** A random id the app makes for a device (never anything about the device or the child). */
const deviceId = z.string().regex(/^[A-Za-z0-9-]{8,64}$/).optional()
export const testStartBody = z.object({ deviceId })
export const testPresenceBody = z.object({
  state: z.enum(['away', 'back', 'here']), index: z.number().int().min(0).max(TEST_LIMITS.questionsMax),
  ms: z.number().min(0).max(24 * 60 * 60 * 1000).optional(), deviceId,
})
export const testCheckBody = z.object({ result: z.enum(['knows', 'doesNot']) })
export const roomCodeBody = z.object({ code: z.string().regex(/^\d{6}$/, 'Mã gồm 6 số.') })
export const roomTicketBody = z.object({ ticket: z.string().min(20).max(1000) })
export const roomLoginBody = roomTicketBody.extend({ studentId: objectId, picture: z.string().max(40) })
export const roomLetInBody = z.object({ studentId: objectId })
export const testUpdateBody = z.object({ ...testFields, close: z.literal(true) }).partial()
export const testAnswerParams = z.object({ id: objectId, index: z.coerce.number().int().min(0).max(TEST_LIMITS.questionsMax - 1) })
export const testAnswerBody = z.object({ given: z.string().max(400), msSpent: z.number().min(0).max(3 * 60 * 60 * 1000), deviceId })
