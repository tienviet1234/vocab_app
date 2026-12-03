import 'dotenv/config'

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
}
