// Family sign-up + login cards (15/12): a parent opens the child's account (no consent step);
// the child logs in with the card + secret animal; the teacher reissues cards / animals.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import request from 'supertest'
import type { Express } from 'express'
import { bearer, createClass, signUpTeacher, startTestApp } from './testing/testApp.js'

let app: Express
let stop: () => Promise<void>
let teacher = ''
let other = ''
let classId = ''
let joinCode = ''

const form = (over: Record<string, unknown> = {}) => ({
  joinCode, childName: 'Nguyễn Bảo Anh', picture: 'meo-muop', ...over,
})

beforeAll(async () => {
  ;({ app, stop } = await startTestApp())
  teacher = (await signUpTeacher(app, 'lan@a.vn')).accessToken
  other = (await signUpTeacher(app, 'hoa@a.vn', 'Cô Hoa')).accessToken
  ;({ id: classId, joinCode } = await createClass(app, teacher, 'Lớp 1A'))
}, 60_000)
afterAll(async () => { await stop() })

let token = ''
let childId = ''

describe('a parent opens the account', () => {
  it('the old child self sign-up is gone', async () => {
    const res = await request(app).post('/api/auth/students').send({ name: 'Em', username: 'em.tu', password: '123456', joinCode })
    expect(res.status).toBe(404)
  })

  it('nothing without the child\'s name and an animal; nothing left behind', async () => {
    expect((await request(app).post('/api/auth/family-signups').send(form({ childName: ' ' }))).status).toBe(400)
    expect((await request(app).post('/api/auth/family-signups').send(form({ picture: 'vua-tu-vung' }))).status).toBe(400)
    expect((await request(app).post('/api/auth/family-signups').send(form({ joinCode: 'ZZZZZZ' }))).status).toBe(404)
    const cls = await request(app).get(`/api/classes/${classId}`).set(bearer(teacher))
    expect(cls.body.data.students).toEqual([])
  })

  it('creates the child + first card, joins the class, does NOT log the parent phone in', async () => {
    const res = await request(app).post('/api/auth/family-signups').send(form())
    expect(res.status).toBe(201)
    expect(res.headers['set-cookie']).toBeUndefined()
    expect(res.body.data.accessToken).toBeUndefined()
    expect(res.body.data.cardToken).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(res.body.data.child).toMatchObject({ name: 'Nguyễn Bảo Anh', shortName: 'Bảo Anh' })
    expect(res.body.data.child.username).toMatch(/^baoanh\d{4}$/)
    expect(res.body.data.joinedClass).toEqual({ id: classId, name: 'Lớp 1A' })
    token = res.body.data.cardToken
    childId = res.body.data.child.id

    const { User } = await import('./models/User.js')
    const user = await User.findById(childId).select('+cardHash +picture').lean()
    expect(user!.cardHash).toBeTruthy()
    expect(user!.cardHash).not.toBe(token)
    expect(user!.picture).toBe('meo-muop')
  })

  it('the teacher sees the card status, never the animal or the card hash', async () => {
    const res = await request(app).get(`/api/classes/${classId}`).set(bearer(teacher))
    const s = res.body.data.students[0]
    expect(s).toMatchObject({ id: childId, hasPicture: true })
    expect(s.cardIssuedAt).toBeTruthy()
    expect(JSON.stringify(res.body)).not.toMatch(/meo-muop|cardHash/)
  })

  it('the same name again in the class: asked first, allowed when the parent says it is another child', async () => {
    const twice = await request(app).post('/api/auth/family-signups').send(form({ childName: ' nguyễn  bảo anh ' }))
    expect(twice.status).toBe(409)
    expect(twice.body.code).toBe('SAME_NAME')
    const twin = await request(app).post('/api/auth/family-signups').send(form({ sameNameOk: true, picture: 'cu-chu' }))
    expect(twin.status).toBe(201)
    expect(twin.body.data.child.username).not.toBe('')
  })

  it('an older child can also get a username + password; a taken username leaves no account', async () => {
    const res = await request(app).post('/api/auth/family-signups').send(form({ childName: 'Lê Minh Khang', username: 'Khang.Le', password: '123456' }))
    expect(res.status).toBe(201)
    expect(res.body.data.child.username).toBe('khang.le')
    expect((await request(app).post('/api/auth/sessions').send({ identifier: 'khang.le', password: '123456' })).status).toBe(200)
    const taken = await request(app).post('/api/auth/family-signups').send(form({ childName: 'Phạm Chi', username: 'khang.le', password: '654321' }))
    expect(taken.status).toBe(409)
    const cls = await request(app).get(`/api/classes/${classId}`).set(bearer(teacher))
    expect(cls.body.data.students.some((s: { name: string }) => s.name === 'Phạm Chi')).toBe(false)
  })
})

describe('the child logs in with the card', () => {
  it('a scan shows whose card it is', async () => {
    const res = await request(app).post('/api/auth/card-lookups').send({ token })
    expect(res.status).toBe(200)
    expect(res.body.data).toEqual({ id: childId, name: 'Bảo Anh', lockMinutes: 0, hasPicture: true })
    expect((await request(app).post('/api/auth/card-lookups').send({ token: 'b'.repeat(43) })).status).toBe(404)
    expect((await request(app).post('/api/auth/card-lookups').send({ token: 'short' })).status).toBe(400)
  })

  it('the right animal logs in', async () => {
    const res = await request(app).post('/api/auth/card-sessions').send({ token, picture: 'meo-muop' })
    expect(res.status).toBe(200)
    expect(res.body.data.user).toMatchObject({ id: childId, role: 'student' })
    expect(res.headers['set-cookie']?.[0]).toMatch(/vocab_rt=/)
  })

  it('5 wrong animals rest the card 15 minutes — even the right one is refused meanwhile', async () => {
    for (let left = 4; left >= 1; left--) {
      const res = await request(app).post('/api/auth/card-sessions').send({ token, picture: 'cu-chu' })
      expect(res.status).toBe(401)
      expect(res.body).toMatchObject({ code: 'WRONG_PICTURE', left })
    }
    const fifth = await request(app).post('/api/auth/card-sessions').send({ token, picture: 'cu-chu' })
    expect(fifth.status).toBe(401)
    expect(fifth.body.left).toBe(0)
    const right = await request(app).post('/api/auth/card-sessions').send({ token, picture: 'meo-muop' })
    expect(right.status).toBe(429)
    expect(right.body).toMatchObject({ code: 'CARD_RESTING', lockMinutes: 15 })
    expect((await request(app).post('/api/auth/card-lookups').send({ token })).body.data.lockMinutes).toBe(15)

    // 15 minutes later
    const { User } = await import('./models/User.js')
    await User.updateOne({ _id: childId }, { $set: { pictureLockedUntil: new Date(Date.now() - 1000) } })
    expect((await request(app).post('/api/auth/card-sessions').send({ token, picture: 'meo-muop' })).status).toBe(200)
    const after = await User.findById(childId).lean()
    expect(after!.pictureFails).toBeUndefined()
    expect(after!.pictureLockedUntil).toBeUndefined()
  })
})

describe('the teacher manages cards and animals', () => {
  it('only the class teacher, only children of the class', async () => {
    expect((await request(app).post(`/api/classes/${classId}/login-cards`).set(bearer(other)).send({ studentIds: [childId] })).status).toBe(403)
    expect((await request(app).post(`/api/classes/${classId}/login-cards`).set(bearer(teacher)).send({ studentIds: ['0'.repeat(24)] })).status).toBe(404)
    expect((await request(app).post(`/api/classes/${classId}/login-cards`).set(bearer(teacher)).send({ studentIds: [childId, childId] })).status).toBe(400)
    expect((await request(app).put(`/api/classes/${classId}/students/${childId}/picture`).set(bearer(other)).send({ picture: 'cu-chu' })).status).toBe(403)
  })

  it('a new card: the old one stops at once and the child is signed out everywhere', async () => {
    const login = await request(app).post('/api/auth/card-sessions').send({ token, picture: 'meo-muop' })
    const cookie = login.headers['set-cookie'][0].split(';')[0]
    const res = await request(app).post(`/api/classes/${classId}/login-cards`).set(bearer(teacher)).send({ studentIds: [childId] })
    expect(res.status).toBe(200)
    expect(res.body.data.className).toBe('Lớp 1A')
    const [card] = res.body.data.items
    expect(card).toMatchObject({ studentId: childId, name: 'Nguyễn Bảo Anh', shortName: 'Bảo Anh', hasPicture: true })
    expect(card.token).not.toBe(token)
    expect((await request(app).post('/api/auth/card-lookups').send({ token })).status).toBe(404)
    expect((await request(app).post('/api/auth/card-sessions').send({ token, picture: 'meo-muop' })).status).toBe(401)
    expect((await request(app).post('/api/auth/refresh').set('Cookie', cookie)).status).toBe(401)
    expect((await request(app).post('/api/auth/card-sessions').send({ token: card.token, picture: 'meo-muop' })).status).toBe(200)
    token = card.token
  })

  it('a new animal (and the rest is lifted); the log says it changed, never which', async () => {
    expect((await request(app).put(`/api/classes/${classId}/students/${childId}/picture`).set(bearer(teacher)).send({ picture: 'vua-tu-vung' })).status).toBe(400)
    const { User } = await import('./models/User.js')
    await User.updateOne({ _id: childId }, { $set: { pictureLockedUntil: new Date(Date.now() + 600_000) } })
    expect((await request(app).put(`/api/classes/${classId}/students/${childId}/picture`).set(bearer(teacher)).send({ picture: 'rong-con' })).status).toBe(200)
    expect((await request(app).post('/api/auth/card-sessions').send({ token, picture: 'meo-muop' })).status).toBe(401)
    expect((await request(app).post('/api/auth/card-sessions').send({ token, picture: 'rong-con' })).status).toBe(200)
    const { ActivityLog } = await import('./models/ActivityLog.js')
    const logs = await ActivityLog.find({ studentId: childId }).lean()
    expect(logs.map((l) => l.action).sort()).toEqual(['card.issue', 'card.picture', 'family.signUp'])
    expect(JSON.stringify(logs)).not.toMatch(/rong-con|meo-muop|cardHash|parentName|Trần Thị Lan/)
  })
})
