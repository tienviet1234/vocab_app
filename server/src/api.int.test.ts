/**
 * API integration tests against a real (in-memory) MongoDB — accounts, classes,
 * join codes and permissions, end to end through HTTP.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import mongoose from 'mongoose'
import request from 'supertest'
import { MongoMemoryServer } from 'mongodb-memory-server'
import type { Express } from 'express'

let mongo: MongoMemoryServer
let app: Express

beforeAll(async () => {
  mongo = await MongoMemoryServer.create()
  Object.assign(process.env, {
    MONGO_URI: mongo.getUri('vocab-test'),
    JWT_ACCESS_SECRET: 'test-access',
    JWT_REFRESH_SECRET: 'test-refresh',
    TEACHER_INVITE_CODE: 'INVITE-OK',
  })
  await mongoose.connect(mongo.getUri('vocab-test'))
  const { createApp } = await import('./app.js')
  app = createApp('http://localhost:5174')
  const { User } = await import('./models/User.js')
  const { ClassModel } = await import('./models/Class.js')
  await User.init()
  await ClassModel.init()
}, 120_000)

afterAll(async () => {
  await mongoose.disconnect()
  await mongo?.stop()
})

const bearer = (token: string) => ({ Authorization: `Bearer ${token}` })

async function teacher(email: string) {
  const res = await request(app).post('/api/auth/teachers')
    .send({ name: 'Cô Lan', email, password: 'matkhau123', inviteCode: 'INVITE-OK' })
  expect(res.status).toBe(201)
  return res.body.data as { accessToken: string; user: { id: string } }
}

describe('accounts and classes', () => {
  let t1: { accessToken: string; user: { id: string } }
  let classId = ''
  let joinCode = ''

  it('rejects a teacher sign-up without the invite code', async () => {
    const res = await request(app).post('/api/auth/teachers')
      .send({ name: 'X', email: 'x@a.vn', password: 'matkhau123', inviteCode: 'wrong' })
    expect(res.status).toBe(403)
  })

  it('teacher registers, creates a class and gets a join code', async () => {
    t1 = await teacher('lan@a.vn')
    const res = await request(app).post('/api/classes').set(bearer(t1.accessToken)).send({ name: 'Lớp 3A' })
    expect(res.status).toBe(201)
    classId = res.body.data.id
    joinCode = res.body.data.joinCode
    expect(joinCode).toMatch(/^[A-Z2-9]{6}$/)
  })

  it('duplicate teacher email is refused', async () => {
    const res = await request(app).post('/api/auth/teachers')
      .send({ name: 'Cô Lan 2', email: 'LAN@a.vn', password: 'matkhau123', inviteCode: 'INVITE-OK' })
    expect(res.status).toBe(409)
  })

  it('previews the class from the code, tolerant of spaces/case', async () => {
    const messy = `${joinCode.slice(0, 3).toLowerCase()} ${joinCode.slice(3)}`
    const res = await request(app).get(`/api/join-codes/${encodeURIComponent(messy)}`)
    expect(res.status).toBe(200)
    expect(res.body.data).toEqual({ className: 'Lớp 3A', teacherName: 'Cô Lan' })
  })

  // A parent opens the child's account (class QR) — see family.int.test.ts for the full flow.
  const family = (over: Record<string, unknown>) => ({
    childName: 'Bảo Anh', picture: 'meo-muop', ...over,
  })

  it('wrong code does not create an orphan student account', async () => {
    const res = await request(app).post('/api/auth/family-signups')
      .send(family({ username: 'baoanh', password: '123456', joinCode: 'ZZZZZZ' }))
    expect(res.status).toBe(404)
    const login = await request(app).post('/api/auth/sessions').send({ identifier: 'baoanh', password: '123456' })
    expect(login.status).toBe(401)
  })

  let studentToken = ''
  let studentId = ''
  it('a parent signs the child up with the code; the child lands in the class', async () => {
    const res = await request(app).post('/api/auth/family-signups')
      .send(family({ username: 'BaoAnh', password: '123456', joinCode }))
    expect(res.status).toBe(201)
    expect(res.body.data.joinedClass.name).toBe('Lớp 3A')
    const login = await request(app).post('/api/auth/sessions').send({ identifier: 'baoanh', password: '123456' })
    studentToken = login.body.data.accessToken
    studentId = login.body.data.user.id
    expect(studentId).toBe(res.body.data.child.id)
    const list = await request(app).get('/api/classes').set(bearer(studentToken))
    expect(list.body.data).toEqual([{ id: classId, name: 'Lớp 3A', teacherName: 'Cô Lan', archived: false }])
  })

  it('username is unique case-insensitively', async () => {
    const res = await request(app).post('/api/auth/family-signups')
      .send(family({ childName: 'Khác', username: 'baoanh', password: '123456', joinCode }))
    expect(res.status).toBe(409)
  })

  it('student cannot create classes or see the student list', async () => {
    expect((await request(app).post('/api/classes').set(bearer(studentToken)).send({ name: 'X' })).status).toBe(403)
    const detail = await request(app).get(`/api/classes/${classId}`).set(bearer(studentToken))
    expect(detail.status).toBe(200)
    expect(detail.body.data.students).toBeUndefined()
    expect(detail.body.data.joinCode).toBeUndefined()
  })

  it('another teacher cannot touch this class', async () => {
    const t2 = await teacher('hoa@a.vn')
    expect((await request(app).get(`/api/classes/${classId}`).set(bearer(t2.accessToken))).status).toBe(403)
    expect((await request(app).put(`/api/classes/${classId}/students/${studentId}/password`)
      .set(bearer(t2.accessToken)).send({ password: 'abcdef' })).status).toBe(403)
  })

  it('teacher resets a forgotten password; old password stops working', async () => {
    // The child is signed in on a device and has just renewed (old token in its grace minute).
    const device = request.agent(app)
    const signIn = await device.post('/api/auth/sessions').send({ identifier: 'baoanh', password: '123456' })
    const rotated = signIn.headers['set-cookie']
    expect((await device.post('/api/auth/refresh')).status).toBe(200)
    const res = await request(app).put(`/api/classes/${classId}/students/${studentId}/password`)
      .set(bearer(t1.accessToken)).send({ password: 'moi123' })
    expect(res.status).toBe(200)
    expect((await request(app).post('/api/auth/sessions').send({ identifier: 'baoanh', password: '123456' })).status).toBe(401)
    expect((await request(app).post('/api/auth/sessions').send({ identifier: 'BAOANH', password: 'moi123' })).status).toBe(200)
    // Signed out on every device at once — the grace of the just-rotated token included.
    expect((await device.post('/api/auth/refresh')).status).toBe(401)
    expect((await request(app).post('/api/auth/refresh').set('Cookie', rotated)).status).toBe(401)
  })

  it('regenerating the code kills the old one', async () => {
    const res = await request(app).post(`/api/classes/${classId}/join-code`).set(bearer(t1.accessToken))
    expect(res.body.data.joinCode).not.toBe(joinCode)
    expect((await request(app).get(`/api/join-codes/${joinCode}`)).status).toBe(404)
    joinCode = res.body.data.joinCode
  })

  it('archived class cannot be joined', async () => {
    await request(app).put(`/api/classes/${classId}`).set(bearer(t1.accessToken)).send({ archived: true })
    expect((await request(app).get(`/api/join-codes/${joinCode}`)).status).toBe(404)
    await request(app).put(`/api/classes/${classId}`).set(bearer(t1.accessToken)).send({ archived: false })
  })

  it('refresh token is single-use and rotates', async () => {
    const agent = request.agent(app)
    const login = await agent.post('/api/auth/sessions').send({ identifier: 'lan@a.vn', password: 'matkhau123' })
    const oldCookie = login.headers['set-cookie']
    const r1 = await agent.post('/api/auth/refresh')
    expect(r1.status).toBe(200)
    // The reply of r1 may never have reached the device: the old token still works for a minute…
    const lostReply = await request(app).post('/api/auth/refresh').set('Cookie', oldCookie)
    expect(lostReply.status).toBe(200)
    // …but not after the grace (moved into the past here instead of waiting a minute).
    const { RefreshToken } = await import('./models/RefreshToken.js')
    await RefreshToken.updateMany({ graceUntil: { $exists: true } }, { $set: { graceUntil: new Date(Date.now() - 1000) } })
    const replay = await request(app).post('/api/auth/refresh').set('Cookie', oldCookie)
    expect(replay.status).toBe(401)
    expect((await agent.post('/api/auth/refresh')).status).toBe(200)
  })

  it('signing out ends the grace at once: the just-rotated token is refused too', async () => {
    const agent = request.agent(app)
    const login = await agent.post('/api/auth/sessions').send({ identifier: 'lan@a.vn', password: 'matkhau123' })
    const oldCookie = login.headers['set-cookie']
    expect((await agent.post('/api/auth/refresh')).status).toBe(200)
    expect((await agent.delete('/api/auth/sessions')).status).toBe(200)
    expect((await request(app).post('/api/auth/refresh').set('Cookie', oldCookie)).status).toBe(401)
    expect((await agent.post('/api/auth/refresh')).status).toBe(401)
  })

  it('removing a student keeps the account but hides the class', async () => {
    await request(app).delete(`/api/classes/${classId}/students/${studentId}`).set(bearer(t1.accessToken))
    const login = await request(app).post('/api/auth/sessions').send({ identifier: 'baoanh', password: 'moi123' })
    const list = await request(app).get('/api/classes').set(bearer(login.body.data.accessToken))
    expect(list.body.data).toEqual([])
    const rejoin = await request(app).post('/api/class-memberships').set(bearer(login.body.data.accessToken)).send({ joinCode })
    expect(rejoin.status).toBe(201)
    expect(rejoin.body.data.alreadyMember).toBe(false)
  })

  it('never leaks password hashes', async () => {
    const res = await request(app).get('/api/auth/me').set(bearer(t1.accessToken))
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|\$2[aby]\$/)
  })
})
