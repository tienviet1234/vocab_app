import cookieParser from 'cookie-parser'
import cors from 'cors'
import express from 'express'
import helmet from 'helmet'
import { apiRouter } from './routes/index.js'
import { errorHandler } from './middleware/errorHandler.js'
import { notFound } from './utils/response.js'

/**
 * `trustProxyHops` = how many proxies stand in front of the app. Production:
 * browser → Vercel (rewrites /api to Render) → Render's load balancer → app = 2.
 * Wrong value = wrong req.ip = the login rate limit counts EVERY user as one
 * address (too low) or trusts a spoofed header (too high). /api/health shows the
 * address the server sees, to check after deploying.
 */
export function createApp(clientOrigin: string, trustProxyHops = 1) {
  const app = express()
  app.set('trust proxy', trustProxyHops)
  app.use(helmet())
  const allowed = clientOrigin.split(',').map((o) => o.trim())
  app.use(cors({
    origin: (origin, cb) => cb(null, !origin || allowed.includes(origin)),
    credentials: true,
  }))
  app.use(express.json({ limit: '1mb' }))
  app.use(cookieParser())

  // `ip` = the caller's own address as the server sees it (deploy check for trust proxy).
  app.get('/api/health', (req, res) => { res.json({ success: true, data: { status: 'ok', ip: req.ip } }) })
  app.use('/api', apiRouter)
  app.use((_req, res) => { notFound(res, 'Route not found.') })
  app.use(errorHandler)
  return app
}
