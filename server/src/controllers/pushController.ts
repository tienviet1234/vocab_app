import type { Request, Response } from 'express'
import { PushSubscriptionModel } from '../models/Homework.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { created, ok } from '../utils/response.js'
import { pushPublicKey } from '../services/push.js'
import type { AuthRequest } from '../middleware/auth.js'

/** GET /api/push-key — the server's public key, or null when reminders on the phone are not set up. */
export const pushKey = asyncHandler(async (_req: Request, res: Response) => {
  ok(res, { publicKey: pushPublicKey() })
})

/** POST /api/push-subscriptions { endpoint, keys } — this device wants reminders (re-sent = refreshed). */
export const subscribe = asyncHandler(async (req: Request, res: Response) => {
  const { endpoint, keys } = req.body as { endpoint: string; keys: { p256dh: string; auth: string } }
  // One device = one owner: signing in as someone else on it moves its reminders to them.
  await PushSubscriptionModel.findOneAndUpdate(
    { endpoint },
    { $set: { userId: (req as AuthRequest).user!.id, p256dh: keys.p256dh, auth: keys.auth } },
    { upsert: true },
  )
  created(res, { on: true })
})

/** DELETE /api/push-subscriptions?endpoint= — stop reminders on this device (only the caller's own). */
export const unsubscribe = asyncHandler(async (req: Request, res: Response) => {
  await PushSubscriptionModel.deleteOne({ endpoint: (req.query as { endpoint: string }).endpoint, userId: (req as AuthRequest).user!.id })
  ok(res, { on: false })
})
