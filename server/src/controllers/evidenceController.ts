import type { Request, Response } from 'express'
import { Types } from 'mongoose'
import { ClassModel } from '../models/Class.js'
import { User } from '../models/User.js'
import { ActivityLog } from '../models/ActivityLog.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { forbidden, notFound, ok } from '../utils/response.js'
import { ACTIVITY_LABEL, EVIDENCE_KEEP_DAYS } from '../utils/evidenceRules.js'
import type { AuthRequest } from '../middleware/auth.js'

const PAGE_MAX = 200

/**
 * GET /api/classes/:id/activity-logs?studentId=&before=&limit= — the class's log of actions,
 * newest first (teacher of the class only). `before` = createdAt of the last line already shown.
 * Read-only: no route changes or deletes a line.
 */
export const listActivityLogs = asyncHandler(async (req: Request, res: Response) => {
  const cls = await ClassModel.findById(req.params.id, 'teacherId').lean()
  if (!cls) { notFound(res, 'Không tìm thấy lớp.'); return }
  if (String(cls.teacherId) !== (req as AuthRequest).user!.id) { forbidden(res, 'Đây không phải lớp của bạn.'); return }
  const q = req.query as { studentId?: string; before?: string; limit?: string }
  const limit = Math.min(Math.max(Number(q.limit) || 100, 1), PAGE_MAX)
  const filter: Record<string, unknown> = { classId: cls._id }
  if (q.studentId) filter.studentId = new Types.ObjectId(q.studentId)
  if (q.before) filter.createdAt = { $lt: new Date(q.before) }
  const lines = await ActivityLog.find(filter).sort({ createdAt: -1, _id: -1 }).limit(limit + 1).lean()
  const page = lines.slice(0, limit)
  const people = await User.find({ _id: { $in: [...new Set(page.flatMap((l) => [String(l.actorId), ...(l.studentId ? [String(l.studentId)] : [])]))] } }, 'name').lean()
  const names = new Map(people.map((u) => [String(u._id), u.name]))
  ok(res, {
    keepDays: EVIDENCE_KEEP_DAYS,
    items: page.map((l) => ({
      id: String(l._id), at: l.createdAt, action: l.action, label: ACTIVITY_LABEL[l.action],
      actorRole: l.actorRole, actorName: names.get(String(l.actorId)) ?? '',
      studentId: l.studentId ? String(l.studentId) : null, studentName: l.studentId ? names.get(String(l.studentId)) ?? '' : null,
      details: l.details ?? {},
    })),
    more: lines.length > limit,
  })
})
