import crypto from 'node:crypto'
import type { Request, Response } from 'express'
import { Box, type IBox } from '../models/Box.js'
import { ReviewLog } from '../models/Study.js'
import { VocabWord } from '../models/VocabWord.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { ok, notFound } from '../utils/response.js'
import { addDays, dayInZone } from '../utils/srsRules.js'
import {
  currentStreak, dayBoxKey, dayCompleted, daysToNextStreakBox, ODDS, pickMascot, STREAK_EVERY, streakBoxKey,
  streakMilestoneToday,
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

/** GET /api/boxes — my boxes, collection, streak and the odds. */
export const listBoxes = asyncHandler(async (req: Request, res: Response) => {
  const studentId = studentOf(req)
  const today = dayInZone(new Date())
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
  ok(res, {
    today,
    unopened: boxes.filter((b) => !b.openedAt).map(boxView),
    opened: boxes.filter((b) => b.openedAt).slice(0, 30).map(boxView),
    collection: [...collection.values()],
    streak: { days: streak, studiedToday: days.includes(today), toNextBox: daysToNextStreakBox(streak), every: STREAK_EVERY },
    odds: ODDS,
  })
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
