import { Schema, model, type Document, type Types } from 'mongoose'
import { HOMEWORK_LIMITS } from '../utils/homeworkRules.js'
import { GOAL_KINDS, SELF_WORK_LIMITS, type GoalKind } from '../utils/promiseRules.js'

/**
 * A goal the student set ("lời hứa"). Never edited or deleted: stopping it only writes
 * `stoppedOn`. Whether a day was kept is worked out from the answers (promiseRules.ts).
 */
export interface IStudentGoal extends Document {
  /** Made on the device: the same tap sent twice is one goal. */
  clientId: string
  classId: Types.ObjectId
  studentId: Types.ObjectId
  kind: GoalKind
  /** First / last day (center time zone, YYYY-MM-DD). */
  from: string
  to: string
  perDay?: number | null
  lessonDate?: string | null
  /** listenDay: the day's words when the goal was made. */
  wordIds: Types.ObjectId[]
  createdOn: string
  stoppedOn?: string | null
  createdAt: Date
}

const StudentGoalSchema = new Schema<IStudentGoal>(
  {
    clientId: { type: String, required: true },
    classId: { type: Schema.Types.ObjectId, ref: 'Class', required: true },
    studentId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    kind: { type: String, enum: GOAL_KINDS, required: true },
    from: { type: String, required: true },
    to: { type: String, required: true },
    perDay: { type: Number, default: null },
    lessonDate: { type: String, default: null },
    wordIds: { type: [Schema.Types.ObjectId], default: [] },
    createdOn: { type: String, required: true },
    stoppedOn: { type: String, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
)
StudentGoalSchema.index({ studentId: 1, clientId: 1 }, { unique: true })
StudentGoalSchema.index({ classId: 1, to: -1 })

export const StudentGoal = model<IStudentGoal>('StudentGoal', StudentGoalSchema)

/**
 * A hand-in the teacher did not ask for. Sent once, then never changed by the student. Apart from
 * `Submission` on purpose: it must not touch homework counts, ⭐, boxes, reminders or follow-ups.
 */
export interface ISelfWork extends Document {
  clientId: string
  classId: Types.ObjectId
  studentId: Types.ObjectId
  title: string
  text: string
  /** SubmissionPhoto with owner 'self'. */
  photoIds: Types.ObjectId[]
  /** Kept when the photos themselves are gone. */
  photoCount: number
  submittedAt: Date
  /** Center day it was handed in (the per-day limit). */
  day: string
  score?: number | null
  comment: string
  /** The teacher looked at it (with or without a score). */
  reviewedAt?: Date | null
  reviewedBy?: Types.ObjectId | null
  reviewHistory: { score: number | null; comment: string; reviewedAt: Date; reviewedBy: Types.ObjectId | null }[]
  photosDeletedAt?: Date | null
}

const SelfWorkSchema = new Schema<ISelfWork>({
  clientId: { type: String, required: true },
  classId: { type: Schema.Types.ObjectId, ref: 'Class', required: true },
  studentId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  title: { type: String, required: true, maxlength: SELF_WORK_LIMITS.title },
  text: { type: String, default: '', maxlength: HOMEWORK_LIMITS.text },
  photoIds: { type: [{ type: Schema.Types.ObjectId, ref: 'SubmissionPhoto' }], default: [] },
  photoCount: { type: Number, default: 0 },
  submittedAt: { type: Date, required: true },
  day: { type: String, required: true },
  score: { type: Number, default: null, min: 0, max: HOMEWORK_LIMITS.scoreMax },
  comment: { type: String, default: '', maxlength: HOMEWORK_LIMITS.comment },
  reviewedAt: { type: Date, default: null },
  reviewedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  reviewHistory: {
    type: [{ _id: false, score: { type: Number, default: null }, comment: { type: String, default: '' }, reviewedAt: Date, reviewedBy: { type: Schema.Types.ObjectId, default: null } }],
    default: [],
  },
  photosDeletedAt: { type: Date, default: null },
})
SelfWorkSchema.index({ studentId: 1, clientId: 1 }, { unique: true })
SelfWorkSchema.index({ classId: 1, submittedAt: -1 })
SelfWorkSchema.index({ classId: 1, studentId: 1, submittedAt: -1 })

export const SelfWork = model<ISelfWork>('SelfWork', SelfWorkSchema)
