import { Schema, model, type Document, type Types } from 'mongoose'

/**
 * One "⚡ Ôn nhanh 60 giây" round, graded by the server (utils/speedRules.ts).
 * Does not change any word's Leitner box.
 */
export interface ISpeedRound extends Document {
  /** Client-generated id of the round: a resent round is recognised, not counted twice. */
  roundId: string
  studentId: Types.ObjectId
  classId: Types.ObjectId
  /** Day played (center time zone). */
  day: string
  answered: number
  correct: number
  msPlayed: number
  /** Beat the student's previous best in this class when it was saved. */
  newBest: boolean
  /** Every answer of the round as graded by the server (13/12) — the word as it was then. */
  items?: { word: string; meaning: string; kind: string; picked: string; correct: boolean }[]
  /** When the round was played (device clock, checked); null = createdAt. */
  playedAt?: Date | null
  createdAt: Date
}

const SpeedRoundSchema = new Schema<ISpeedRound>(
  {
    roundId: { type: String, required: true },
    studentId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    classId: { type: Schema.Types.ObjectId, ref: 'Class', required: true },
    day: { type: String, required: true },
    answered: { type: Number, required: true, min: 0 },
    correct: { type: Number, required: true, min: 0 },
    msPlayed: { type: Number, default: 0, min: 0 },
    newBest: { type: Boolean, default: false },
    items: {
      type: [{ _id: false, word: String, meaning: String, kind: String, picked: String, correct: Boolean }],
      default: [],
    },
    playedAt: { type: Date, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
)
SpeedRoundSchema.index({ studentId: 1, roundId: 1 }, { unique: true })
SpeedRoundSchema.index({ classId: 1, studentId: 1, correct: -1 })

export const SpeedRound = model<ISpeedRound>('SpeedRound', SpeedRoundSchema)
