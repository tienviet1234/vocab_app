import crypto from 'node:crypto'
import type { Request, Response } from 'express'
import { Box, type IBox } from '../models/Box.js'
import { ReviewLog } from '../models/Study.js'
import { VocabWord } from '../models/VocabWord.js'
import { ClassModel } from '../models/Class.js'
import { Assignment } from '../models/Homework.js'
import { classProgress } from '../services/homeworkProgress.js'
import { homeworkDayEarnedAt, homeworkStreakDays } from '../utils/homeworkRules.js'
import { User } from '../models/User.js'
import { frameProblem, setProgress, wornFrame } from '../utils/collectionRules.js'
import { avatarMascot } from '../utils/pointsRules.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { ok, notFound, badRequest } from '../utils/response.js'
import { addDays, dayInZone } from '../utils/srsRules.js'
import {
  currentStreak, dayBoxKey, dayCompleted, daysToNextStreakBox, homeworkBoxKey, homeworkStreakBoxKey, ODDS, pickMascot, STREAK_EVERY,
  streakBoxKey, streakMilestoneToday,
} from '../utils/rewardRules.js'
import type { AuthRequest } from '../middleware/auth.js'

const studentOf = (req: Request) => (req as AuthRequest).user!.id

type BoxDoc = Pick<IBox, 'key' | 'reason' | 'tier' | 'lessonDate' | 'streakDays' | 'earnedAt' | 'openedAt' | 'mascotId' | 'wasNew'> & { _id: unknown; classId?: unknown }
export function boxView(b: BoxDoc) {
  return {
    id: String(b._id), reason: b.reason, tier: b.tier, lessonDate: b.lessonDate, streakDays: b.streakDays,
    classId: b.classId ? String(b.classId) : undefined, earnedAt: b.earnedAt,
    openedAt: b.openedAt, mascotId: b.mascotId, wasNew: b.wasNew,
  }
}

/** Insert a box once per key; returns it only when it is NEW. */
async function grantOnce(studentId: string, key: string, fields: Partial<IBox>) {
  try {
    const res = await Box.updateOne(
      { studentId, key },
      { $setOnInsert: { ...fields, studentId, key, earnedAt: new Date() } },
      { upsert: true },
    )
    if (!res.upsertedId) return null
    return Box.findById(res.upsertedId).lean()
  } catch (err) {
    if ((err as { code?: number })?.code === 11000) return null // the same box granted by a parallel answer
    throw err
  }
}

/**
 * Called after every answer: grant the boxes this answer may have completed —
 * the lesson day of the answered word, and today's streak milestone.
 */
export async function grantRewards(studentId: string, classId: string, lessonDate: string, today: string) {
  const earned = []

  if (lessonDate <= today) {
    const words = await VocabWord.find({
      classId, date: lessonDate, $or: [{ scope: 'class' }, { scope: 'student', studentId }],
    }, 'scope').lean()
    const ids = words.map((w) => w._id)
    const correct = new Set((await ReviewLog.distinct('wordId', { studentId, wordId: { $in: ids }, correct: true })).map(String))
    const classIds = words.filter((w) => w.scope === 'class').map((w) => String(w._id))
    const notebookIds = words.filter((w) => w.scope === 'student').map((w) => String(w._id))
    if (dayCompleted(classIds, notebookIds, correct)) {
      const box = await grantOnce(studentId, dayBoxKey(classId, lessonDate), { classId: classId as never, reason: 'dayComplete', tier: 'common', lessonDate })
      if (box) earned.push(boxView(box))
    }
  }

  const days = await ReviewLog.distinct('day', { studentId, day: { $gte: addDays(today, -400) } })
  const milestone = streakMilestoneToday(days, today)
  if (milestone) {
    const box = await grantOnce(studentId, streakBoxKey(today), { reason: 'streak', tier: 'rare', streakDays: milestone })
    if (box) earned.push(boxView(box))
  }
  return earned
}

/** Homework of the last HOMEWORK_BOX_DAYS lesson days is checked for its box. */
const HOMEWORK_BOX_DAYS = 60

/**
 * Grant the homework boxes this student has earned (and not got yet), every class. Homework
 * "done" is computed when read, so this runs where the student looks (boxes, homework lists,
 * after a hand-in). Idempotent: one box per key.
 */
export async function grantHomeworkBoxes(studentId: string) {
  const earned = []
  const since = addDays(dayInZone(new Date()), -HOMEWORK_BOX_DAYS)
  const classes = await ClassModel.find({ studentIds: studentId }, 'name posBoxes studentIds').lean()
  for (const cls of classes) {
    const classId = String(cls._id)
    const recent = await Assignment.find({ classId: cls._id, date: { $gte: since } }).lean()
    if (!recent.length) continue
    const { statuses } = await classProgress(cls, recent, [studentId])
    const byDate = new Map<string, typeof recent>()
    for (const a of recent) byDate.set(a.date, [...(byDate.get(a.date) ?? []), a])
    for (const [date, list] of byDate) {
      const at = homeworkDayEarnedAt(list.map((a) => ({
        createdAt: a.createdAt, status: statuses.get(String(a._id))?.get(studentId) ?? { state: 'missing', late: false, at: null },
      })))
      if (at === null) continue
      const box = await grantOnce(studentId, homeworkBoxKey(classId, date), { classId: classId as never, reason: 'homework', tier: 'common', lessonDate: date })
      if (box) earned.push(boxView(box))
    }
    // The run is counted on the boxes already given (they never go away): the same answer every time.
    const [days, boxes] = await Promise.all([
      Assignment.distinct('date', { classId: cls._id }) as Promise<string[]>,
      Box.find({ studentId, classId: cls._id, reason: 'homework' }, 'lessonDate').lean(),
    ])
    for (const m of homeworkStreakDays(days, new Set(boxes.map((b) => b.lessonDate!)))) {
      const box = await grantOnce(studentId, homeworkStreakBoxKey(classId, m.date), {
        classId: classId as never, reason: 'homeworkStreak', tier: 'rare', lessonDate: m.date, streakDays: m.run,
      })
      if (box) earned.push(boxView(box))
    }
  }
  return earned
}

/** GET /api/boxes — my boxes, collection, streak and the odds. */
export const listBoxes = asyncHandler(async (req: Request, res: Response) => {
  const studentId = studentOf(req)
  const today = dayInZone(new Date())
  await grantHomeworkBoxes(studentId)
  const boxes = await Box.find({ studentId }).sort({ earnedAt: -1 }).lean()
  const days = await ReviewLog.distinct('day', { studentId, day: { $gte: addDays(today, -400) } })
  const streak = currentStreak(days, today)
  const collection = new Map<string, { mascotId: string; count: number; firstAt: Date }>()
  for (const b of [...boxes].reverse()) {
    if (!b.mascotId) continue
    const c = collection.get(b.mascotId) ?? { mascotId: b.mascotId, count: 0, firstAt: b.openedAt! }
    c.count += 1
    collection.set(b.mascotId, c)
  }
  const owned = [...collection.keys()]
  const me = await User.findById(studentId, 'avatarFrame').lean()
  ok(res, {
    today,
    avatar: { mascotId: avatarMascot(boxes.filter((b) => b.openedAt)), frame: wornFrame(me?.avatarFrame, owned) },
    sets: setProgress(owned),
    unopened: boxes.filter((b) => !b.openedAt).map(boxView),
    opened: boxes.filter((b) => b.openedAt).slice(0, 30).map(boxView),
    collection: [...collection.values()],
    streak: { days: streak, studiedToday: days.includes(today), toNextBox: daysToNextStreakBox(streak), every: STREAK_EVERY },
    odds: ODDS,
  })
})

/** PUT /api/me/avatar-frame { frame } — wear the frame of a complete set (null = none). */
export const setAvatarFrame = asyncHandler(async (req: Request, res: Response) => {
  const studentId = studentOf(req)
  const frame = (req.body as { frame: string | null }).frame
  const owned = (await Box.distinct('mascotId', { studentId, mascotId: { $exists: true } })).map(String)
  const problem = frameProblem(frame, owned)
  if (problem) { badRequest(res, problem); return }
  await User.updateOne({ _id: studentId }, frame === null ? { $unset: { avatarFrame: 1 } } : { $set: { avatarFrame: frame } })
  ok(res, { frame })
})

const secureRandom = () => crypto.randomInt(0, 2 ** 32) / 2 ** 32

/** POST /api/boxes/:id/opening — open a box. Opening twice returns the same mascot. */
export const openBox = asyncHandler(async (req: Request, res: Response) => {
  const studentId = studentOf(req)
  const box = await Box.findOne({ _id: req.params.id, studentId }).lean()
  if (!box) { notFound(res, 'Không tìm thấy hộp này.'); return }
  if (box.openedAt) { ok(res, boxView(box)); return }

  const owned = new Set((await Box.distinct('mascotId', { studentId, mascotId: { $exists: true } })).map(String))
  const mascot = pickMascot(box.tier, owned, secureRandom)
  // Only the first opening writes; a double tap gets the already-opened box.
  const opened = await Box.findOneAndUpdate(
    { _id: box._id, studentId, openedAt: { $exists: false } },
    { $set: { openedAt: new Date(), mascotId: mascot.id, wasNew: !owned.has(mascot.id) } },
    { new: true },
  ).lean()
  ok(res, boxView(opened ?? (await Box.findById(box._id).lean())!))
})
