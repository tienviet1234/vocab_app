/**
 * Production runs behind several proxies (browser → Vercel rewrite → Cloudflare → Render's
 * balancer → app). The server must see each user's own address — otherwise the "too many
 * failed logins" limit counts the whole school as one user — and must not trust addresses
 * a user adds themselves.
 *
 * Measured on the live deploy 04/12/2026 (render.yaml TRUST_PROXY_HOPS=3): the app receives
 * "<anything the user sent>, <client>, <proxy>, <proxy>" both via Vercel and when Render is
 * called directly. 2 hops gave a Cloudflare address for everyone; 4 hops let a user pick
 * their own address by sending one fake entry.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import request from 'supertest'
import { startTestApp } from './testing/testApp.js'

let stop: () => Promise<void>
beforeAll(async () => { ({ stop } = await startTestApp()) }, 120_000)
afterAll(async () => { await stop() })

describe('/api/health and trust proxy', () => {
  it('3 hops (production): the client address is used; fake entries a user adds are ignored', async () => {
    const { createApp } = await import('./app.js')
    const app = createApp('http://localhost:5174', 3)
    const real = await request(app).get('/api/health').set('X-Forwarded-For', '203.0.113.7, 172.71.218.45, 10.0.0.2')
    expect(real.body.data).toEqual({ status: 'ok', ip: '203.0.113.7' })
    for (const fake of ['6.6.6.6', '1.1.1.1, 2.2.2.2']) {
      const spoofed = await request(app).get('/api/health').set('X-Forwarded-For', `${fake}, 203.0.113.7, 172.71.218.45, 10.0.0.2`)
      expect(spoofed.body.data.ip).toBe('203.0.113.7')
    }
  })

  it('too few hops gives a proxy address, too many lets a fake entry through (why 3 exactly)', async () => {
    const { createApp } = await import('./app.js')
    const chain = '6.6.6.6, 203.0.113.7, 172.71.218.45, 10.0.0.2'
    const two = await request(createApp('http://localhost:5174', 2)).get('/api/health').set('X-Forwarded-For', chain)
    expect(two.body.data.ip).toBe('172.71.218.45')
    const four = await request(createApp('http://localhost:5174', 4)).get('/api/health').set('X-Forwarded-For', chain)
    expect(four.body.data.ip).toBe('6.6.6.6')
  })

  it('?headers=1 echoes only the forwarding headers of the request itself', async () => {
    const { createApp } = await import('./app.js')
    const res = await request(createApp('http://localhost:5174', 3)).get('/api/health?headers=1')
      .set('X-Forwarded-For', '203.0.113.7').set('Cookie', 'vocab_rt=secret').set('Authorization', 'Bearer secret')
    expect(res.body.data.headers['x-forwarded-for']).toBe('203.0.113.7')
    expect(res.body.data.hops).toBe(3)
    expect(JSON.stringify(res.body)).not.toContain('secret')
  })

  it('1 hop (local dev default) keeps working', async () => {
    const { createApp } = await import('./app.js')
    const res = await request(createApp('http://localhost:5174')).get('/api/health').set('X-Forwarded-For', '203.0.113.7')
    expect(res.body.data).toEqual({ status: 'ok', ip: '203.0.113.7' })
  })
})
