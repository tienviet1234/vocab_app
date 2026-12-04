/**
 * Production: browser → Vercel rewrite → Cloudflare → Render balancer → app. The server
 * must see each HONEST user's own address — otherwise the "too many failed logins" limit
 * counts the whole school as one user.
 *
 * Chains below are the X-Forwarded-For values measured on the live deploy 04/12/2026
 * (/api/health?headers=1; the client address replaced by 203.0.113.7):
 * - via Vercel: "<client>,<Vercel egress>, <Cloudflare>, <Render internal>" → 4 hops.
 * - Render called directly: "<client>, <Cloudflare>, <Render internal>" → 4 hops falls back
 *   to the left-most entry = the client.
 * - A caller who sends their own X-Forwarded-For: about half of Vercel's nodes pass it
 *   through instead of the real address, so NO hop count can stop IP faking here. Password
 *   guessing is stopped per ACCOUNT instead (loginLimit.int.test.ts).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import request from 'supertest'
import { startTestApp } from './testing/testApp.js'

let stop: () => Promise<void>
beforeAll(async () => { ({ stop } = await startTestApp()) }, 120_000)
afterAll(async () => { await stop() })

const VIA_VERCEL = '203.0.113.7,18.167.134.37, 172.71.218.45, 10.28.62.74'
const DIRECT = '203.0.113.7, 172.71.218.44, 10.24.225.13'

async function seenIp(hops: number, chain: string): Promise<string> {
  const { createApp } = await import('./app.js')
  const res = await request(createApp('http://localhost:5174', hops)).get('/api/health').set('X-Forwarded-For', chain)
  return res.body.data.ip
}

describe('/api/health and trust proxy', () => {
  it('4 hops (production): honest users are seen with their own address on both paths', async () => {
    expect(await seenIp(4, VIA_VERCEL)).toBe('203.0.113.7')
    expect(await seenIp(4, DIRECT)).toBe('203.0.113.7')
  })

  it('fewer hops gives a proxy address to everyone (one shared login limit)', async () => {
    expect(await seenIp(3, VIA_VERCEL)).toBe('18.167.134.37')
    expect(await seenIp(2, VIA_VERCEL)).toBe('172.71.218.45')
  })

  it('?headers=1 echoes only the forwarding headers of the request itself', async () => {
    const { createApp } = await import('./app.js')
    const res = await request(createApp('http://localhost:5174', 4)).get('/api/health?headers=1')
      .set('X-Forwarded-For', '203.0.113.7').set('Cookie', 'vocab_rt=secret').set('Authorization', 'Bearer secret')
    expect(res.body.data.headers['x-forwarded-for']).toBe('203.0.113.7')
    expect(res.body.data.hops).toBe(4)
    expect(JSON.stringify(res.body)).not.toContain('secret')
  })

  it('1 hop (local dev default) keeps working', async () => {
    expect(await seenIp(1, '203.0.113.7')).toBe('203.0.113.7')
  })
})
