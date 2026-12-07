import { Schema, model, type Document, type Types } from 'mongoose'
import { GROUP_EMOJIS, GROUP_LIMITS } from '../utils/groupRules.js'

/** A student's own group of words in one class (utils/groupRules.ts). Not graded. */
export interface IWordGroup extends Document {
  classId: Types.ObjectId
  studentId: Types.ObjectId
  name: string
  /** groupNameKey(name) — one name per student per class. */
  nameKey: string
  emoji: string
  /** Words of any lesson day the student can see in the class (class words + own notebook). */
  wordIds: Types.ObjectId[]
  createdAt: Date
  updatedAt: Date
}

const WordGroupSchema = new Schema<IWordGroup>(
  {
    classId: { type: Schema.Types.ObjectId, ref: 'Class', required: true },
    studentId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    name: { type: String, required: true, maxlength: GROUP_LIMITS.name },
    nameKey: { type: String, required: true },
    emoji: { type: String, enum: GROUP_EMOJIS, default: '📂' },
    wordIds: { type: [{ type: Schema.Types.ObjectId, ref: 'VocabWord' }], default: [] },
  },
  { timestamps: true },
)
WordGroupSchema.index({ classId: 1, studentId: 1, nameKey: 1 }, { unique: true })
WordGroupSchema.index({ wordIds: 1 })

export const WordGroup = model<IWordGroup>('WordGroup', WordGroupSchema)
