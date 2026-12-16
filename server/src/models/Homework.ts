import { Schema, model, type Document, type Types } from 'mongoose'
import { HOMEWORK_KINDS, HOMEWORK_LIMITS, type HomeworkKind } from '../utils/homeworkRules.js'
import { EVIDENCE_KEEP_DAYS, EVIDENCE_PHOTO_MAX_BYTES } from '../utils/evidenceRules.js'

/** One piece of homework of one class + lesson day (utils/homeworkRules.ts). */
export interface IAssignment extends Document {
  classId: Types.ObjectId
  /** Lesson day it belongs to (YYYY-MM-DD) — the results board is per lesson day. */
  date: string
  kind: HomeworkKind
  /** sortDay: % of words; speed: right answers. Absent = the kind's default. */
  goal?: number
  /** Short name ("Bài 3 tr.12"); '' = the kind's label. */
  title: string
  instructions: string
  /**
   * Part of a "bài nhiều phần": every part has the same `setId` (made when given), name, day
   * and due time; the student sees them as one assignment (homeworkRules.ts unitStatus).
   * null = a lone piece (every assignment given before 12/12).
   */
  setId?: Types.ObjectId | null
  setTitle?: string
  dueAt: Date
  createdBy: Types.ObjectId
  createdAt: Date
  updatedAt: Date
}

const AssignmentSchema = new Schema<IAssignment>(
  {
    classId: { type: Schema.Types.ObjectId, ref: 'Class', required: true },
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    kind: { type: String, enum: HOMEWORK_KINDS, required: true },
    goal: { type: Number },
    title: { type: String, default: '', trim: true, maxlength: HOMEWORK_LIMITS.title },
    instructions: { type: String, default: '', trim: true, maxlength: HOMEWORK_LIMITS.instructions },
    setId: { type: Schema.Types.ObjectId, default: null },
    setTitle: { type: String, default: '', trim: true, maxlength: HOMEWORK_LIMITS.title },
    dueAt: { type: Date, required: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
)
AssignmentSchema.index({ classId: 1, date: -1 })
AssignmentSchema.index({ dueAt: 1 })
AssignmentSchema.index({ setId: 1 }, { sparse: true })

export const Assignment = model<IAssignment>('Assignment', AssignmentSchema)

/**
 * A student's hand-in for a `photo` / `sentences` assignment. Photos are added one by one
 * while it is a draft (no `submittedAt`); "Nộp bài" sets `submittedAt` (the FIRST time —
 * lateness is judged on it). It can still be changed until the teacher grades it.
 */
export interface ISubmission extends Document {
  assignmentId: Types.ObjectId
  classId: Types.ObjectId
  studentId: Types.ObjectId
  text: string
  photoIds: Types.ObjectId[]
  submittedAt?: Date | null
  score?: number | null
  comment: string
  gradedAt?: Date | null
  gradedBy?: Types.ObjectId | null
  /** Photos were deleted (utils/evidenceRules.ts photoStage); score + comment stay. */
  photosDeletedAt?: Date | null
  /** Earlier grades, oldest first (a changed grade keeps the one it replaced). */
  gradeHistory?: { score: number | null; comment: string; gradedAt: Date; gradedBy: Types.ObjectId | null }[]
  /** Every press of "Nộp bài", oldest first (13/12): what was handed in and when. */
  handIns?: { text: string; photoCount: number; at: Date }[]
  createdAt: Date
  updatedAt: Date
}

const SubmissionSchema = new Schema<ISubmission>(
  {
    assignmentId: { type: Schema.Types.ObjectId, ref: 'Assignment', required: true },
    classId: { type: Schema.Types.ObjectId, ref: 'Class', required: true },
    studentId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    text: { type: String, default: '', maxlength: HOMEWORK_LIMITS.text },
    photoIds: { type: [{ type: Schema.Types.ObjectId, ref: 'SubmissionPhoto' }], default: [] },
    submittedAt: { type: Date, default: null },
    score: { type: Number, default: null, min: 0, max: HOMEWORK_LIMITS.scoreMax },
    comment: { type: String, default: '', maxlength: HOMEWORK_LIMITS.comment },
    gradedAt: { type: Date, default: null },
    gradedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    photosDeletedAt: { type: Date, default: null },
    gradeHistory: {
      type: [{ _id: false, score: { type: Number, default: null }, comment: { type: String, default: '' }, gradedAt: Date, gradedBy: { type: Schema.Types.ObjectId, default: null } }],
      default: [],
    },
    handIns: { type: [{ _id: false, text: String, photoCount: Number, at: Date }], default: [] },
  },
  { timestamps: true },
)
SubmissionSchema.index({ assignmentId: 1, studentId: 1 }, { unique: true })
SubmissionSchema.index({ gradedAt: 1, photosDeletedAt: 1 })

export const Submission = model<ISubmission>('Submission', SubmissionSchema)

/** One photo of a hand-in, kept in the app's own database (no outside service). */
export interface ISubmissionPhoto extends Document {
  /** The Submission, or the SelfWork (models/SelfStudy.ts) when `owner` is 'self'. */
  submissionId: Types.ObjectId
  /** 'self' = handed in without being asked; empty = homework. */
  owner?: 'self' | null
  classId: Types.ObjectId
  studentId: Types.ObjectId
  mime: 'image/webp' | 'image/jpeg' | 'image/png'
  data: Buffer
  size: number
  /** Small copy made on the device (evidenceRules.ts) — replaces `data` 60 days after grading. */
  evidence?: { mime: string; data: Buffer; size: number } | null
  /** When `data` was replaced by the evidence copy. */
  shrunkAt?: Date | null
  createdAt: Date
}

const SubmissionPhotoSchema = new Schema<ISubmissionPhoto>(
  {
    submissionId: { type: Schema.Types.ObjectId, required: true },
    owner: { type: String, enum: ['self', null], default: null },
    classId: { type: Schema.Types.ObjectId, ref: 'Class', required: true },
    studentId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    mime: { type: String, enum: ['image/webp', 'image/jpeg', 'image/png'], required: true },
    data: { type: Buffer, required: true },
    size: { type: Number, required: true, min: 1, max: HOMEWORK_LIMITS.photoMaxBytes },
    evidence: {
      type: new Schema({ mime: { type: String, enum: ['image/webp', 'image/jpeg', 'image/png'] }, data: Buffer, size: { type: Number, max: EVIDENCE_PHOTO_MAX_BYTES } }, { _id: false }),
      default: null,
    },
    shrunkAt: { type: Date, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
)
SubmissionPhotoSchema.index({ classId: 1, shrunkAt: 1 })
SubmissionPhotoSchema.index({ submissionId: 1 })

export const SubmissionPhoto = model<ISubmissionPhoto>('SubmissionPhoto', SubmissionPhotoSchema)

/** A device that agreed to receive reminders (Web Push). */
export interface IPushSubscription extends Document {
  userId: Types.ObjectId
  endpoint: string
  p256dh: string
  auth: string
  createdAt: Date
  updatedAt: Date
}

const PushSubscriptionSchema = new Schema<IPushSubscription>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    endpoint: { type: String, required: true, maxlength: 1000 },
    p256dh: { type: String, required: true, maxlength: 200 },
    auth: { type: String, required: true, maxlength: 100 },
  },
  { timestamps: true },
)
PushSubscriptionSchema.index({ endpoint: 1 }, { unique: true })
PushSubscriptionSchema.index({ userId: 1 })

export const PushSubscriptionModel = model<IPushSubscription>('PushSubscription', PushSubscriptionSchema)

/** A reminder already handled (sent or skipped) — one per assignment, student and reminder. */
export interface IReminderLog extends Document {
  assignmentId: Types.ObjectId
  studentId: Types.ObjectId
  key: string
  createdAt: Date
}

const ReminderLogSchema = new Schema<IReminderLog>(
  {
    assignmentId: { type: Schema.Types.ObjectId, ref: 'Assignment', required: true },
    studentId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    key: { type: String, required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
)
ReminderLogSchema.index({ assignmentId: 1, studentId: 1, key: 1 }, { unique: true })
// Kept as evidence ("the app reminded her on ...") as long as everything else (evidenceRules.ts).
// Databases made before 13/12 have this index at 60 days: config/db.ts syncs it (collMod).
export const REMINDER_LOG_TTL_SECONDS = EVIDENCE_KEEP_DAYS * 24 * 60 * 60
ReminderLogSchema.index({ createdAt: 1 }, { expireAfterSeconds: REMINDER_LOG_TTL_SECONDS })

export const ReminderLog = model<IReminderLog>('ReminderLog', ReminderLogSchema)

/**
 * The moment a student first did an app-detected assignment (learnDay / listenDay / sortDay /
 * speed), kept once seen: later edits (a word added, a part of speech changed, the class's
 * sorting boxes changed) can never undo it — ⭐ and blind boxes are computed from it. Only
 * the moment is kept; on time / late is judged against the CURRENT due time.
 */
export interface IHomeworkCompletion extends Document {
  assignmentId: Types.ObjectId
  studentId: Types.ObjectId
  at: Date
}
const HomeworkCompletionSchema = new Schema<IHomeworkCompletion>(
  {
    assignmentId: { type: Schema.Types.ObjectId, ref: 'Assignment', required: true },
    studentId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    at: { type: Date, required: true },
  },
  { timestamps: true },
)
HomeworkCompletionSchema.index({ assignmentId: 1, studentId: 1 }, { unique: true })

export const HomeworkCompletion = model<IHomeworkCompletion>('HomeworkCompletion', HomeworkCompletionSchema)
