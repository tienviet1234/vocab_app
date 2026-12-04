/**
 * Password guessing must stop per ACCOUNT even when every attempt arrives with a
 * different IP (on the live hosting chain a caller can pick the IP the server sees).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import request from 'supertest'
import type { Express } from 'express'
import { createClass, signUpStudent, signUpTeacher, startTestApp } from './testing/testApp.js'

let app: Express
let stop: () => Promise<void>
beforeAll(async () => {
  ({ app, stop } = await startTestApp())
  const t = await signUpTeacher(app, 'lan@a.vn')
  const cls = await createClass(app, t.accessToken, 'Lớp 3A')
  await signUpStudent(app, cls.joinCode, 'baoanh')
  await signUpStudent(app, cls.joinCode, 'minhkhoi')
}, 120_000)
afterAll(async () => { await stop() })

let n = 0
// Default test app trusts 1 proxy → the last X-Forwarded-For entry is "the IP": a new one each time.
const login = (identifier: string, password: string) =>
  request(app).post('/api/auth/sessions').set('X-Forwarded-For', `198.51.100.${++n}`).send({ identifier, password })

describe('failed logins per account', () => {
  it('10 wrong passwords from 10 different IPs lock that account for 15 minutes', async () => {
    for (let i = 0; i < 10; i++) expect((await login(i % 2 ? 'BaoAnh' : ' baoanh', 'sai-' + i)).status).toBe(401)
    const blocked = await login('baoanh', 'sai-cuoi')
    expect(blocked.status).toBe(429)
    expect(blocked.body.message).toContain('Tài khoản này')
    // Even the right password waits: guessing must not be able to "test" the answer.
    expect((await login('baoanh', '123456')).status).toBe(429)
  })

  it('another account is not affected', async () => {
    expect((await login('minhkhoi', '123456')).status).toBe(200)
  })

  it('successful logins do not count', async () => {
    for (let i = 0; i < 12; i++) expect((await login('minhkhoi', '123456')).status).toBe(200)
  })
})
