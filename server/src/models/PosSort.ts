import { Schema, model, type Document, type Types } from 'mongoose'
import { POS_CODES, type PosCode } from '../utils/dictionaryRules.js'

/** One answer of the "Xếp loại từ" exercise — graded by the server (utils/posSortRules.ts). */
export interface IPosSortLog extends Document {
  /** Client-generated id: a resent answer is recognised, not counted twice. */
  answerId: string
  studentId: Types.ObjectId
  classId: Types.ObjectId
  wordId: Types.ObjectId
  /** The word as it was when answered — the teacher can still read it if the word is deleted. */
  word: string
  lessonDate: string
  /** Day answered (center time zone). */
  day: string
  chosen: PosCode
  /** Right boxes at the time (word's parts of speech that were class boxes). */
  expected: PosCode[]
  correct: boolean
  msSpent: number
  /** When the student answered (device clock, checked); null = createdAt. */
  answeredAt?: Date | null
  createdAt: Date
}

const PosSortLogSchema = new Schema<IPosSortLog>(
  {
    answerId: { type: String, required: true },
    studentId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    classId: { type: Schema.Types.ObjectId, ref: 'Class', required: true },
    wordId: { type: Schema.Types.ObjectId, ref: 'VocabWord', required: true },
    word: { type: String, required: true },
    lessonDate: { type: String, required: true },
    day: { type: String, required: true },
    chosen: { type: String, enum: POS_CODES, required: true },
    expected: [{ type: String, enum: POS_CODES }],
    correct: { type: Boolean, required: true },
    msSpent: { type: Number, default: 0, min: 0 },
    answeredAt: { type: Date, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
)
PosSortLogSchema.index({ studentId: 1, answerId: 1 }, { unique: true })
PosSortLogSchema.index({ classId: 1, day: -1 })
PosSortLogSchema.index({ classId: 1, studentId: 1, createdAt: 1 })

export const PosSortLog = model<IPosSortLog>('PosSortLog', PosSortLogSchema)
