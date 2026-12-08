import { Schema, model, type Document, type Types } from 'mongoose'
import { POS_CODES, type PosCode } from '../utils/dictionaryRules.js'
import { POS_BOXES_LIMITS } from '../utils/posSortRules.js'

export interface IClass extends Document {
  name: string
  teacherId: Types.ObjectId
  /** Students type this to join — see utils/accountRules.ts. Unique among all classes. */
  joinCode: string
  studentIds: Types.ObjectId[]
  /** Archived classes keep their data but nobody can join. */
  archived: boolean
  /** Boxes of the "Xếp loại từ" exercise (utils/posSortRules.ts); absent = the default 3. */
  posBoxes?: PosCode[]
  /** Class leaderboard shown to students (on unless the teacher turns it off). */
  leaderboardOn: boolean
  createdAt: Date
  updatedAt: Date
}

const ClassSchema = new Schema<IClass>(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    teacherId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    joinCode: { type: String, required: true, unique: true },
    studentIds: [{ type: Schema.Types.ObjectId, ref: 'User', index: true }],
    archived: { type: Boolean, default: false },
    leaderboardOn: { type: Boolean, default: true },
    posBoxes: {
      type: [{ type: String, enum: POS_CODES }],
      default: undefined,
      validate: (v?: string[]) => !v || (v.length >= POS_BOXES_LIMITS.min && v.length <= POS_BOXES_LIMITS.max && new Set(v).size === v.length),
    },
  },
  { timestamps: true },
)

export const ClassModel = model<IClass>('Class', ClassSchema)
