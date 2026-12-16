import type { Request, Response } from 'express'
import { Types } from 'mongoose'
import { ClassModel } from '../models/Class.js'
import { User } from '../models/User.js'
import { Box } from '../models/Box.js'
import { ReviewLog } from '../models/Study.js'
import { PosSortLog } from '../models/PosSort.js'
import { SpeedRound } from '../models/SpeedRound.js'
import { TestAttempt } from '../models/Test.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { forbidden, notFound, ok } from '../utils/response.js'
import { addDays, dayInZone } from '../utils/srsRules.js'
import { avatarMascot, DEFAULT_DAILY_GOAL, isDailyGoal } from '../utils/pointsRules.js'
import { currentStreak } from '../utils/rewardRules.js'
import { wornFrame } from '../utils/collectionRules.js'
import { childName } from '../utils/reportRules.js'
import { STUDYING_NOW_MS, emptyFacts, type YardFacts, type YardKid } from '../utils/yardRules.js'
import type { AuthRequest } from '../middleware/auth.js'
import { homeworkDays, pointDays } from './pointsController.js'

const userOf = (req: Request) => (req as AuthRequest).user!

/**
 * GET /api/classes/:id/yard — "Sân lớp": every child of the class as a mascot with today's
 * FACTS (utils/yardRules.ts turns them into the app-written bubbles). Short names only, no
 * points, no ranks. The class's teacher always; students while the class board is on.
 */
export const yard = asyncHandler(async (req: Request, res: Response) => {
  const user = userOf(req)
  const cls = await ClassModel.findById(req.params.id, 'teacherId studentIds leaderboardOn').lean()
  if (!cls) { notFound(res, 'Không tìm thấy lớp.'); return }
  const isTeacher = user.role === 'teacher' && String(cls.teacherId) === user.id
  const isStudent = user.role === 'student' && cls.studentIds.some((s) => String(s) === user.id)
  if (!isTeacher && !isStudent) { forbidden(res, 'Bạn không ở trong lớp này.'); return }
  const on = cls.leaderboardOn !== false
  const now = new Date()
  const today = dayInZone(now)
  const base = { on, today, me: isStudent ? user.id : null }
  if (!on && !isTeacher) { ok(res, { ...base, kids: [] }); return }

  const ids = cls.studentIds
  const classId = new Types.ObjectId(String(cls._id))
  const recent = new Date(now.getTime() - STUDYING_NOW_MS)
  const inClass = { classId, studentId: { $in: ids } }
  const [students, boxes, wordsToday, studyDays, nowStudy, nowSort, nowSpeed, attempts, points, homework] = await Promise.all([
    User.find({ _id: { $in: ids } }, 'name avatarFrame dailyGoal').lean(),
    Box.find({ studentId: { $in: ids }, openedAt: { $ne: null }, mascotId: { $ne: null } }, 'studentId mascotId openedAt').lean(),
    ReviewLog.aggregate<{ _id: Types.ObjectId; n: number }>([
      { $match: { ...inClass, day: today, correct: true } },
      { $group: { _id: { s: '$studentId', w: '$wordId' } } },
      { $group: { _id: '$_id.s', n: { $sum: 1 } } },
    ]),
    // Streak = study days in ANY class (as on the student's own home page).
    ReviewLog.aggregate<{ _id: { s: Types.ObjectId; d: string } }>([
      { $match: { studentId: { $in: ids }, day: { $gte: addDays(today, -400) } } },
      { $group: { _id: { s: '$studentId', d: '$day' } } },
    ]),
    ReviewLog.distinct('studentId', { ...inClass, createdAt: { $gte: recent } }),
    PosSortLog.distinct('studentId', { ...inClass, createdAt: { $gte: recent } }),
    SpeedRound.distinct('studentId', { ...inClass, createdAt: { $gte: recent } }),
    TestAttempt.find({ ...inClass, finishedAt: { $gte: new Date(now.getTime() - 36 * 3600_000) } }, 'studentId finishedAt').lean(),
    // The daily goal is the child's own, over every class (same number as their goal card).
    pointDays(ids),
    homeworkDays(ids, classId),
  ])

  const facts = new Map<string, YardFacts>(ids.map((s) => [String(s), emptyFacts()]))
  const at = (s: unknown) => facts.get(String(s))
  for (const r of wordsToday) { const f = at(r._id); if (f) f.wordsToday = r.n }
  const days = new Map<string, string[]>()
  for (const r of studyDays) days.set(String(r._id.s), [...(days.get(String(r._id.s)) ?? []), r._id.d])
  for (const [s, list] of days) {
    const f = at(s)
    if (!f) continue
    f.streak = currentStreak(list, today)
    f.studiedToday = list.includes(today)
  }
  for (const s of [...nowStudy, ...nowSort, ...nowSpeed]) { const f = at(s); if (f) f.studyingNow = true }
  for (const a of attempts) { const f = at(a.studentId); if (f && a.finishedAt && dayInZone(a.finishedAt) === today) f.testsFinished += 1 }
  for (const h of homework) { const f = at(h.studentId); if (f && h.day === today) f.homeworkOnTime += h.count }

  const opened = new Map<string, typeof boxes>()
  for (const b of boxes) opened.set(String(b.studentId), [...(opened.get(String(b.studentId)) ?? []), b])
  const kids: YardKid[] = students.map((s) => {
    const id = String(s._id)
    const f = facts.get(id) ?? emptyFacts()
    const mine = opened.get(id) ?? []
    const goal = isDailyGoal(s.dailyGoal) ? s.dailyGoal : DEFAULT_DAILY_GOAL
    f.goalReached = (points.get(id)?.get(today) ?? 0) >= goal
    const latestToday = mine
      .filter((b) => b.openedAt && dayInZone(b.openedAt) === today)
      .sort((a, b) => b.openedAt!.getTime() - a.openedAt!.getTime())[0]
    f.boxMascotId = latestToday?.mascotId ?? null
    return { id, shortName: childName(s.name), mascotId: avatarMascot(mine), frame: wornFrame(s.avatarFrame, mine.map((b) => b.mascotId!)), facts: f }
  })
  // Stable order (by id) → every child keeps their spot in the yard between refreshes.
  kids.sort((a, b) => a.id.localeCompare(b.id))
  ok(res, { ...base, kids })
})
