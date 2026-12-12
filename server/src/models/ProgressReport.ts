import { Schema, model, type Document, type Types } from 'mongoose'
import { REPORT_LIMITS, REPORT_SECTIONS, type ReportData, type ReportSection } from '../utils/reportRules.js'

/**
 * A "Phiếu tiến độ" the teacher made for one child (utils/reportRules.ts): a snapshot of
 * exactly the parts she chose, behind a private view-only link. Deleted by MongoDB
 * REPORT_LIMITS.keepDays days after the link stopped working.
 */
export interface IProgressReport extends Document {
  classId: Types.ObjectId
  studentId: Types.ObjectId
  createdBy: Types.ObjectId
  token: string
  sections: ReportSection[]
  periodDays: number
  data: ReportData
  expiresAt: Date
  revokedAt?: Date | null
  views: number
  lastViewedAt?: Date | null
  createdAt: Date
  updatedAt: Date
}

const ProgressReportSchema = new Schema<IProgressReport>(
  {
    classId: { type: Schema.Types.ObjectId, ref: 'Class', required: true },
    studentId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    token: { type: String, required: true },
    sections: { type: [{ type: String, enum: REPORT_SECTIONS }], default: [] },
    periodDays: { type: Number, required: true },
    data: { type: Schema.Types.Mixed, required: true },
    expiresAt: { type: Date, required: true },
    revokedAt: { type: Date, default: null },
    views: { type: Number, default: 0 },
    lastViewedAt: { type: Date, default: null },
  },
  { timestamps: true, minimize: false },
)
ProgressReportSchema.index({ token: 1 }, { unique: true })
ProgressReportSchema.index({ classId: 1, createdAt: -1 })
ProgressReportSchema.index({ expiresAt: 1 }, { expireAfterSeconds: REPORT_LIMITS.keepDays * 24 * 60 * 60 })

export const ProgressReport = model<IProgressReport>('ProgressReport', ProgressReportSchema)
