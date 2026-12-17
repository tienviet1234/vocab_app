import { Schema, model, type Document, type Types } from 'mongoose'

/** Refresh tokens are stored HASHED (sha256) and single-use: each refresh rotates it. */
export interface IRefreshToken extends Document {
  userId: Types.ObjectId
  tokenHash: string
  expiresAt: Date
  revokedAt?: Date
  /** Set when rotated: the token may be used again until then (its reply may have been lost). */
  graceUntil?: Date
  /** A login that must end (from the board's code, no card): renewing it never goes past this. */
  endsAt?: Date
}

const RefreshTokenSchema = new Schema<IRefreshToken>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    tokenHash: { type: String, required: true, unique: true },
    expiresAt: { type: Date, required: true },
    revokedAt: { type: Date },
    graceUntil: { type: Date },
    endsAt: { type: Date },
  },
  { timestamps: true },
)

// Mongo removes expired tokens by itself.
RefreshTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 })

export const RefreshToken = model<IRefreshToken>('RefreshToken', RefreshTokenSchema)
