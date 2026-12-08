import { Schema, model, type Document, type Types } from 'mongoose'
import { IMAGE_MAX_BYTES } from '../utils/imageRules.js'

/**
 * One small picture for one word (utils/imageRules.ts), kept in the app's own database
 * — no outside image service (children's data). Never changed: a new picture is a new
 * document, so its address can be cached for good. Included in backups like any collection.
 */
export interface IWordImage extends Document {
  classId: Types.ObjectId
  wordId: Types.ObjectId
  mime: 'image/webp' | 'image/jpeg' | 'image/png'
  data: Buffer
  size: number
  createdBy: Types.ObjectId
  createdAt: Date
}

const WordImageSchema = new Schema<IWordImage>(
  {
    classId: { type: Schema.Types.ObjectId, ref: 'Class', required: true },
    wordId: { type: Schema.Types.ObjectId, ref: 'VocabWord', required: true },
    mime: { type: String, enum: ['image/webp', 'image/jpeg', 'image/png'], required: true },
    data: { type: Buffer, required: true },
    size: { type: Number, required: true, min: 1, max: IMAGE_MAX_BYTES },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
)
WordImageSchema.index({ classId: 1 })
WordImageSchema.index({ wordId: 1 })

export const WordImage = model<IWordImage>('WordImage', WordImageSchema)
