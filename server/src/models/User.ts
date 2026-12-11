import { Schema, model, type Document } from 'mongoose'

export type UserRole = 'teacher' | 'student'

export interface IUser extends Document {
  name: string
  role: UserRole
  /** Teachers log in with email. */
  email?: string
  /** Students log in with a username (children often have no email). */
  username?: string
  passwordHash: string
  isActive: boolean
  dailyGoal?: number
  /** Avatar frame the student chose (a complete mascot set, utils/collectionRules.ts). */
  avatarFrame?: string
  createdAt: Date
  updatedAt: Date
}

const UserSchema = new Schema<IUser>(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    role: { type: String, enum: ['teacher', 'student'], required: true },
    email: { type: String, trim: true, lowercase: true, maxlength: 200 },
    username: { type: String, trim: true, lowercase: true, maxlength: 30 },
    // One-way bcrypt hash. Never returned by default; nobody can read a password back.
    passwordHash: { type: String, required: true, select: false },
    isActive: { type: Boolean, default: true },
    /** Student's daily ⭐ goal (utils/pointsRules.ts DAILY_GOALS); absent = the default. */
    dailyGoal: { type: Number },
    avatarFrame: { type: String, maxlength: 40 },
  },
  { timestamps: true },
)

UserSchema.index({ email: 1 }, { unique: true, partialFilterExpression: { email: { $type: 'string' } } })
UserSchema.index({ username: 1 }, { unique: true, partialFilterExpression: { username: { $type: 'string' } } })

export const User = model<IUser>('User', UserSchema)

export function publicUser(u: Pick<IUser, 'name' | 'role' | 'email' | 'username'> & { _id: unknown }) {
  return { id: String(u._id), name: u.name, role: u.role, email: u.email, username: u.username }
}
