/**
 * "📺 Kiểm tra tại lớp" (đợt 14.1 + 14.2) end to end: the code on the board (changes, old ones
 * die), joining with the secret animal or an existing login, nobody starts before the teacher,
 * late = less time, letting a child in by hand; then what the teacher is told (who left the
 * screen, shared device…) and what students / parents are NEVER told.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import request from 'supertest'
import type { Express } from 'express'
import { bearer, createClass, signUpStudent, signUpTeacher, startTestApp } from './testing/testApp.js'
import { dayInZone } from './utils/srsRules.js'
import { ROOM_CODE_MS, ROOM_SESSION_MS } from './utils/roomRules.js'

let app: Express
let stop: () => Promise<void>
let teacher = ''
let other = ''
let classId = ''
const kids: Record<string, { token: string; id: string }> = {}
const TODAY = dayInZone(new Date())
const WORDS: Record<string, string> = { cat: 'con mèo', dog: 'con chó', apple: 'quả táo', book: 'quyển sách', run: 'chạy', happy: 'vui vẻ' }
const ANIMAL = 'meo-muop'

beforeAll(async () => {
  ({ app, stop } = await startTestApp())
  teacher = (await signUpTeacher(app, 'phong@a.vn')).accessToken
  other = (await signUpTeacher(app, 'phong2@a.vn', 'Cô Hoa')).accessToken
  const cls = await createClass(app, teacher, 'Lớp Phòng')
  classId = cls.id
  for (const [u, name] of [['an', 'Lê An'], ['binh', 'Trần Bình'], ['chi', 'Võ Chi'], ['dung', 'Lý Dũng']]) {
    const s = await signUpStudent(app, cls.joinCode, `${u}.ph`, name)
    kids[u] = { token: s.accessToken, id: s.user.id }
  }
  const otherCls = await createClass(app, other, 'Lớp khác')
  const s = await signUpStudent(app, otherCls.joinCode, 'la.ph', 'Bạn Lạ')
  kids.la = { token: s.accessToken, id: s.user.id }
  await request(app).post('/api/vocab-words').set(bearer(teacher)).send({
    classId, date: TODAY, scope: 'class', kind: 'lesson', items: Object.entries(WORDS).map(([word, meaning]) => ({ word, meaning })),
  })
}, 120_000)
afterEach(() => { vi.useRealTimers() })
afterAll(async () => { await stop() })

/** Only the clock moves; timers (mongo, http) stay real. */
const at = (ms: number) => vi.useFakeTimers({ now: ms, toFake: ['Date'] })
const create = (over: Record<string, unknown> = {}) => request(app).post(`/api/classes/${classId}/tests`).set(bearer(teacher)).send({
  title: 'Kiểm tra tại lớp', dates: [TODAY], questionCount: 5, kinds: ['wordToMeaning', 'meaningToWord', 'typing'], minutes: 10,
  opensAt: new Date().toISOString(), closesAt: new Date(Date.now() + 3600_000).toISOString(), room: true, ...over,
})
const board = async (testId: string) => (await request(app).get(`/api/tests/${testId}/room`).set(bearer(teacher))).body.data
const scan = (code: string) => request(app).post('/api/room-codes').send({ code })
const ticketOf = async (testId: string) => (await scan((await board(testId)).code)).body.data.ticket as string
const enter = async (testId: string, who: string) => request(app).post('/api/room-entries').set(bearer(kids[who].token)).send({ ticket: await ticketOf(testId) })
const begin = (testId: string, token = teacher) => request(app).post(`/api/tests/${testId}/room-start`).set(bearer(token))
const start = (testId: string, who: string, deviceId?: string) => request(app).post(`/api/tests/${testId}/attempts`).set(bearer(kids[who].token)).send({ deviceId })
const presence = (attemptId: string, who: string, body: object) => request(app).post(`/api/test-attempts/${attemptId}/presence`).set(bearer(kids[who].token)).send(body)
const results = async (testId: string) => (await request(app).get(`/api/tests/${testId}/results`).set(bearer(teacher))).body.data
const rowOf = async (testId: string, who: string) => (await results(testId)).rows.find((r: { student: { id: string } }) => r.student.id === kids[who].id)
async function papers(attemptId: string) {
  const { TestAttempt } = await import('./models/Test.js')
  return (await TestAttempt.findById(attemptId).lean())!
}
async function answer(attemptId: string, who: string, i: number, right: boolean, ms = 4000) {
  const q = (await papers(attemptId)).questions[i]
  const good = q.kind === 'wordToMeaning' ? q.meaning : q.word
  const given = right ? good : q.options.find((o) => o !== good) ?? 'saibet'
  return request(app).put(`/api/test-attempts/${attemptId}/answers/${i}`).set(bearer(kids[who].token)).send({ given, msSpent: ms })
}
async function deleteRooms() {
  const { Test, TestEntry, TestAttempt } = await import('./models/Test.js')
  await Promise.all([Test.deleteMany({}), TestEntry.deleteMany({}), TestAttempt.deleteMany({})])
}

describe('the code on the board', () => {
  let testId = ''
  it('the teacher alone sees it; a normal test has none', async () => {
    const r = await create()
    expect(r.status).toBe(201)
    expect(r.body.data).toMatchObject({ room: true, roomStartedAt: null, state: 'open' })
    testId = r.body.data.id
    expect((await board(testId)).code).toMatch(/^\d{6}$/)
    expect((await request(app).get(`/api/tests/${testId}/room`).set(bearer(other))).status).toBe(403)
    expect((await request(app).get(`/api/tests/${testId}/room`).set(bearer(kids.an.token))).status).toBe(403)
    const plain = (await create({ room: undefined })).body.data.id
    expect((await request(app).get(`/api/tests/${plain}/room`).set(bearer(teacher))).status).toBe(400)
    await request(app).delete(`/api/tests/${plain}`).set(bearer(teacher))
  })
  it('opens the list of names (no username, no animal); changes every 30 s; a minute-old photo is dead', async () => {
    const t0 = Math.floor(Date.now() / ROOM_CODE_MS) * ROOM_CODE_MS + 1000
    at(t0)
    const code = (await board(testId)).code
    const r = await scan(code)
    expect(r.status).toBe(200)
    expect(r.body.data).toMatchObject({ title: 'Kiểm tra tại lớp', className: 'Lớp Phòng' })
    expect(r.body.data.students).toHaveLength(4)
    expect(Object.keys(r.body.data.students[0]).sort()).toEqual(['hasPicture', 'id', 'joined', 'name'])
    at(t0 + ROOM_CODE_MS)
    expect((await board(testId)).code).not.toBe(code)
    expect((await scan(code)).status).toBe(200)
    at(t0 + 2 * ROOM_CODE_MS)
    expect((await scan(code)).status).toBe(404)
  })
  it('a wrong code, or a made-up ticket, opens nothing', async () => {
    const code = (await board(testId)).code
    expect((await scan(code === '111111' ? '222222' : '111111')).status).toBe(404)
    expect((await scan('12345')).status).toBe(400)
    const fake = await request(app).post('/api/room-entries').set(bearer(kids.an.token)).send({ ticket: 'x'.repeat(60) })
    expect(fake.body.code).toBe('ROOM_TICKET')
    // A login token is not a ticket.
    expect((await request(app).post('/api/room-entries').set(bearer(kids.an.token)).send({ ticket: kids.an.token })).body.code).toBe('ROOM_TICKET')
    await deleteRooms()
  })
})

describe('joining and starting', () => {
  let testId = ''
  beforeAll(async () => { testId = (await create()).body.data.id })

  it('nobody in: the teacher cannot start; a child who did not scan cannot begin', async () => {
    expect((await begin(testId)).body.code).toBe('ROOM_EMPTY')
    expect((await start(testId, 'an')).body.code).toBe('ROOM_NOT_JOINED')
  })
  it('already logged in: the ticket is enough; another class is refused', async () => {
    expect((await enter(testId, 'an')).body.data).toEqual({ testId, classId })
    expect((await enter(testId, 'an')).status).toBe(200)
    expect((await enter(testId, 'la')).status).toBe(403)
    expect((await start(testId, 'an')).body.code).toBe('ROOM_WAITING')
    const b = await board(testId)
    expect(b.state).toBe('waiting')
    expect(b.students.map((s: { name: string; live: { state: string } }) => [s.name, s.live.state])).toEqual([['Lê An', 'waiting'], ['Lý Dũng', 'absent'], ['Trần Bình', 'absent'], ['Võ Chi', 'absent']])
  })
  it('the animal logs in for a few hours only, even after renewing', async () => {
    const ticket = await ticketOf(testId)
    const wrong = await request(app).post('/api/auth/room-sessions').send({ ticket, studentId: kids.binh.id, picture: 'tho-bong' })
    expect([wrong.status, wrong.body.left]).toEqual([401, 2])
    const r = await request(app).post('/api/auth/room-sessions').send({ ticket, studentId: kids.binh.id, picture: ANIMAL })
    expect(r.body.data).toMatchObject({ testId, classId, user: { name: 'Trần Bình' } })
    const { RefreshToken } = await import('./models/RefreshToken.js')
    const first = await RefreshToken.findOne({ userId: kids.binh.id }).sort({ createdAt: -1 }).lean()
    expect(first!.expiresAt.getTime()).toBeLessThanOrEqual(Date.now() + ROOM_SESSION_MS)
    const renewed = await request(app).post('/api/auth/refresh').set('Cookie', r.headers['set-cookie'])
    expect(renewed.status).toBe(200)
    const second = await RefreshToken.findOne({ userId: kids.binh.id }).sort({ createdAt: -1 }).lean()
    expect(String(second!._id)).not.toBe(String(first!._id))
    expect(second!.expiresAt.getTime()).toBe(first!.expiresAt.getTime())
  })
  it('3 wrong animals rest the login (a classmate guessing), the right one included', async () => {
    const ticket = await ticketOf(testId)
    const guess = (picture: string) => request(app).post('/api/auth/room-sessions').send({ ticket, studentId: kids.dung.id, picture })
    expect((await guess('tho-bong')).body.left).toBe(2)
    expect((await guess('coc-com')).body.left).toBe(1)
    expect((await guess('cu-chu')).body.left).toBe(0)
    expect((await guess(ANIMAL)).status).toBe(429)
    expect((await request(app).post('/api/auth/room-sessions').send({ ticket, studentId: kids.la.id, picture: ANIMAL })).status).toBe(404)
  })
  it('the teacher lets a child in by hand — only of the class, written in the record', async () => {
    const letIn = (studentId: string) => request(app).post(`/api/tests/${testId}/room-entries`).set(bearer(teacher)).send({ studentId })
    expect((await letIn(kids.dung.id)).status).toBe(200)
    expect((await letIn(kids.dung.id)).status).toBe(200)
    expect((await letIn(kids.la.id)).status).toBe(404)
    const { ActivityLog } = await import('./models/ActivityLog.js')
    expect(await ActivityLog.countDocuments({ action: 'test.letIn', studentId: kids.dung.id })).toBe(1)
    const b = await board(testId)
    expect(b.students.find((s: { name: string }) => s.name === 'Lý Dũng').joined).toBe('teacher')
  })
  it('starts for all; the clock is the same for everybody: 4 minutes late = 6 left', async () => {
    expect((await begin(testId, other)).status).toBe(403)
    const t0 = Date.now()
    at(t0)
    const r = await begin(testId)
    expect(new Date(r.body.data.closesAt).getTime()).toBe(t0 + 10 * 60_000)
    expect((await begin(testId)).body.data.closesAt).toBe(r.body.data.closesAt)
    expect((await start(testId, 'an')).status).toBe(201)
    at(t0 + 4 * 60_000)
    expect((await enter(testId, 'chi')).status).toBe(200)
    const late = (await start(testId, 'chi')).body.data
    expect(new Date(late.deadline).getTime()).toBe(t0 + 10 * 60_000)
    at(t0 + 10 * 60_000 + 1)
    expect((await start(testId, 'binh')).body.code).toBe('TEST_CLOSED')
    expect((await board(testId)).code).toBeNull()
    await deleteRooms()
  })
  it('the hours cannot be typed for a room; deleting it removes who was in', async () => {
    const id = (await create()).body.data.id
    await enter(id, 'an')
    const before = (await board(id)).test.closesAt
    const r = await request(app).patch(`/api/tests/${id}`).set(bearer(teacher)).send({ title: 'Tên mới', closesAt: new Date(Date.now() + 60_000).toISOString() })
    expect(r.body.data).toMatchObject({ title: 'Tên mới', closesAt: before })
    await request(app).delete(`/api/tests/${id}`).set(bearer(teacher))
    const { TestEntry } = await import('./models/Test.js')
    expect(await TestEntry.countDocuments({ testId: id })).toBe(0)
  })
  it('a room opened but never started is nobody\'s missed test', async () => {
    const id = (await create()).body.data.id
    const record = async () => (await request(app).get(`/api/classes/${classId}/students/${kids.an.id}/record?days=7`).set(bearer(teacher)))
    const mine = async () => (await request(app).get(`/api/classes/${classId}/tests`).set(bearer(kids.an.token))).body.data.items.map((t: { id: string }) => t.id)
    expect(await mine()).toContain(id)
    await request(app).patch(`/api/tests/${id}`).set(bearer(teacher)).send({ close: true })
    expect(await mine()).not.toContain(id)
    const rec = await record()
    expect(rec.status).toBe(200)
    expect(JSON.stringify(rec.body)).not.toContain(id)
    await deleteRooms()
  })
})

describe('watching and "Nên hỏi lại"', () => {
  let testId = ''
  const attempts: Record<string, string> = {}
  let T0 = 0
  beforeAll(async () => {
    const { WordProgress } = await import('./models/Study.js')
    const { VocabWord } = await import('./models/VocabWord.js')
    // Chi kept getting every word wrong until today.
    const words = await VocabWord.find({ classId }).lean()
    await WordProgress.insertMany(words.map((w) => ({ studentId: kids.chi.id, wordId: w._id, classId, box: 1, dueDate: TODAY, correct: 1, wrong: 5 })))
    testId = (await create()).body.data.id
    for (const k of ['an', 'binh', 'chi']) await enter(testId, k)
    T0 = Date.now()
    at(T0)
    await begin(testId)
    for (const [k, d] of [['an', 'may-1-cua-an'], ['binh', 'may-chung-1'], ['chi', 'may-chung-1']]) attempts[k] = (await start(testId, k, d)).body.data.id
    vi.useRealTimers()
  })

  it('away is seen at once, with how long; coming back ends it; only the owner reports', async () => {
    at(T0 + 10_000)
    await presence(attempts.an, 'an', { state: 'away', index: 0 })
    at(T0 + 22_000)
    expect((await rowOf(testId, 'an')).live).toEqual({ state: 'away', since: T0 + 10_000 })
    expect((await board(testId)).students.find((s: { name: string }) => s.name === 'Lê An').live.state).toBe('away')
    await presence(attempts.an, 'an', { state: 'back', index: 0, ms: 12_000 })
    expect((await rowOf(testId, 'an')).live.state).toBe('working')
    expect((await presence(attempts.an, 'binh', { state: 'away', index: 0 })).status).toBe(404)
    expect((await papers(attempts.an)).aways).toEqual([{ at: new Date(T0 + 10_000), index: 0, ms: 12_000 }])
  })
  it('"away" lost (the phone froze): "back" brings how long; never longer than the test so far', async () => {
    at(T0 + 23_000)
    await answer(attempts.an, 'an', 0, true)
    at(T0 + 40_000)
    await presence(attempts.an, 'an', { state: 'back', index: 1, ms: 9000 })
    at(T0 + 45_000)
    await answer(attempts.an, 'an', 1, true)
    await presence(attempts.an, 'an', { state: 'here', index: 2 })
    await presence(attempts.an, 'an', { state: 'back', index: 2, ms: 24 * 3600_000 })
    const aways = (await papers(attempts.an)).aways!
    expect(aways[1]).toEqual({ at: new Date(T0 + 31_000), index: 1, ms: 9000 })
    expect(aways[2].ms).toBe(45_000)
  })
  it('the teacher: left twice then right → ask these words; the same phone → both named', async () => {
    at(T0 + 60_000)
    const an = await rowOf(testId, 'an')
    expect(an.askAgain.ask).toBe(true)
    expect(an.askAgain.signals.map((s: { id: string }) => s.id)).toContain('awayThenRight')
    expect(an.askAgain.words.length).toBeGreaterThan(0)
    expect((await rowOf(testId, 'binh')).askAgain.signals[0].text).toBe('Làm cùng máy với Võ Chi')
    expect((await rowOf(testId, 'dung')).askAgain).toBeNull()
  })
  it('a child suddenly right on words they kept missing is compared with themselves', async () => {
    at(T0 + 70_000)
    for (let i = 0; i < 5; i += 1) await answer(attempts.chi, 'chi', i, true)
    for (let i = 0; i < 5; i += 1) await answer(attempts.binh, 'binh', i, true)
    expect((await rowOf(testId, 'chi')).askAgain.signals.map((s: { id: string }) => s.id)).toEqual(['sharedDevice', 'hardNowRight'])
    expect((await rowOf(testId, 'binh')).askAgain.signals.map((s: { id: string }) => s.id)).toEqual(['sharedDevice'])
  })
  it('the teacher records what the child said; the score stays', async () => {
    const put = (token: string, who: string, result = 'doesNot') => request(app).put(`/api/tests/${testId}/students/${kids[who].id}/check`).set(bearer(token)).send({ result })
    await request(app).post(`/api/test-attempts/${attempts.chi}/finish`).set(bearer(kids.chi.token))
    const before = (await rowOf(testId, 'chi')).attempt.score
    expect((await put(teacher, 'chi')).status).toBe(200)
    expect((await put(other, 'chi')).status).toBe(403)
    expect((await put(kids.chi.token, 'chi')).status).toBe(403)
    expect((await put(teacher, 'dung')).status).toBe(404)
    expect((await put(teacher, 'chi', 'maybe')).status).toBe(400)
    const row = await rowOf(testId, 'chi')
    expect(row.attempt).toMatchObject({ score: before, check: { result: 'doesNot' } })
  })
  it('the child never receives any of it', async () => {
    const own = JSON.stringify([
      (await request(app).get(`/api/test-attempts/${attempts.chi}`).set(bearer(kids.chi.token))).body,
      (await request(app).get(`/api/classes/${classId}/tests`).set(bearer(kids.chi.token))).body,
      (await start(testId, 'an')).body,
    ])
    for (const secret of ['askAgain', 'aways', 'devices', 'check', 'pastWrong', 'may-chung-1']) expect(own).not.toContain(secret)
  })
  it('an old app that sends no device still works', async () => {
    const { TestAttempt } = await import('./models/Test.js')
    await TestAttempt.deleteMany({ studentId: kids.an.id })
    const id = (await start(testId, 'an')).body.data.id
    expect((await answer(id, 'an', 0, true)).status).toBe(200)
    expect((await papers(id)).devices).toEqual([])
  })
})
