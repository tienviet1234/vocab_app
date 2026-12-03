/**
 * Production runs behind TWO proxies (Vercel rewrite → Render). The server must see
 * each user's own address — otherwise the "too many failed logins" limit counts the
 * whole school as one user — and must not trust addresses a user adds themselves.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import request from 'supertest'
import { startTestApp } from './testing/testApp.js'

let stop: () => Promise<void>
beforeAll(async () => { ({ stop } = await startTestApp()) }, 120_000)
afterAll(async () => { await stop() })

describe('/api/health and trust proxy', () => {
  it('2 hops: the client address is the one Vercel put first; an extra spoofed entry is ignored', async () => {
    const { createApp } = await import('./app.js')
    const app = createApp('http://localhost:5174', 2)
    // What Render receives: "<client>, <Vercel egress>"; the socket itself is Render's balancer.
    const real = await request(app).get('/api/health').set('X-Forwarded-For', '203.0.113.7, 198.51.100.9')
    expect(real.body.data).toEqual({ status: 'ok', ip: '203.0.113.7' })
    // A user sends their own fake header: Vercel appends, the fake one stays further left → not used.
    const spoofed = await request(app).get('/api/health').set('X-Forwarded-For', '6.6.6.6, 203.0.113.7, 198.51.100.9')
    expect(spoofed.body.data.ip).toBe('203.0.113.7')
  })

  it('1 hop (local dev default) keeps working', async () => {
    const { createApp } = await import('./app.js')
    const res = await request(createApp('http://localhost:5174')).get('/api/health').set('X-Forwarded-For', '203.0.113.7')
    expect(res.body.data).toEqual({ status: 'ok', ip: '203.0.113.7' })
  })
})
