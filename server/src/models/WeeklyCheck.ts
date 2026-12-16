import { Schema, model, type Document, type Types } from 'mongoose'
import type { SlipReason, WeekStats } from '../utils/weeklyRules.js'

/**
 * The weekly check of one student in one class (utils/weeklyRules.ts): the numbers of the week
 * that ended, the week before, and why the student is "đang tụt" (empty = fine). Taken once per
 * week (unique class + student + week) and never edited or deleted: it is evidence of what the
 * teacher was told, and it is small (~300 bytes).
 */
export interface IWeeklyCheck extends Document {
  classId: Types.ObjectId
  studentId: Types.ObjectId
  /** The student's name when the check was taken (a student who later leaves stays readable). */
  name: string
  /** Monday of the week checked. */
  week: string
  stats: WeekStats
  /** The week before (null = the student was not there yet). */
  prev: WeekStats | null
  reasons: SlipReason[]
  createdAt: Date
}

const WeeklyCheckSchema = new Schema<IWeeklyCheck>(
  {
    classId: { type: Schema.Types.ObjectId, ref: 'Class', required: true },
    studentId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    name: { type: String, default: '' },
    week: { type: String, required: true },
    stats: { type: Schema.Types.Mixed, required: true },
    prev: { type: Schema.Types.Mixed, default: null },
    reasons: { type: [{ _id: false, code: String, text: String }], default: [] },
  },
  { timestamps: { createdAt: true, updatedAt: false }, minimize: false },
)
WeeklyCheckSchema.index({ classId: 1, week: -1, studentId: 1 }, { unique: true })
WeeklyCheckSchema.index({ classId: 1, studentId: 1, week: -1 })

export const WeeklyCheck = model<IWeeklyCheck>('WeeklyCheck', WeeklyCheckSchema)
