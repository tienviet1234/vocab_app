import { Schema, model, type Document, type Types } from 'mongoose'
import { VOCAB_KINDS, VOCAB_LIMITS, type VocabKind, type VocabScope } from '../utils/vocabRules.js'
import { IPA_MAX, POS_CODES, POS_MAX, type PosCode } from '../utils/dictionaryRules.js'
import { EMOJI_MAX_LENGTH } from '../utils/imageRules.js'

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
  /** Pronunciation without slashes (utils/dictionaryRules.ts); '' = none. Old words may lack it. */
  ipaUS?: string
  ipaUK?: string
  /** Parts of speech, main one first. */
  pos?: PosCode[]
  /** Picture of the word (utils/imageRules.ts), set by the class's teacher only. '' = none. */
  emoji?: string
  /** Uploaded picture (WordImage); absent = none. */
  imageId?: Types.ObjectId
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
    ipaUS: { type: String, default: '', maxlength: IPA_MAX },
    ipaUK: { type: String, default: '', maxlength: IPA_MAX },
    pos: { type: [{ type: String, enum: POS_CODES }], default: [], validate: (v: string[]) => v.length <= POS_MAX },
    emoji: { type: String, default: '', maxlength: EMOJI_MAX_LENGTH },
    imageId: { type: Schema.Types.ObjectId, ref: 'WordImage' },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
)

VocabWordSchema.index({ classId: 1, date: -1 })
VocabWordSchema.index({ classId: 1, studentId: 1, date: -1 })

export const VocabWord = model<IVocabWord>('VocabWord', VocabWordSchema)
