import cookieParser from 'cookie-parser'
import cors from 'cors'
import express from 'express'
import helmet from 'helmet'
import { apiRouter } from './routes/index.js'
import { errorHandler } from './middleware/errorHandler.js'
import { notFound } from './utils/response.js'

/**
 * `trustProxyHops` = how many proxies stand in front of the app. Production (measured
 * 04/12/2026): browser → Vercel → Cloudflare → Render's balancer → app = 4 (render.yaml).
 * Too low = every user gets a proxy address = the login limit counts the whole school as
 * one user. A caller can still fake their address on this chain, so per-IP limits are
 * only for fairness; the per-account failed-login limit is the real guard.
 * /api/health shows the address the server sees, `?headers=1` the whole chain.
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
  // A self-made hand-in comes in one request: up to 3 photos with their evidence copies (~1.5 MB).
  app.use(/^\/api\/classes\/[a-f\d]{24}\/self-works$/i, express.json({ limit: '2mb' }))
  app.use(express.json({ limit: '1mb' }))
  app.use(cookieParser())

  // `ip` = the caller's own address as the server sees it (deploy check for trust proxy).
  // `?headers=1` also echoes the forwarding headers of THIS request (only the caller's own
  // addresses + proxy addresses) to see how the hosting chain behaves.
  app.get('/api/health', (req, res) => {
    const data: Record<string, unknown> = { status: 'ok', ip: req.ip }
    if (req.query.headers === '1') {
      const names = ['x-forwarded-for', 'cf-connecting-ip', 'true-client-ip', 'x-real-ip', 'x-vercel-forwarded-for', 'x-vercel-id', 'cf-ray']
      data.headers = Object.fromEntries(names.map((n) => [n, req.headers[n] ?? null]))
      data.socket = req.socket.remoteAddress ?? null
      data.hops = app.get('trust proxy')
    }
    res.json({ success: true, data })
  })
  app.use('/api', apiRouter)
  app.use((_req, res) => { notFound(res, 'Route not found.') })
  app.use(errorHandler)
  return app
}
