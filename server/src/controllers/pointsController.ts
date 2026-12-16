import type { Request, Response } from 'express'
import { Types } from 'mongoose'
import { ClassModel } from '../models/Class.js'
import { User } from '../models/User.js'
import { Box } from '../models/Box.js'
import { ReviewLog } from '../models/Study.js'
import { PosSortLog } from '../models/PosSort.js'
import { SpeedRound } from '../models/SpeedRound.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { ok, forbidden, notFound } from '../utils/response.js'
import { dayInZone } from '../utils/srsRules.js'
import {
  avatarMascot, buildLeaderboard, DEFAULT_DAILY_GOAL, goalWeek, isDailyGoal, pointsByDay, weekStart, type DailyGoal,
} from '../utils/pointsRules.js'
import type { AuthRequest } from '../middleware/auth.js'
import { Assignment, HomeworkCompletion, Submission } from '../models/Homework.js'
import { classProgress, unitStatusOf, unitsOf } from '../services/homeworkProgress.js'
import { onTimeBonusAt } from '../utils/homeworkRules.js'
import { wornFrame } from '../utils/collectionRules.js'

const userOf = (req: Request) => (req as AuthRequest).user!

/**
 * Points per student per day, worked out from the answers kept on the server
 * (utils/pointsRules.ts). `classId` = only that class (leaderboard); without = every class (daily goal).
 */
export async function pointDays(studentIds: Types.ObjectId[], classId?: Types.ObjectId) {
  const match = { studentId: { $in: studentIds }, ...(classId ? { classId } : {}) }
  const perWordDay = [
    { $match: { ...match, correct: true } },
    { $group: { _id: { s: '$studentId', w: '$wordId', d: '$day' }, n: { $sum: 1 } } },
  ]
  const toCounts = (rows: { _id: { s: unknown; d: string }; n: number }[]) => rows.map((r) => ({ studentId: String(r._id.s), day: r._id.d, right: r.n }))
  const [study, sort, speed] = await Promise.all([
    ReviewLog.aggregate(perWordDay),
    PosSortLog.aggregate(perWordDay),
    SpeedRound.aggregate([{ $match: match }, { $group: { _id: { s: '$studentId', d: '$day' }, n: { $sum: '$correct' } } }]),
  ])
  return pointsByDay({ study: toCounts(study), sort: toCounts(sort), speed: toCounts(speed), homework: await homeworkDays(studentIds, classId) })
}

/**
 * Classes these students ever worked in — including one the teacher has since removed
 * them from: ⭐ earned there are never taken back (owner rule), so the student's own
 * total keeps the homework bonus of a class they left.
 */
async function classesWorkedIn(studentIds: Types.ObjectId[]): Promise<Types.ObjectId[]> {
  const who = { studentId: { $in: studentIds } }
  const [study, sort, speed, handedIn, kept] = await Promise.all([
    ReviewLog.distinct('classId', who),
    PosSortLog.distinct('classId', who),
    SpeedRound.distinct('classId', who),
    Submission.distinct('assignmentId', who),
    HomeworkCompletion.distinct('assignmentId', who),
  ])
  const viaHomework = handedIn.length || kept.length
    ? await Assignment.distinct('classId', { _id: { $in: [...handedIn, ...kept] } })
    : []
  return [...study, ...sort, ...speed, ...viaHomework] as Types.ObjectId[]
}

/**
 * Homework done on time (+20 ⭐ each), per student and day. With `classId` (leaderboard):
 * that class, its current students. Without (the student's own ⭐): every class they are
 * in or ever worked in.
 */
export async function homeworkDays(studentIds: Types.ObjectId[], classId?: Types.ObjectId) {
  const classes = classId
    ? await ClassModel.find({ _id: classId }, 'studentIds posBoxes').lean()
    : await ClassModel.find({ $or: [{ studentIds: { $in: studentIds } }, { _id: { $in: await classesWorkedIn(studentIds) } }] }, 'studentIds posBoxes').lean()
  const counts = new Map<string, number>()
  const wanted = new Set(studentIds.map(String))
  for (const cls of classes) {
    const assignments = await Assignment.find({ classId: cls._id }).lean()
    if (!assignments.length) continue
    const students = classId ? cls.studentIds.map(String).filter((s) => wanted.has(s)) : [...wanted]
    const { statuses } = await classProgress(cls, assignments, students)
    // A "bài nhiều phần" earns its +20 ⭐ once, when every part is done on time.
    for (const unit of unitsOf(assignments)) {
      for (const student of students) {
        const status = unitStatusOf(unit, statuses, student)
        if (!status) continue
        const at = onTimeBonusAt(status, unit.createdAt)
        if (at === null) continue
        const k = `${student}|${dayInZone(new Date(at))}`
        counts.set(k, (counts.get(k) ?? 0) + 1)
      }
    }
  }
  return [...counts].map(([k, count]) => {
    const [studentId, day] = k.split('|')
    return { studentId, day, count }
  })
}

/**
 * GET /api/classes/:id/leaderboard — the whole class, by total ⭐ (never reset), with this
 * week's and today's. The class's teacher always sees it; students while it is on.
 */
export const leaderboard = asyncHandler(async (req: Request, res: Response) => {
  const user = userOf(req)
  const cls = await ClassModel.findById(req.params.id, 'teacherId studentIds leaderboardOn').lean()
  if (!cls) { notFound(res, 'Không tìm thấy lớp.'); return }
  const isTeacher = user.role === 'teacher' && String(cls.teacherId) === user.id
  const isStudent = user.role === 'student' && cls.studentIds.some((s) => String(s) === user.id)
  if (!isTeacher && !isStudent) { forbidden(res, 'Bạn không ở trong lớp này.'); return }
  const on = cls.leaderboardOn !== false
  const today = dayInZone(new Date())
  const base = { on, today, weekStart: weekStart(today), me: isStudent ? user.id : null }
  if (!on && !isTeacher) { ok(res, { ...base, students: [] }); return }

  const [students, days, boxes] = await Promise.all([
    User.find({ _id: { $in: cls.studentIds } }, 'name avatarFrame').lean(),
    pointDays(cls.studentIds, new Types.ObjectId(String(cls._id))),
    Box.find({ studentId: { $in: cls.studentIds }, openedAt: { $ne: null }, mascotId: { $ne: null } }, 'studentId mascotId openedAt').lean(),
  ])
  const opened = new Map<string, { mascotId?: string; openedAt?: Date }[]>()
  for (const b of boxes) opened.set(String(b.studentId), [...(opened.get(String(b.studentId)) ?? []), b])
  ok(res, {
    ...base,
    students: buildLeaderboard({
      today,
      students: students.map((s) => {
        const mine = opened.get(String(s._id)) ?? []
        return { id: String(s._id), name: s.name, mascotId: avatarMascot(mine), frame: wornFrame(s.avatarFrame, mine.map((b) => b.mascotId!)) }
      }),
      days,
    }),
  })
})

/** GET /api/me/points — the student's ⭐: today against the daily goal, this week day by day, total. */
export const myPoints = asyncHandler(async (req: Request, res: Response) => {
  const id = userOf(req).id
  const me = await User.findById(id, 'dailyGoal').lean()
  const goal: DailyGoal = isDailyGoal(me?.dailyGoal) ? me.dailyGoal : DEFAULT_DAILY_GOAL
  const today = dayInZone(new Date())
  const days = (await pointDays([new Types.ObjectId(id)])).get(id)
  let total = 0
  for (const pts of days?.values() ?? []) total += pts
  const week = goalWeek(today, goal, days)
  ok(res, { today, goal, todayPoints: days?.get(today) ?? 0, total, week })
})

/** PUT /api/me/daily-goal { goal } — one of the 3 goals. */
export const setDailyGoal = asyncHandler(async (req: Request, res: Response) => {
  const { goal } = req.body as { goal: DailyGoal }
  await User.updateOne({ _id: userOf(req).id }, { $set: { dailyGoal: goal } })
  ok(res, { goal })
})
