/** Study sessions + spaced repetition — end to end through HTTP with a real MongoDB. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import request from 'supertest'
import type { Express } from 'express'
import { bearer, createClass, signUpStudent, signUpTeacher, startTestApp } from './testing/testApp.js'
import { addDays, dayInZone } from './utils/srsRules.js'

let app: Express
let stop: () => Promise<void>
let teacher: string
let classId: string
let kim: { token: string; id: string }
let lam: { token: string; id: string }
const today = dayInZone(new Date())
const earlier = addDays(today, -3)
const ids: Record<string, string> = {}

beforeAll(async () => {
  ;({ app, stop } = await startTestApp())
  teacher = (await signUpTeacher(app, 'lan@a.vn')).accessToken
  const cls = await createClass(app, teacher, 'Lớp 4A')
  classId = cls.id
  const k = await signUpStudent(app, cls.joinCode, 'kim.ngan', 'Kim')
  const l = await signUpStudent(app, cls.joinCode, 'lam.tung', 'Lâm')
  kim = { token: k.accessToken, id: k.user.id }
  lam = { token: l.accessToken, id: l.user.id }

  const add = async (token: string, body: object) => (await request(app).post('/api/vocab-words').set(bearer(token)).send(body)).body.data.added
  for (const w of await add(teacher, { classId, date: today, scope: 'class', kind: 'lesson', items: [
    { word: 'apple', meaning: 'quả táo' }, { word: 'banana', meaning: 'quả chuối' }, { word: 'cherry', meaning: 'quả anh đào' },
  ] })) ids[w.word] = w.id
  for (const w of await add(teacher, { classId, date: earlier, scope: 'class', kind: 'lesson', items: [{ word: 'dog', meaning: 'con chó' }] })) ids[w.word] = w.id
  for (const w of await add(kim.token, { classId, date: today, scope: 'student', kind: 'notMemorized', items: [{ word: 'borrow' }] })) ids[w.word] = w.id
  for (const w of await add(lam.token, { classId, date: today, scope: 'student', kind: 'notUnderstood', items: [{ word: 'secret', meaning: 'bí mật' }] })) ids[w.word] = w.id
}, 120_000)

afterAll(async () => { await stop() })

let seq = 0
const review = (token: string, wordId: string, correct: boolean, mode = 'meaningToWord', answerId = `ans-${Date.now()}-${seq++}`) =>
  request(app).post('/api/reviews').set(bearer(token)).send({ answerId, wordId, mode, correct, msSpent: 4000 })
const items = (token: string, date?: string) =>
  request(app).get(`/api/classes/${classId}/study-items${date ? `?date=${date}` : ''}`).set(bearer(token))

describe('study', () => {
  it('teachers do not get study sessions (students only)', async () => {
    expect((await items(teacher)).status).toBe(403)
    expect((await review(teacher, ids.apple, true)).status).toBe(403)
  })

  it('a day session has the class words + own notebook of that day, never a classmate’s', async () => {
    const res = await items(kim.token, today)
    expect(res.status).toBe(200)
    const words = res.body.data.items.map((i: { word: string }) => i.word).sort()
    expect(words).toEqual(['apple', 'banana', 'borrow', 'cherry'])
    expect(res.body.data.pool.map((p: { word: string }) => p.word)).not.toContain('secret')
    expect(res.body.data.items.every((i: { progress: unknown }) => i.progress === null)).toBe(true)
  })

  it('correct answer → box 1, due tomorrow; repeats the same day do not climb', async () => {
    const first = await review(kim.token, ids.apple, true)
    expect(first.status).toBe(201)
    expect(first.body.data.progress).toMatchObject({ box: 1, dueDate: addDays(today, 1), reviews: 1 })
    const again = await review(kim.token, ids.apple, true)
    expect(again.body.data.progress).toMatchObject({ box: 1, reviews: 2, correct: 2 })
  })

  it('answers sent at the same moment are all counted (no lost update, none refused)', async () => {
    // 5 at once: the slowest needs up to 5 tries — the old cap of 3 failed it (pre-push gate, 03/12).
    const results = await Promise.all(Array.from({ length: 5 }, () => review(kim.token, ids.banana, true)))
    expect(results.every((r) => r.status === 201)).toBe(true)
    const p = (await request(app).get(`/api/classes/${classId}/my-progress`).set(bearer(kim.token))).body.data
    const banana = p.words.find((w: { wordId: string }) => w.wordId === ids.banana)
    expect(banana.box).toBe(1)
    const fresh = await review(kim.token, ids.banana, false)
    expect(fresh.body.data.progress).toMatchObject({ reviews: 6, correct: 5, wrong: 1, box: 1 })
  })

  it('a retried answer (same answerId) is not counted twice', async () => {
    const a = await review(kim.token, ids.cherry, false, 'typing', 'retry-test-0001')
    const b = await review(kim.token, ids.cherry, false, 'typing', 'retry-test-0001')
    expect(a.status).toBe(201)
    expect(b.status).toBe(200)
    expect(b.body.data.duplicate).toBe(true)
    expect(b.body.data.progress).toMatchObject({ reviews: 1, wrong: 1 })
  })

  it('cannot answer a classmate’s notebook word', async () => {
    expect((await review(kim.token, ids.secret, true)).status).toBe(403)
  })

  it('review mode: words answered today are not due; new words of today/earlier lessons come in', async () => {
    const res = await items(kim.token)
    const words = res.body.data.items.map((i: { word: string }) => i.word)
    expect(res.body.data.mode).toBe('review')
    expect(words).not.toContain('apple')
    expect(words).toEqual(expect.arrayContaining(['borrow', 'dog']))
    expect(words).not.toContain('cherry')
  })

  it('progress summary counts new / learning and per lesson day', async () => {
    const p = (await request(app).get(`/api/classes/${classId}/my-progress`).set(bearer(kim.token))).body.data
    expect(p.summary).toEqual({ total: 5, new: 2, learning: 3, mastered: 0, dueToday: 0, difficult: 0 })
    expect(p.byDate.find((d: { date: string }) => d.date === today)).toMatchObject({ total: 4, learning: 3 })
  })

  it('two copies of one answer arriving together are applied once', async () => {
    const [a, b] = await Promise.all([
      review(kim.token, ids.dog, true, 'typing', 'race-test-00001'),
      review(kim.token, ids.dog, true, 'typing', 'race-test-00001'),
    ])
    expect([a.status, b.status].sort()).toEqual([200, 201])
    const p = (await request(app).get(`/api/classes/${classId}/my-progress`).set(bearer(kim.token))).body.data
    expect(p.words.find((w: { wordId: string }) => w.wordId === ids.dog).box).toBe(1)
  })

  it('deleting a word removes its study state', async () => {
    await request(app).delete(`/api/vocab-words/${ids.apple}`).set(bearer(teacher))
    const p = (await request(app).get(`/api/classes/${classId}/my-progress`).set(bearer(kim.token))).body.data
    expect(p.words.map((w: { wordId: string }) => w.wordId)).not.toContain(ids.apple)
    expect((await review(kim.token, ids.apple, true)).status).toBe(404)
  })

  it('rejects ungraded modes and students outside the class', async () => {
    expect((await review(kim.token, ids.cherry, true, 'flashcard')).status).toBe(400)
    await request(app).delete(`/api/classes/${classId}/students/${lam.id}`).set(bearer(teacher))
    expect((await items(lam.token)).status).toBe(403)
    expect((await review(lam.token, ids.cherry, true)).status).toBe(403)
  })
})
