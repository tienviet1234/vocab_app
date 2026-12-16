import 'dotenv/config'
import { authRateLimit } from '../utils/limitRules.js'

function required(key: string): string {
  const v = process.env[key]
  if (!v) throw new Error(`Missing required env var: ${key}`)
  return v
}

const isProd = (process.env.NODE_ENV ?? 'development') === 'production'

export const env = {
  NODE_ENV: process.env.NODE_ENV ?? 'development',
  isProd,
  PORT: Number(process.env.PORT ?? 4100),
  MONGO_URI: required('MONGO_URI'),
  JWT_ACCESS_SECRET: required('JWT_ACCESS_SECRET'),
  JWT_REFRESH_SECRET: required('JWT_REFRESH_SECRET'),
  JWT_ACCESS_EXPIRES_IN: process.env.JWT_ACCESS_EXPIRES_IN ?? '15m',
  REFRESH_DAYS: Number(process.env.REFRESH_DAYS ?? 30),
  /** Required to register a TEACHER account — stops strangers creating teacher accounts. */
  TEACHER_INVITE_CODE: required('TEACHER_INVITE_CODE'),
  CLIENT_ORIGIN: process.env.CLIENT_ORIGIN ?? 'http://localhost:5174',
  /** Proxies in front of the app (production: Vercel + Render = 2). See createApp. */
  TRUST_PROXY_HOPS: Number(process.env.TRUST_PROXY_HOPS ?? 1),
  /** /api/auth requests per IP and 15 min — 300 in production, ALWAYS (utils/limitRules.ts). */
  AUTH_RATE_LIMIT: authRateLimit(process.env.AUTH_RATE_LIMIT, isProd),
  /**
   * Homework reminders on phones (Web Push). Optional: without these the app works, just
   * without "🔔 Bật nhắc". Make a pair with `npx web-push generate-vapid-keys` (docs/NHAC-BAI-TAP.md).
   */
  VAPID_PUBLIC_KEY: process.env.VAPID_PUBLIC_KEY ?? '',
  VAPID_PRIVATE_KEY: process.env.VAPID_PRIVATE_KEY ?? '',
  /** Contact the push services may use: the app's address (no personal email needed). */
  VAPID_SUBJECT: process.env.VAPID_SUBJECT ?? 'https://so-tu-six.vercel.app',
}
