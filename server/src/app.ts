import cookieParser from 'cookie-parser'
import cors from 'cors'
import express from 'express'
import helmet from 'helmet'
import { apiRouter } from './routes/index.js'
import { errorHandler } from './middleware/errorHandler.js'
import { notFound } from './utils/response.js'

export function createApp(clientOrigin: string) {
  const app = express()
  app.set('trust proxy', 1)
  app.use(helmet())
  const allowed = clientOrigin.split(',').map((o) => o.trim())
  app.use(cors({
    origin: (origin, cb) => cb(null, !origin || allowed.includes(origin)),
    credentials: true,
  }))
  app.use(express.json({ limit: '1mb' }))
  app.use(cookieParser())

  app.get('/api/health', (_req, res) => { res.json({ success: true, data: { status: 'ok' } }) })
  app.use('/api', apiRouter)
  app.use((_req, res) => { notFound(res, 'Route not found.') })
  app.use(errorHandler)
  return app
}
