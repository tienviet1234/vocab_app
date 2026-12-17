import type { Request, Response } from 'express'
import { randomInt } from 'node:crypto'
import { ClassModel } from '../models/Class.js'
import { User } from '../models/User.js'
import { VocabWord } from '../models/VocabWord.js'
import { WordProgress } from '../models/Study.js'
import { Test, TestAttempt, TestEntry, type ITest, type ITestAttempt } from '../models/Test.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { badRequest, conflict, created, forbidden, notFound, ok } from '../utils/response.js'
import { logActivity } from '../services/activityLog.js'
import { changedFields } from '../utils/evidenceRules.js'
import {
  ANSWER_GRACE_MS, answerProblem, attemptDeadline, attemptStatus, buildPaper, cleanTestGiven, isTestAnswerRight, publicQuestion, resultsVisibleToStudent,
  rightAnswerOf, settingsWordCounts, testDeleteProblem, testEditProblem, testScore, testSettingsProblem, testWindowState, TEST_LIMITS,
  type PaperWord, type TestKind,
} from '../utils/testRules.js'
import { ROOM_WAIT_MS, liveState, roomStartProblem, roomState } from '../utils/roomRules.js'
import { askAgain, realAways, type AskAttempt } from '../utils/askAgainRules.js'
import type { AuthRequest } from '../middleware/auth.js'

const userOf = (req: Request) => (req as AuthRequest).user!
export type TestLean = Pick<ITest, 'title' | 'dates' | 'questionCount' | 'kinds' | 'minutes' | 'opensAt' | 'closesAt' | 'closedEarlyAt' | 'room' | 'roomStartedAt' | 'createdAt'> & { _id: unknown; classId: unknown }
export type AttemptLean = Pick<ITestAttempt, 'startedAt' | 'deadline' | 'questions' | 'finishedAt' | 'handedIn' | 'correct' | 'total' | 'score' | 'lastSeenAt' | 'devices' | 'aways' | 'check'> & { _id: unknown; testId: unknown; studentId: unknown; classId: unknown }

async function classAccess(req: Request, classId: unknown) {
  const cls = await ClassModel.findById(classId, 'name teacherId studentIds').lean()
  if (!cls) return null
  const user = userOf(req)
  return {
    cls,
    isTeacher: user.role === 'teacher' && String(cls.teacherId) === user.id,
    isStudent: user.role === 'student' && cls.studentIds.some((s) => String(s) === user.id),
    userId: user.id,
  }
}

/** Class words of the chosen lesson days (every class word when no day is chosen). */
async function wordsFor(classId: unknown, dates: readonly string[]): Promise<PaperWord[]> {
  const found = await VocabWord.find({ classId, scope: 'class', ...(dates.length ? { date: { $in: dates } } : {}) }, 'word meaning').sort({ date: 1, createdAt: 1 }).lean()
  return found.map((w) => ({ id: String(w._id), word: w.word, meaning: w.meaning ?? '' }))
}

const ms = (d: Date | null | undefined) => (d ? new Date(d).getTime() : null)
export function testView(t: TestLean, now: number) {
  return {
    id: String(t._id), classId: String(t.classId), title: t.title, dates: t.dates, questionCount: t.questionCount, kinds: t.kinds,
    minutes: t.minutes, opensAt: t.opensAt, closesAt: t.closesAt, closedEarlyAt: t.closedEarlyAt ?? null,
    state: testWindowState({ opensAt: ms(t.opensAt)!, closesAt: ms(t.closesAt)! }, now),
    room: !!t.room, roomStartedAt: t.roomStartedAt ?? null,
  }
}
export const roomStateOf = (t: TestLean, now: number) => roomState({ closesAt: ms(t.closesAt)!, roomStartedAt: ms(t.roomStartedAt) }, now)

/**
 * Close an attempt: `finishedAt` first (from then on no answer can be saved — answers need
 * `finishedAt: null`), THEN the score from what was really saved. Returns whether this call closed it.
 */
async function closeAttempt(id: unknown, finishedAt: Date, handedIn: boolean): Promise<boolean> {
  const r = await TestAttempt.updateOne({ _id: id, finishedAt: null }, { $set: { finishedAt, handedIn } })
  const fresh = await TestAttempt.findById(id, 'correct total').lean()
  if (fresh) await TestAttempt.updateOne({ _id: id }, { $set: { score: testScore(fresh.correct, fresh.total) } })
  return r.modifiedCount > 0
}

/** An attempt whose time ran out (plus grace) is finished on the server: unanswered = wrong. */
async function settle<A extends AttemptLean>(a: A, now: number): Promise<A> {
  if (a.finishedAt || now < ms(a.deadline)! + ANSWER_GRACE_MS) return a
  await closeAttempt(a._id, a.deadline, false)
  return (await TestAttempt.findById(a._id).lean()) as unknown as A
}

const askQuestionOf = (q: ITestAttempt['questions'][number]) => ({
  kind: q.kind, word: q.word, meaning: q.meaning, options: q.options, given: q.given, correct: q.correct, msSpent: q.msSpent ?? 0,
  answeredAt: ms(q.answeredAt), pastRight: q.pastRight ?? 0, pastWrong: q.pastWrong ?? 0,
})
const usedSeconds = (a: AttemptLean, now: number) => Math.round(((ms(a.finishedAt) ?? Math.min(now, ms(a.deadline)!)) - ms(a.startedAt)!) / 1000)
const statusOf = (a: AttemptLean | null, now: number) => attemptStatus(a && { finishedAt: ms(a.finishedAt), deadline: ms(a.deadline)!, handedIn: a.handedIn }, now)

/** What the student sees of their attempt: no right answers until the test closed. */
function attemptViewForStudent(a: AttemptLean, t: TestLean, now: number) {
  const finished = !!a.finishedAt || now >= ms(a.deadline)!
  const reveal = finished && resultsVisibleToStudent({ closesAt: ms(t.closesAt)! }, now)
  return {
    id: String(a._id), testId: String(t._id), classId: String(t.classId), title: t.title, minutes: t.minutes, closesAt: t.closesAt,
    startedAt: a.startedAt, deadline: a.deadline, serverNow: now, status: statusOf(a, now), finished,
    total: a.total, answered: a.questions.filter((q) => q.given != null).length,
    correct: finished ? a.correct : null, score: finished ? (a.score ?? testScore(a.correct, a.total)) : null, resultsVisible: reveal,
    questions: a.questions.map((q) => ({
      ...publicQuestion(q), answered: q.given != null,
      ...(reveal ? { given: q.given, correct: q.correct, right: rightAnswerOf(q) } : {}),
    })),
  }
}

/** Everything about an attempt, for the teacher (and the record / Excel). */
export function attemptViewForTeacher(a: AttemptLean, now: number) {
  return {
    id: String(a._id), studentId: String(a.studentId), status: statusOf(a, now), startedAt: a.startedAt, deadline: a.deadline,
    finishedAt: a.finishedAt, handedIn: a.handedIn, total: a.total, correct: a.correct,
    answered: a.questions.filter((q) => q.given != null).length,
    score: a.score ?? (a.finishedAt || now >= ms(a.deadline)! ? testScore(a.correct, a.total) : null), seconds: usedSeconds(a, now),
    questions: a.questions.map((q) => ({
      kind: q.kind, word: q.word, meaning: q.meaning, options: q.options, given: q.given, correct: q.correct,
      right: rightAnswerOf(q), answeredAt: q.answeredAt, seconds: Math.round((q.msSpent ?? 0) / 1000),
    })),
  }
}

// ─── Teacher ────────────────────────────────────────────────────────────────

interface TestBody { title: string; dates: string[]; questionCount: number; kinds: TestKind[]; minutes: number; opensAt: string; closesAt: string; room?: boolean }

/** POST /api/classes/:id/tests — a new timed test on the words of the chosen lesson days. */
export const createTest = asyncHandler(async (req: Request, res: Response) => {
  const access = await classAccess(req, req.params.id)
  if (!access) { notFound(res, 'Không tìm thấy lớp.'); return }
  if (!access.isTeacher) { forbidden(res, 'Chỉ cô của lớp mới tạo được bài kiểm tra.'); return }
  const b = req.body as TestBody
  const dates = [...new Set(b.dates)].sort()
  // A room opens now and waits for the teacher's "Bắt đầu": only then is the closing time known.
  const now = Date.now()
  const hours = b.room ? { opensAt: now, closesAt: now + ROOM_WAIT_MS } : { opensAt: Date.parse(b.opensAt), closesAt: Date.parse(b.closesAt) }
  const settings = { ...b, title: b.title.trim(), dates, ...hours }
  const counts = settingsWordCounts(await wordsFor(access.cls._id, dates))
  const problem = testSettingsProblem(settings, counts.wordCount, counts.distinctMeaningCount, now)
  if (problem) { badRequest(res, problem); return }
  const t = await Test.create({
    classId: access.cls._id, title: settings.title, dates, questionCount: b.questionCount, kinds: [...new Set(b.kinds)], minutes: b.minutes,
    opensAt: new Date(settings.opensAt), closesAt: new Date(settings.closesAt), room: !!b.room, createdBy: access.userId,
  })
  await logActivity({
    classId: access.cls._id, actorId: access.userId, actorRole: 'teacher', action: 'test.create',
    details: { testId: String(t._id), title: t.title, dates, questionCount: t.questionCount, kinds: t.kinds, minutes: t.minutes, opensAt: t.opensAt, closesAt: t.closesAt, ...(t.room ? { room: true } : {}) },
  })
  created(res, testView(t.toObject() as unknown as TestLean, Date.now()))
})

/** GET /api/classes/:id/tests — teacher: every test with how many started / finished; student: theirs. */
export const listTests = asyncHandler(async (req: Request, res: Response) => {
  const access = await classAccess(req, req.params.id)
  if (!access) { notFound(res, 'Không tìm thấy lớp.'); return }
  if (!access.isTeacher && !access.isStudent) { forbidden(res, 'Em không ở trong lớp này.'); return }
  const now = Date.now()
  const tests = (await Test.find({ classId: access.cls._id }).sort({ opensAt: -1 }).limit(200).lean()) as unknown as TestLean[]
  if (access.isTeacher) {
    const attempts = await TestAttempt.find({ testId: { $in: tests.map((t) => t._id) } }, 'testId finishedAt deadline handedIn').lean()
    const by = new Map<string, { started: number; finished: number }>()
    for (const a of attempts) {
      const k = String(a.testId)
      const c = by.get(k) ?? { started: 0, finished: 0 }
      c.started += 1
      if (a.finishedAt || now >= a.deadline.getTime()) c.finished += 1
      by.set(k, c)
    }
    ok(res, { students: access.cls.studentIds.length, items: tests.map((t) => ({ ...testView(t, now), ...(by.get(String(t._id)) ?? { started: 0, finished: 0 }) })) })
    return
  }
  const mine = (await TestAttempt.find({ studentId: access.userId, testId: { $in: tests.map((t) => t._id) } }).lean()) as unknown as AttemptLean[]
  const byTest = new Map(mine.map((a) => [String(a.testId), a]))
  const roomIds = tests.filter((t) => t.room).map((t) => t._id)
  const inRoom = new Set(roomIds.length ? (await TestEntry.find({ studentId: access.userId, testId: { $in: roomIds } }, 'testId').lean()).map((e) => String(e.testId)) : [])
  // A student sees tests still to come, open ones, and closed ones they did (or missed in the last 30 days).
  const recent = now - 30 * 86_400_000
  const items = []
  for (const t of tests) {
    const a = byTest.has(String(t._id)) ? await settle(byTest.get(String(t._id))!, now) : null
    if (!a && (ms(t.closesAt)! < recent || (t.room && !t.roomStartedAt && ms(t.closesAt)! <= now))) continue
    items.push({
      ...testView(t, now), joined: inRoom.has(String(t._id)), status: statusOf(a, now), attemptId: a ? String(a._id) : null,
      score: a && (a.finishedAt || now >= ms(a.deadline)!) ? (a.score ?? testScore(a.correct, a.total)) : null,
      correct: a && (a.finishedAt || now >= ms(a.deadline)!) ? a.correct : null, total: a?.total ?? null,
    })
  }
  ok(res, { items })
})

export async function teacherTest(req: Request, res: Response) {
  const t = (await Test.findById(req.params.id).lean()) as unknown as TestLean | null
  if (!t) { notFound(res, 'Không tìm thấy bài kiểm tra.'); return null }
  const access = await classAccess(req, t.classId)
  if (!access?.isTeacher) { forbidden(res, 'Chỉ cô của lớp mới xem/sửa được bài kiểm tra này.'); return null }
  return { t, access }
}

/** What this student is doing right now (utils/roomRules.ts liveState). */
export function liveOf(t: TestLean, a: AttemptLean | null, joined: boolean, now: number) {
  const open = a?.aways?.at(-1)
  return liveState({
    room: !!t.room, joined, started: !!t.roomStartedAt,
    attempt: a && {
      finished: !!a.finishedAt || now >= ms(a.deadline)!, startedAt: ms(a.startedAt)!, lastSeenAt: ms(a.lastSeenAt),
      lastAnswerAt: a.questions.reduce<number | null>((m, q) => (q.answeredAt ? Math.max(m ?? 0, ms(q.answeredAt)!) : m), null),
      awaySince: open && open.ms == null ? ms(open.at) : null,
    },
  }, now)
}

/** Scores of each student's finished tests of this class that were NOT done with the projected code. */
async function homeScoresOf(classId: unknown, studentIds: readonly string[]): Promise<Map<string, number[]>> {
  const home = await Test.find({ classId, room: { $ne: true } }, '_id').lean()
  const found = home.length ? await TestAttempt.find({ testId: { $in: home.map((x) => x._id) }, studentId: { $in: studentIds }, score: { $ne: null } }, 'studentId score').lean() : []
  const out = new Map<string, number[]>()
  for (const a of found) out.set(String(a.studentId), [...(out.get(String(a.studentId)) ?? []), a.score!])
  return out
}

/** GET /api/tests/:id/results — every student of the class (and anybody who did it and left since). */
export const testResults = asyncHandler(async (req: Request, res: Response) => {
  const found = await teacherTest(req, res)
  if (!found) return
  const { t, access } = found
  const now = Date.now()
  const raw = (await TestAttempt.find({ testId: t._id }).lean()) as unknown as AttemptLean[]
  const attempts = await Promise.all(raw.map((a) => settle(a, now)))
  const byStudent = new Map(attempts.map((a) => [String(a.studentId), a]))
  const ids = [...new Set([...access.cls.studentIds.map(String), ...byStudent.keys()])]
  const users = await User.find({ _id: { $in: ids } }, 'name username').lean()
  const inClass = new Set(access.cls.studentIds.map(String))
  const nameOf = new Map(users.map((u) => [String(u._id), u.name]))
  const seen = new Map(attempts.map((a): [string, AskAttempt] => [String(a.studentId), {
    studentId: String(a.studentId), name: nameOf.get(String(a.studentId)) ?? '', questions: a.questions.map(askQuestionOf),
    aways: (a.aways ?? []).map((x) => ({ at: ms(x.at)!, index: x.index, ms: x.ms })), devices: a.devices ?? [],
    finished: !!a.finishedAt || now >= ms(a.deadline)!, score: a.score,
  }]))
  const entries = t.room ? await TestEntry.find({ testId: t._id }, 'studentId how').lean() : []
  const joined = new Map(entries.map((e) => [String(e.studentId), e.how]))
  const homeScores = t.room ? await homeScoresOf(t.classId, ids) : new Map<string, number[]>()
  const rows = users
    .map((u) => {
      const id = String(u._id)
      const a = byStudent.get(id)
      const mine = seen.get(id)
      return {
        student: { id, name: u.name, username: u.username ?? '', inClass: inClass.has(id) },
        attempt: a ? { ...attemptViewForTeacher(a, now), check: a.check ? { result: a.check.result, at: a.check.at } : null } : null,
        joined: joined.get(id) ?? null,
        live: liveOf(t, a ?? null, joined.has(id), now),
        // Guesses for the teacher only (askAgainRules.ts): never sent to a student or a parent.
        askAgain: mine ? { ...askAgain({ mine, others: [...seen.values()].filter((x) => x.studentId !== id), room: !!t.room, homeScores: homeScores.get(id) ?? [] }), awayTimes: realAways(mine).length } : null,
      }
    })
    .sort((x, y) => x.student.name.localeCompare(y.student.name, 'vi'))
  ok(res, { test: testView(t, now), className: access.cls.name, serverNow: now, rows })
})

interface TestPatch { title?: string; closesAt?: string; close?: boolean; dates?: string[]; questionCount?: number; kinds?: TestKind[]; minutes?: number; opensAt?: string }

/** PATCH /api/tests/:id — name and closing time any time; the rest only before anybody started; `close` = close now. */
export const updateTest = asyncHandler(async (req: Request, res: Response) => {
  const found = await teacherTest(req, res)
  if (!found) return
  const { t, access } = found
  const b = req.body as TestPatch
  // The hours of a test in class come from "Bắt đầu", never typed.
  if (t.room) { delete b.opensAt; delete b.closesAt }
  const now = Date.now()
  if (b.close && Object.keys(b).length > 1) { badRequest(res, 'Đóng bài sớm thì không sửa gì khác cùng lúc.'); return }
  const attempts = await TestAttempt.countDocuments({ testId: t._id })
  const settingsChange = b.dates !== undefined || b.questionCount !== undefined || b.kinds !== undefined || b.minutes !== undefined || b.opensAt !== undefined
  if (settingsChange) {
    const problem = testEditProblem(attempts)
    if (problem) { conflict(res, problem, 'TEST_STARTED'); return }
  }
  const before = { title: t.title, dates: t.dates, questionCount: t.questionCount, kinds: t.kinds, minutes: t.minutes, opensAt: t.opensAt, closesAt: t.closesAt }
  const next = {
    title: (b.title ?? t.title).trim(), dates: b.dates ? [...new Set(b.dates)].sort() : t.dates, questionCount: b.questionCount ?? t.questionCount,
    kinds: b.kinds ? [...new Set(b.kinds)] : t.kinds, minutes: b.minutes ?? t.minutes,
    opensAt: b.opensAt ? new Date(b.opensAt) : t.opensAt, closesAt: b.closesAt ? new Date(b.closesAt) : t.closesAt,
  }
  let closedEarlyAt = t.closedEarlyAt ?? null
  if (b.close) {
    if (testWindowState({ opensAt: ms(t.opensAt)!, closesAt: ms(t.closesAt)! }, now) === 'closed') { conflict(res, 'Bài này đã đóng rồi.', 'TEST_CLOSED'); return }
    next.closesAt = new Date(now)
    if (next.opensAt.getTime() > now) next.opensAt = new Date(now)
    closedEarlyAt = new Date(now)
  } else {
    const counts = settingsWordCounts(await wordsFor(t.classId, next.dates))
    // Re-checked like a new test, except a closing time already past may stay (an old test renamed).
    const problem = testSettingsProblem({ ...next, opensAt: next.opensAt.getTime(), closesAt: next.closesAt.getTime() },
      settingsChange ? counts.wordCount : Math.max(counts.wordCount, next.questionCount), settingsChange ? counts.distinctMeaningCount : 99, now,
      b.closesAt !== undefined && next.closesAt.getTime() !== ms(t.closesAt))
    if (problem) { badRequest(res, problem); return }
  }
  const updated = await Test.findByIdAndUpdate(t._id, { $set: { ...next, closedEarlyAt } }, { new: true }).lean()
  // Attempts still running follow the new closing time: start + time limit, never after closing.
  if (next.closesAt.getTime() !== ms(t.closesAt)) {
    await TestAttempt.updateMany(
      { testId: t._id, finishedAt: null, deadline: { $gt: new Date(now) } },
      [{ $set: { deadline: { $min: [{ $add: ['$startedAt', next.minutes * 60_000] }, next.closesAt] } } }],
    )
  }
  const changes = changedFields(before as Record<string, unknown>, next as Record<string, unknown>)
  await logActivity({
    classId: t.classId, actorId: access.userId, actorRole: 'teacher', action: b.close ? 'test.close' : 'test.update',
    details: { testId: String(t._id), title: next.title, changes },
  })
  ok(res, testView(updated as unknown as TestLean, Date.now()))
})

/** DELETE /api/tests/:id — only while nobody has started it (students' work is evidence). */
export const deleteTest = asyncHandler(async (req: Request, res: Response) => {
  const found = await teacherTest(req, res)
  if (!found) return
  const { t, access } = found
  const problem = testDeleteProblem(await TestAttempt.countDocuments({ testId: t._id }))
  if (problem) { conflict(res, problem, 'TEST_STARTED'); return }
  await logActivity({
    classId: t.classId, actorId: access.userId, actorRole: 'teacher', action: 'test.delete',
    details: { testId: String(t._id), title: t.title, dates: t.dates, questionCount: t.questionCount, minutes: t.minutes },
  })
  await Test.deleteOne({ _id: t._id })
  await TestEntry.deleteMany({ testId: t._id })
  ok(res, { deleted: true })
})

// ─── Student ────────────────────────────────────────────────────────────────

/** POST /api/tests/:id/attempts — start (or come back to) the one attempt; the server makes the paper. */
export const startAttempt = asyncHandler(async (req: Request, res: Response) => {
  const t = (await Test.findById(req.params.id).lean()) as unknown as TestLean | null
  if (!t) { notFound(res, 'Không tìm thấy bài kiểm tra.'); return }
  const access = await classAccess(req, t.classId)
  if (!access?.isStudent) { forbidden(res, 'Em không ở trong lớp này.'); return }
  const now = Date.now()
  const existing = (await TestAttempt.findOne({ testId: t._id, studentId: access.userId }).lean()) as unknown as AttemptLean | null
  const { deviceId } = req.body as { deviceId?: string }
  if (existing) {
    await touch(existing, now, deviceId)
    ok(res, attemptViewForStudent(await settle(existing, now), t, now)); return
  }
  const state = testWindowState({ opensAt: ms(t.opensAt)!, closesAt: ms(t.closesAt)! }, now)
  if (state === 'notOpen') { conflict(res, 'Bài kiểm tra chưa mở.', 'TEST_NOT_OPEN'); return }
  if (state === 'closed') { conflict(res, 'Bài kiểm tra đã đóng — em không làm kịp lần này.', 'TEST_CLOSED'); return }
  if (t.room) {
    const problem = roomStartProblem({ joined: !!(await TestEntry.exists({ testId: t._id, studentId: access.userId })), state: roomStateOf(t, now) })
    if (problem) { conflict(res, problem.message, problem.code); return }
  }

  const words = await wordsFor(t.classId, t.dates)
  // Words deleted since the test was set: a shorter paper, but never fewer than the minimum.
  const count = Math.min(t.questionCount, settingsWordCounts(words).wordCount)
  if (count < TEST_LIMITS.questionsMin) { conflict(res, 'Bài kiểm tra không còn đủ từ — báo cô nhé.', 'TEST_NO_WORDS'); return }
  const paper = buildPaper(words, count, t.kinds, () => randomInt(0, 2 ** 32) / 2 ** 32)
  // How the child did on these words until now: the later guesses compare them with themselves.
  const past = new Map((await WordProgress.find({ studentId: access.userId, wordId: { $in: paper.map((q) => q.wordId) } }, 'wordId correct wrong').lean()).map((w) => [String(w.wordId), w]))
  try {
    const a = await TestAttempt.create({
      testId: t._id, classId: t.classId, studentId: access.userId, startedAt: new Date(now),
      deadline: new Date(attemptDeadline(now, t.minutes, ms(t.closesAt)!)), total: paper.length,
      lastSeenAt: new Date(now), devices: deviceId ? [deviceId] : [],
      questions: paper.map((q) => ({
        ...q, given: null, correct: false, answeredAt: null, msSpent: 0,
        pastRight: past.get(String(q.wordId))?.correct ?? 0, pastWrong: past.get(String(q.wordId))?.wrong ?? 0,
      })),
    })
    await logActivity({
      classId: t.classId, actorId: access.userId, actorRole: 'student', studentId: access.userId, action: 'test.start',
      details: { testId: String(t._id), title: t.title, questions: paper.length, deadline: a.deadline },
    })
    created(res, attemptViewForStudent(a.toObject() as unknown as AttemptLean, t, now))
  } catch (err) {
    if ((err as { code?: number })?.code !== 11000) throw err
    // "Bắt đầu" pressed twice at once: the first attempt made is the one.
    const a = (await TestAttempt.findOne({ testId: t._id, studentId: access.userId }).lean()) as unknown as AttemptLean
    ok(res, attemptViewForStudent(a, t, now))
  }
})

/** A sign of life from the open page (every 30 s, and with every answer). At most 10 devices are kept. */
async function touch(a: AttemptLean, now: number, deviceId?: string) {
  if (a.finishedAt) return
  const isNew = deviceId && !a.devices?.includes(deviceId) && (a.devices?.length ?? 0) < 10
  await TestAttempt.updateOne({ _id: a._id, finishedAt: null }, { $set: { lastSeenAt: new Date(now) }, ...(isNew ? { $addToSet: { devices: deviceId } } : {}) })
}

const AWAYS_MAX = 200
/** Answering or coming back ends an absence still open. `goneMs`: measured by the page — longer when "away" reached us late. */
async function closeAway(a: AttemptLean, now: number, goneMs = 0) {
  const i = (a.aways?.length ?? 0) - 1
  if (i < 0 || a.aways![i].ms != null) return false
  const gone = Math.min(Math.max(now - ms(a.aways![i].at)!, goneMs), now - ms(a.startedAt)!)
  await TestAttempt.updateOne({ _id: a._id, finishedAt: null, [`aways.${i}.ms`]: null }, { $set: { [`aways.${i}.at`]: new Date(now - gone), [`aways.${i}.ms`]: gone } })
  return true
}

/**
 * POST /api/test-attempts/:id/presence { state: away | back | here, index, ms? } — the child left
 * the screen (another app, screen off), came back, or is simply still there. If "away" never
 * arrived (the phone froze the page first), "back" brings how long it was.
 */
export const presence = asyncHandler(async (req: Request, res: Response) => {
  const found = await ownAttempt(req, res)
  if (!found) return
  const { a } = found
  const now = Date.now()
  const b = req.body as { state: 'away' | 'back' | 'here'; index: number; ms?: number; deviceId?: string }
  if (a.finishedAt || now >= ms(a.deadline)!) { ok(res, { saved: false }); return }
  await touch(a, now, b.deviceId)
  const aways = a.aways ?? []
  const push = (gone: number | null) => TestAttempt.updateOne(
    { _id: a._id, finishedAt: null, aways: { $size: aways.length } },
    { $push: { aways: { at: new Date(now - (gone ?? 0)), index: Math.min(b.index, a.total - 1), ms: gone } } },
  )
  if (b.state === 'away') {
    if (aways.at(-1)?.ms !== null && aways.length < AWAYS_MAX) await push(null)
  } else if (!(await closeAway(a, now, b.ms)) && b.state === 'back' && b.ms && aways.length < AWAYS_MAX) {
    await push(Math.min(Math.round(b.ms), now - ms(a.startedAt)!))
  }
  ok(res, { saved: true })
})

/** PUT /api/tests/:id/students/:studentId/check { result } — after asking the child aloud. The score stays. */
export const checkAttempt = asyncHandler(async (req: Request, res: Response) => {
  const found = await teacherTest(req, res)
  if (!found) return
  const { t, access } = found
  const { result } = req.body as { result: 'knows' | 'doesNot' }
  const { studentId } = req.params
  const r = await TestAttempt.updateOne({ testId: t._id, studentId }, { $set: { check: { result, at: new Date(), by: access.userId } } })
  if (!r.matchedCount) { notFound(res, 'Em chưa làm bài này.'); return }
  await logActivity({ classId: t.classId, actorId: access.userId, actorRole: 'teacher', studentId, action: 'test.check', details: { testId: String(t._id), title: t.title, result } })
  ok(res, { saved: true })
})

async function ownAttempt(req: Request, res: Response) {
  const a = (await TestAttempt.findById(req.params.id).lean()) as unknown as AttemptLean | null
  if (!a || String(a.studentId) !== userOf(req).id) { notFound(res, 'Không tìm thấy bài làm.'); return null }
  const t = (await Test.findById(a.testId).lean()) as unknown as TestLean | null
  if (!t) { notFound(res, 'Không tìm thấy bài kiểm tra.'); return null }
  return { a, t }
}

/** GET /api/test-attempts/:id — the student's own attempt (to continue, or the result). */
export const getAttempt = asyncHandler(async (req: Request, res: Response) => {
  const found = await ownAttempt(req, res)
  if (!found) return
  const now = Date.now()
  ok(res, attemptViewForStudent(await settle(found.a, now), found.t, now))
})

/** PUT /api/test-attempts/:id/answers/:index { given, msSpent } — one answer, once, graded here. */
export const answerQuestion = asyncHandler(async (req: Request, res: Response) => {
  const found = await ownAttempt(req, res)
  if (!found) return
  const { a, t } = found
  const index = Number(req.params.index)
  const now = Date.now()
  const problem = answerProblem({ finishedAt: ms(a.finishedAt), deadline: ms(a.deadline)!, answered: a.questions.map((q) => q.given != null) }, index, now)
  if (problem) { conflict(res, problem, 'TEST_ANSWER'); return }
  const { given, msSpent, deviceId } = req.body as { given: string; msSpent: number; deviceId?: string }
  const q = a.questions[index]
  const clean = cleanTestGiven(given)
  const right = isTestAnswerRight(q, clean)
  // Only if still unanswered and not handed in: two sends of the same answer count once.
  const r = await TestAttempt.updateOne(
    { _id: a._id, finishedAt: null, [`questions.${index}.given`]: null },
    {
      $set: { [`questions.${index}.given`]: clean, [`questions.${index}.correct`]: right, [`questions.${index}.answeredAt`]: new Date(now), [`questions.${index}.msSpent`]: Math.min(Math.max(0, Math.round(msSpent)), t.minutes * 60_000) },
      $inc: { correct: right ? 1 : 0 },
    },
  )
  if (!r.modifiedCount) { conflict(res, 'Câu này em đã trả lời rồi.', 'TEST_ANSWER'); return }
  await touch(a, now, deviceId)
  await closeAway(a, now)
  const fresh = (await TestAttempt.findById(a._id).lean()) as unknown as AttemptLean
  ok(res, attemptViewForStudent(fresh, t, now))
})

/** POST /api/test-attempts/:id/finish — "Nộp bài": the score is fixed (unanswered = wrong). */
export const finishAttempt = asyncHandler(async (req: Request, res: Response) => {
  const found = await ownAttempt(req, res)
  if (!found) return
  const { a, t } = found
  const now = Date.now()
  if (!a.finishedAt) {
    // Pressed after the time ran out: recorded as timed out (the grace is only for answers already on their way).
    const late = now > ms(a.deadline)!
    if (await closeAttempt(a._id, late ? a.deadline : new Date(now), !late) && !late) {
      const r = await TestAttempt.findById(a._id, 'correct total score').lean()
      await logActivity({
        classId: t.classId, actorId: String(a.studentId), actorRole: 'student', studentId: a.studentId, action: 'test.finish',
        details: { testId: String(t._id), title: t.title, correct: r?.correct, total: r?.total, score: r?.score },
      })
    }
  }
  const fresh = (await TestAttempt.findById(a._id).lean()) as unknown as AttemptLean
  ok(res, attemptViewForStudent(fresh, t, now))
})
