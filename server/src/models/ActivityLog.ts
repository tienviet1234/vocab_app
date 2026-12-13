import { Schema, model, type Document, type Types } from 'mongoose'
import { ACTIVITY_ACTIONS, EVIDENCE_KEEP_DAYS, type ActivityAction } from '../utils/evidenceRules.js'

/**
 * Who did what, when (utils/evidenceRules.ts): every teacher action that changes a class, its
 * words, homework or a grade, and every hand-in. Append-only — no route edits or deletes it;
 * kept EVIDENCE_KEEP_DAYS days. `details` keeps the before/after values, so a changed grade
 * or a deleted word can still be read.
 */
export interface IActivityLog extends Document {
  classId: Types.ObjectId
  actorId: Types.ObjectId
  actorRole: 'teacher' | 'student'
  /** The student it is about, if any (hand-in, grade, password reset, removed...). */
  studentId?: Types.ObjectId | null
  action: ActivityAction
  details: Record<string, unknown>
  createdAt: Date
}

const ActivityLogSchema = new Schema<IActivityLog>(
  {
    classId: { type: Schema.Types.ObjectId, ref: 'Class', required: true },
    actorId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    actorRole: { type: String, enum: ['teacher', 'student'], required: true },
    studentId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    action: { type: String, enum: ACTIVITY_ACTIONS, required: true },
    details: { type: Schema.Types.Mixed, default: {} },
  },
  { timestamps: { createdAt: true, updatedAt: false }, minimize: false },
)
ActivityLogSchema.index({ classId: 1, createdAt: -1 })
ActivityLogSchema.index({ classId: 1, studentId: 1, createdAt: -1 })
ActivityLogSchema.index({ createdAt: 1 }, { expireAfterSeconds: EVIDENCE_KEEP_DAYS * 24 * 60 * 60 })

export const ActivityLog = model<IActivityLog>('ActivityLog', ActivityLogSchema)
