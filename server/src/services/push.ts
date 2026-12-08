/**
 * Web Push (homework reminders on the phone). Only a short text goes out — no names, no
 * homework content (utils/homeworkRules.ts reminderText). Without VAPID keys in the
 * environment push is simply off.
 */
import webpush from 'web-push'
import { env } from '../config/env.js'

export interface PushTarget { endpoint: string; p256dh: string; auth: string }
/** 'gone' = the device unsubscribed / was reset: forget it. */
export type PushResult = 'ok' | 'gone' | 'error'
export type PushSender = (target: PushTarget, payload: string) => Promise<PushResult>

export const pushPublicKey = () => (env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY ? env.VAPID_PUBLIC_KEY : null)

/** The real sender, or null when push is not set up. */
export function webPushSender(): PushSender | null {
  if (!pushPublicKey()) return null
  return async (target, payload) => {
    try {
      await webpush.sendNotification({ endpoint: target.endpoint, keys: { p256dh: target.p256dh, auth: target.auth } }, payload, {
        TTL: 6 * 60 * 60,
        vapidDetails: { subject: env.VAPID_SUBJECT, publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY },
      })
      return 'ok'
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode
      if (status === 404 || status === 410) return 'gone'
      console.error('[push] failed', status ?? String(err).slice(0, 200))
      return 'error'
    }
  }
}
