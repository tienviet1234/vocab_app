import type { Request, Response } from 'express'
import { Types } from 'mongoose'
import { ClassModel } from '../models/Class.js'
import { WeeklyCheck } from '../models/WeeklyCheck.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { forbidden, notFound, ok } from '../utils/response.js'
import { dayInZone } from '../utils/srsRules.js'
import { lastFullWeek, weekLabel } from '../utils/weeklyRules.js'
import { takeWeeklyChecks } from '../services/weeklyCheck.js'
import type { AuthRequest } from '../middleware/auth.js'

/** Weeks listed for the teacher to look back on (half a year). */
export const WEEKS_LISTED = 26

/**
 * GET /api/classes/:id/weekly-checks?week= — the class's teacher only (the students never see
 * it). Takes last week's check first if the Monday run has not (server asleep), then returns the
 * week asked (default: the last one) with its "đang tụt" students first.
 */
export const classWeeklyChecks = asyncHandler(async (req: Request, res: Response) => {
  const user = (req as AuthRequest).user!
  const cls = await ClassModel.findById(req.params.id, 'teacherId studentIds posBoxes').lean()
  if (!cls) { notFound(res, 'Không tìm thấy lớp.'); return }
  if (String(cls.teacherId) !== user.id) { forbidden(res, 'Đây không phải lớp của bạn.'); return }

  const latest = lastFullWeek(dayInZone(new Date()))
  await takeWeeklyChecks(cls, latest)
  const classId = new Types.ObjectId(String(cls._id))
  const weeks = (await WeeklyCheck.aggregate<{ _id: string; slipping: number }>([
    { $match: { classId } },
    { $group: { _id: '$week', slipping: { $sum: { $cond: [{ $gt: [{ $size: '$reasons' }, 0] }, 1, 0] } } } },
    { $sort: { _id: -1 } },
    { $limit: WEEKS_LISTED },
  ])).map((w) => ({ week: w._id, label: weekLabel(w._id), slipping: w.slipping }))
  const asked = (req.query as { week?: string }).week
  const week = asked && weeks.some((w) => w.week === asked) ? asked : (weeks[0]?.week ?? latest)
  const inClass = new Set(cls.studentIds.map(String))
  const rows = (await WeeklyCheck.find({ classId, week }).lean())
    .map((c) => ({
      studentId: String(c.studentId), name: c.name, inClass: inClass.has(String(c.studentId)),
      stats: c.stats, prev: c.prev, reasons: c.reasons, takenAt: c.createdAt,
    }))
    .sort((a, b) => b.reasons.length - a.reasons.length || a.name.localeCompare(b.name, 'vi'))
  ok(res, { week, label: weekLabel(week), weeks, rows })
})
