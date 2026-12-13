import { Schema, model, type Document, type Types } from 'mongoose'

/** Spaced-repetition state of one word for one student — see utils/srsRules.ts. */
export interface IWordProgress extends Document {
  studentId: Types.ObjectId
  wordId: Types.ObjectId
  classId: Types.ObjectId
  box: number
  dueDate: string
  reviews: number
  correct: number
  wrong: number
  lastReviewDate: string
  updatedAt: Date
}

const WordProgressSchema = new Schema<IWordProgress>(
  {
    studentId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    wordId: { type: Schema.Types.ObjectId, ref: 'VocabWord', required: true },
    classId: { type: Schema.Types.ObjectId, ref: 'Class', required: true },
    box: { type: Number, required: true, min: 0, max: 5 },
    dueDate: { type: String, required: true },
    reviews: { type: Number, default: 0 },
    correct: { type: Number, default: 0 },
    wrong: { type: Number, default: 0 },
    lastReviewDate: { type: String, default: '' },
  },
  { timestamps: true },
)
WordProgressSchema.index({ studentId: 1, wordId: 1 }, { unique: true })
WordProgressSchema.index({ classId: 1, studentId: 1 })

export const WordProgress = model<IWordProgress>('WordProgress', WordProgressSchema)

export const REVIEW_MODES = ['flashcard', 'meaningToWord', 'wordToMeaning', 'typing', 'selfGrade', 'listenChoose', 'listenType', 'pictureChoose'] as const
export type ReviewMode = (typeof REVIEW_MODES)[number]

/** Every answer, kept for the teacher's monitoring screen (accuracy, time spent, last studied). */
export interface IReviewLog extends Document {
  /** Client-generated id of the answer: a retried request is recognised, not counted twice. */
  answerId: string
  studentId: Types.ObjectId
  classId: Types.ObjectId
  wordId: Types.ObjectId
  /** Lesson day of the word. */
  lessonDate: string
  /** Day the answer was given (center time zone). */
  day: string
  mode: ReviewMode
  correct: boolean
  msSpent: number
  boxAfter: number
  /** The word + meaning AS ANSWERED (13/12): the evidence stays readable if the word is edited or deleted. */
  word?: string
  meaning?: string
  /** What the student typed / picked ('' = "Em không nhớ", self-grade, or sent before 13/12). */
  given?: string
  /** When the student answered (device clock, checked — evidenceRules.clientAnsweredAt); null = createdAt. */
  answeredAt?: Date | null
  createdAt: Date
}

const ReviewLogSchema = new Schema<IReviewLog>(
  {
    answerId: { type: String, required: true },
    studentId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    classId: { type: Schema.Types.ObjectId, ref: 'Class', required: true },
    wordId: { type: Schema.Types.ObjectId, ref: 'VocabWord', required: true },
    lessonDate: { type: String, required: true },
    day: { type: String, required: true },
    mode: { type: String, enum: REVIEW_MODES, required: true },
    correct: { type: Boolean, required: true },
    msSpent: { type: Number, default: 0, min: 0 },
    boxAfter: { type: Number, required: true },
    word: { type: String, default: '' },
    meaning: { type: String, default: '' },
    given: { type: String, default: '' },
    answeredAt: { type: Date, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
)
ReviewLogSchema.index({ studentId: 1, answerId: 1 }, { unique: true })
ReviewLogSchema.index({ classId: 1, day: -1 })
ReviewLogSchema.index({ studentId: 1, day: -1 })
ReviewLogSchema.index({ classId: 1, studentId: 1, createdAt: -1 })

export const ReviewLog = model<IReviewLog>('ReviewLog', ReviewLogSchema)
