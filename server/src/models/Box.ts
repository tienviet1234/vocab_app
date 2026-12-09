import { Schema, model, type Document, type Types } from 'mongoose'

/** A blind box a student EARNED by learning — see utils/rewardRules.ts. Never sold. */
export interface IBox extends Document {
  studentId: Types.ObjectId
  /** Class of the finished lesson day; absent for streak boxes (streaks count all classes). */
  classId?: Types.ObjectId
  /** One box per achievement: "day:<class>:<date>", "streak:<day>", "hw:<class>:<date>", "hwstreak:<class>:<date>". */
  key: string
  /** homework = every assignment of a lesson day done on time; homeworkStreak = 3 such days in a row. */
  reason: 'dayComplete' | 'streak' | 'homework' | 'homeworkStreak'
  tier: 'common' | 'rare'
  lessonDate?: string
  streakDays?: number
  earnedAt: Date
  openedAt?: Date
  mascotId?: string
  /** First time this student got this mascot. */
  wasNew?: boolean
}

const BoxSchema = new Schema<IBox>({
  studentId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  classId: { type: Schema.Types.ObjectId, ref: 'Class' },
  key: { type: String, required: true },
  reason: { type: String, enum: ['dayComplete', 'streak', 'homework', 'homeworkStreak'], required: true },
  tier: { type: String, enum: ['common', 'rare'], required: true },
  lessonDate: { type: String },
  streakDays: { type: Number },
  earnedAt: { type: Date, required: true },
  openedAt: { type: Date },
  mascotId: { type: String },
  wasNew: { type: Boolean },
})
BoxSchema.index({ studentId: 1, key: 1 }, { unique: true })
BoxSchema.index({ studentId: 1, openedAt: 1 })

export const Box = model<IBox>('Box', BoxSchema)
