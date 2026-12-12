import type { Request, Response } from 'express'
import { Types } from 'mongoose'
import { ClassModel } from '../models/Class.js'
import { User } from '../models/User.js'
import { VocabWord } from '../models/VocabWord.js'
import { ReviewLog, WordProgress } from '../models/Study.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { ok, forbidden, notFound } from '../utils/response.js'
import { addDays, dayInZone } from '../utils/srsRules.js'
import { buildMonitoring } from '../utils/monitoringRules.js'
import type { AuthRequest } from '../middleware/auth.js'

/**
 * GET /api/classes/:id/monitoring?days=7|14|30 — the class's teacher only.
 * Answers are aggregated in MongoDB (per student+word, and per student+day), so
 * the review log can grow for years without being loaded whole. All numbers are
 * computed by buildMonitoring (utils/monitoringRules.ts, tested).
 */
export const classMonitoring = asyncHandler(async (req: Request, res: Response) => {
  const user = (req as AuthRequest).user!
  const cls = await ClassModel.findById(req.params.id, 'teacherId studentIds').lean()
  if (!cls) { notFound(res, 'Không tìm thấy lớp.'); return }
  if (String(cls.teacherId) !== user.id) { forbidden(res, 'Đây không phải lớp của bạn.'); return }

  ok(res, await loadMonitoring(cls, Number(req.query.days ?? 14)))
})

/** The class's monitoring over the last `rangeDays` days (also used by the parents' report). */
export async function loadMonitoring(cls: { _id: unknown; studentIds: Types.ObjectId[] }, rangeDays: number) {
  const today = dayInZone(new Date())
  const from = addDays(today, -(rangeDays - 1))
  const classId = new Types.ObjectId(String(cls._id))
  const studentIds = cls.studentIds

  const [students, words, progress, pairs, days] = await Promise.all([
    User.find({ _id: { $in: studentIds } }, 'name username').lean(),
    VocabWord.find({ classId }, 'date scope studentId kind word meaning').lean(),
    WordProgress.find({ classId, studentId: { $in: studentIds } }, 'studentId wordId box dueDate').lean(),
    ReviewLog.aggregate<{ _id: { s: Types.ObjectId; w: Types.ObjectId }; answers: number; correct: number; lastDay: string }>([
      { $match: { classId, studentId: { $in: studentIds } } },
      { $group: { _id: { s: '$studentId', w: '$wordId' }, answers: { $sum: 1 }, correct: { $sum: { $cond: ['$correct', 1, 0] } }, lastDay: { $max: '$day' } } },
    ]),
    ReviewLog.aggregate<{ _id: { s: Types.ObjectId; d: string }; answers: number; correct: number; ms: number }>([
      { $match: { classId, studentId: { $in: studentIds }, day: { $gte: from } } },
      { $group: { _id: { s: '$studentId', d: '$day' }, answers: { $sum: 1 }, correct: { $sum: { $cond: ['$correct', 1, 0] } }, ms: { $sum: '$msSpent' } } },
    ]),
  ])

  return buildMonitoring({
    today,
    rangeDays,
    students: students.map((s) => ({ id: String(s._id), name: s.name, username: s.username ?? '' })),
    words: words.map((w) => ({
      id: String(w._id), date: w.date, scope: w.scope, kind: w.kind, word: w.word, meaning: w.meaning,
      ...(w.studentId ? { studentId: String(w.studentId) } : {}),
    })),
    progress: progress.map((p) => ({ studentId: String(p.studentId), wordId: String(p.wordId), box: p.box, dueDate: p.dueDate })),
    pairs: pairs.map((p) => ({ studentId: String(p._id.s), wordId: String(p._id.w), answers: p.answers, correct: p.correct, lastDay: p.lastDay })),
    days: days.map((d) => ({ studentId: String(d._id.s), day: d._id.d, answers: d.answers, correct: d.correct, ms: d.ms })),
  })
}
