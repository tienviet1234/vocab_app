import { Schema, model, type Document, type Types } from 'mongoose'

export interface IClass extends Document {
  name: string
  teacherId: Types.ObjectId
  /** Students type this to join — see utils/accountRules.ts. Unique among all classes. */
  joinCode: string
  studentIds: Types.ObjectId[]
  /** Archived classes keep their data but nobody can join. */
  archived: boolean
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
  },
  { timestamps: true },
)

export const ClassModel = model<IClass>('Class', ClassSchema)
