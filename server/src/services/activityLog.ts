import { Types } from 'mongoose'
import { ActivityLog } from '../models/ActivityLog.js'
import type { ActivityAction } from '../utils/evidenceRules.js'

export interface ActivityEntry {
  classId: unknown
  actorId: string
  actorRole: 'teacher' | 'student'
  studentId?: unknown
  action: ActivityAction
  details?: Record<string, unknown>
}

const oid = (v: unknown) => (v instanceof Types.ObjectId ? v : new Types.ObjectId(String(v)))

/**
 * Record one action. Awaited by the caller: a deletion is logged BEFORE it happens (what was
 * deleted is never lost without a trace), every other action right after it succeeded.
 */
export async function logActivity(e: ActivityEntry): Promise<void> {
  await ActivityLog.create({
    classId: oid(e.classId), actorId: oid(e.actorId), actorRole: e.actorRole,
    studentId: e.studentId ? oid(e.studentId) : null, action: e.action, details: e.details ?? {},
  })
}
