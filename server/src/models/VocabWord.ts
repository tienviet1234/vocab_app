import { Schema, model, type Document, type Types } from 'mongoose'
import { VOCAB_KINDS, VOCAB_LIMITS, type VocabKind, type VocabScope } from '../utils/vocabRules.js'

/** One word of one class on one lesson day — see utils/vocabRules.ts. */
export interface IVocabWord extends Document {
  classId: Types.ObjectId
  /** Lesson day, YYYY-MM-DD in local time. */
  date: string
  scope: VocabScope
  /** Notebook owner; absent for class words. */
  studentId?: Types.ObjectId
  kind: VocabKind
  word: string
  meaning: string
  example: string
  createdBy: Types.ObjectId
  createdAt: Date
  updatedAt: Date
}

const VocabWordSchema = new Schema<IVocabWord>(
  {
    classId: { type: Schema.Types.ObjectId, ref: 'Class', required: true },
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    scope: { type: String, enum: ['class', 'student'], required: true },
    studentId: { type: Schema.Types.ObjectId, ref: 'User' },
    kind: { type: String, enum: VOCAB_KINDS, required: true },
    word: { type: String, required: true, trim: true, maxlength: VOCAB_LIMITS.word },
    meaning: { type: String, default: '', trim: true, maxlength: VOCAB_LIMITS.meaning },
    example: { type: String, default: '', trim: true, maxlength: VOCAB_LIMITS.example },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
)

VocabWordSchema.index({ classId: 1, date: -1 })
VocabWordSchema.index({ classId: 1, studentId: 1, date: -1 })

export const VocabWord = model<IVocabWord>('VocabWord', VocabWordSchema)
