import { randomBytes } from 'node:crypto'
import type { Request, Response } from 'express'
import { ClassModel } from '../models/Class.js'
import { User } from '../models/User.js'
import { ProgressReport } from '../models/ProgressReport.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { badRequest, created, forbidden, gone, notFound, ok } from '../utils/response.js'
import { buildFullReports } from '../services/progressReport.js'
import { REPORT_LIMITS, linkState, pickSections, reportRequestProblem, type ReportSection } from '../utils/reportRules.js'
import { logActivity } from '../services/activityLog.js'
import type { AuthRequest } from '../middleware/auth.js'

const DAY = 24 * 60 * 60 * 1000

/** The class, if the caller is its teacher (replies itself otherwise). */
async function ownClass(req: Request, res: Response) {
  const cls = await ClassModel.findById(req.params.id, 'name teacherId studentIds posBoxes').lean()
  if (!cls) { notFound(res, 'Không tìm thấy lớp.'); return null }
  if (String(cls.teacherId) !== (req as AuthRequest).user!.id) { forbidden(res, 'Đây không phải lớp của bạn.'); return null }
  return cls
}

/** GET /api/classes/:id/progress-preview?studentId=&days= — everything a report CAN show for one child (the teacher picks after). */
export const previewReport = asyncHandler(async (req: Request, res: Response) => {
  const cls = await ownClass(req, res)
  if (!cls) return
  const studentId = String(req.query.studentId)
  if (!cls.studentIds.some((s) => String(s) === studentId)) { badRequest(res, 'Em này không còn trong lớp.'); return }
  const full = (await buildFullReports(cls, [studentId], Number(req.query.days))).get(studentId)
  if (!full) { notFound(res, 'Không tìm thấy học sinh.'); return }
  ok(res, full)
})

function reportView(r: { _id: unknown; studentId: unknown; token: string; sections: ReportSection[]; periodDays: number; createdAt: Date; expiresAt: Date; revokedAt?: Date | null; views: number; lastViewedAt?: Date | null }, names: Map<string, string>) {
  return {
    id: String(r._id), studentId: String(r.studentId), studentName: names.get(String(r.studentId)) ?? '(đã rời lớp)',
    token: r.token, sections: r.sections, periodDays: r.periodDays, createdAt: r.createdAt, expiresAt: r.expiresAt,
    revokedAt: r.revokedAt ?? null, views: r.views, lastViewedAt: r.lastViewedAt ?? null, state: linkState(r, Date.now()),
  }
}

/**
 * POST /api/classes/:id/progress-reports { studentIds, days, sections, note } — one link per
 * child, each a snapshot of the chosen parts only, working REPORT_LIMITS.linkDays days.
 */
export const createReports = asyncHandler(async (req: Request, res: Response) => {
  const cls = await ownClass(req, res)
  if (!cls) return
  const body = req.body as { studentIds: string[]; days: number; sections: ReportSection[]; note?: string }
  const note = body.note ?? ''
  const issue = reportRequestProblem({ sections: body.sections, note, studentIds: body.studentIds })
  if (issue) { badRequest(res, issue); return }
  const inClass = new Set(cls.studentIds.map(String))
  const outside = body.studentIds.filter((s) => !inClass.has(s))
  if (outside.length) { badRequest(res, 'Có em không còn trong lớp — tải lại trang rồi chọn lại.'); return }
  const fulls = await buildFullReports(cls, body.studentIds, body.days)
  const now = Date.now()
  const docs = await ProgressReport.insertMany(body.studentIds.filter((s) => fulls.has(s)).map((s) => ({
    classId: cls._id, studentId: s, createdBy: (req as AuthRequest).user!.id,
    token: randomBytes(18).toString('base64url'),
    sections: body.sections, periodDays: body.days, data: pickSections(fulls.get(s)!, body.sections, note),
    expiresAt: new Date(now + REPORT_LIMITS.linkDays * DAY),
  })))
  const names = new Map((await User.find({ _id: { $in: body.studentIds } }, 'name').lean()).map((u) => [String(u._id), u.name]))
  // One line per child: which parts went to the parents, and the note (the token never).
  for (const d of docs) {
    await logActivity({
      classId: cls._id, actorId: (req as AuthRequest).user!.id, actorRole: 'teacher', studentId: d.studentId, action: 'report.create',
      details: { reportId: String(d._id), sections: body.sections, periodDays: body.days, note, expiresAt: d.expiresAt },
    })
  }
  created(res, docs.map((d) => reportView(d.toObject(), names)))
})

/** GET /api/classes/:id/progress-reports — links made for this class (newest first; old records go by themselves). */
export const listReports = asyncHandler(async (req: Request, res: Response) => {
  const cls = await ownClass(req, res)
  if (!cls) return
  const list = await ProgressReport.find({ classId: cls._id }, '-data').sort({ createdAt: -1 }).limit(300).lean()
  const names = new Map((await User.find({ _id: { $in: list.map((r) => r.studentId) } }, 'name').lean()).map((u) => [String(u._id), u.name]))
  ok(res, list.map((r) => reportView(r, names)))
})

/** DELETE /api/progress-reports/:id — the teacher takes a link back: it stops working at once. */
export const revokeReport = asyncHandler(async (req: Request, res: Response) => {
  const r = await ProgressReport.findById(req.params.id, 'classId studentId revokedAt').lean()
  if (!r) { notFound(res, 'Không tìm thấy phiếu này.'); return }
  const cls = await ClassModel.findById(r.classId, 'teacherId').lean()
  if (!cls || String(cls.teacherId) !== (req as AuthRequest).user!.id) { forbidden(res, 'Đây không phải lớp của bạn.'); return }
  const done = await ProgressReport.updateOne({ _id: r._id, revokedAt: null }, { $set: { revokedAt: new Date() } })
  if (done.modifiedCount) {
    await logActivity({ classId: r.classId, actorId: (req as AuthRequest).user!.id, actorRole: 'teacher', studentId: r.studentId, action: 'report.revoke', details: { reportId: String(r._id) } })
  }
  ok(res, { id: String(r._id) })
})

/**
 * GET /api/shared-reports/:token — what the parent opens. No account: the link itself is
 * the key. Never cached, never indexed.
 */
export const sharedReport = asyncHandler(async (req: Request, res: Response) => {
  res.set('Cache-Control', 'no-store')
  res.set('X-Robots-Tag', 'noindex, nofollow')
  const r = await ProgressReport.findOne({ token: req.params.token }, 'data sections periodDays createdAt expiresAt revokedAt').lean()
  if (!r) { notFound(res, 'Không tìm thấy phiếu này — kiểm tra lại đường link cô gửi.'); return }
  const state = linkState(r, Date.now())
  if (state !== 'active') {
    gone(res, state === 'revoked' ? 'Cô đã thu hồi phiếu này. Nhờ cô gửi phiếu mới nhé.' : 'Phiếu đã hết hạn xem. Nhờ cô gửi phiếu mới nhé.', state.toUpperCase())
    return
  }
  await ProgressReport.updateOne({ _id: r._id }, { $inc: { views: 1 }, $set: { lastViewedAt: new Date() } })
  ok(res, { data: r.data, sections: r.sections, createdAt: r.createdAt, expiresAt: r.expiresAt })
})
