/**
 * "⏱️ Bài kiểm tra" (đợt 13 bước 3) end to end: the teacher sets it, each student has ONE
 * attempt with a paper made by the server, answers graded there one by one, the server's
 * clock (resume, time out), results hidden from the student until the test closes, the
 * teacher's results, editing / closing / deleting that never lose students' work, no ⭐
 * and no Leitner change, everything in the log.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import request from 'supertest'
import type { Express } from 'express'
import { bearer, createClass, signUpStudent, signUpTeacher, startTestApp } from './testing/testApp.js'
import { dayInZone } from './utils/srsRules.js'
import { testScore } from './utils/testRules.js'

let app: Express
let stop: () => Promise<void>
let teacher = ''
let other = ''
const kids: Record<string, { token: string; id: string }> = {}
let classId = ''
const TODAY = dayInZone(new Date())
const WORDS: Record<string, string> = { cat: 'con mèo', dog: 'con chó', apple: 'quả táo', book: 'quyển sách', run: 'chạy', happy: 'vui vẻ' }
const iso = (msFromNow: number) => new Date(Date.now() + msFromNow).toISOString()
const H = 3600_000

beforeAll(async () => {
  ({ app, stop } = await startTestApp())
  teacher = (await signUpTeacher(app, 'kt@a.vn')).accessToken
  other = (await signUpTeacher(app, 'kt2@a.vn', 'Cô Hoa')).accessToken
  const cls = await createClass(app, teacher, 'Lớp KT')
  classId = cls.id
  for (const [u, name] of [['an', 'Lê An'], ['binh', 'Trần Bình'], ['chi', 'Võ Chi'], ['dung', 'Lý Dũng']]) {
    const s = await signUpStudent(app, cls.joinCode, `${u}.kt`, name)
    kids[u] = { token: s.accessToken, id: s.user.id }
  }
  await request(app).post('/api/vocab-words').set(bearer(teacher)).send({
    classId, date: TODAY, scope: 'class', kind: 'lesson', items: Object.entries(WORDS).map(([word, meaning]) => ({ word, meaning })),
  })
}, 120_000)
afterAll(async () => { await stop() })

const body = (over: Record<string, unknown> = {}) => ({
  title: 'Kiểm tra buổi hôm nay', dates: [TODAY], questionCount: 5, kinds: ['wordToMeaning', 'meaningToWord', 'typing'], minutes: 10,
  opensAt: iso(-60_000), closesAt: iso(2 * H), ...over,
})
const create = (over: Record<string, unknown> = {}, token = teacher) => request(app).post(`/api/classes/${classId}/tests`).set(bearer(token)).send(body(over))
/** The right answer of question i, read from the attempt kept on the server (the device never gets it). */
async function rightAnswers(attemptId: string): Promise<string[]> {
  const { TestAttempt } = await import('./models/Test.js')
  const a = await TestAttempt.findById(attemptId).lean()
  return a!.questions.map((q) => (q.kind === 'wordToMeaning' ? q.meaning : q.word))
}
const start = (testId: string, who: string) => request(app).post(`/api/tests/${testId}/attempts`).set(bearer(kids[who].token))
const answer = (attemptId: string, i: number, given: string, who: string) => request(app).put(`/api/test-attempts/${attemptId}/answers/${i}`).set(bearer(kids[who].token)).send({ given, msSpent: 4000 })

let testId = ''
let anAttempt = ''

describe('the teacher sets a test', () => {
  it('only the class teacher; settings checked (not more questions than words)', async () => {
    expect((await create({}, other)).status).toBe(403)
    expect((await request(app).post(`/api/classes/${classId}/tests`).set(bearer(kids.an.token)).send(body())).status).toBe(403)
    const tooMany = await create({ questionCount: 7 })
    expect(tooMany.status).toBe(400)
    expect(tooMany.body.message).toMatch(/chỉ có 6 từ/)
    expect((await create({ closesAt: iso(-1000), opensAt: iso(-H) })).body.message).toMatch(/đã qua/)
    const r = await create()
    expect(r.status).toBe(201)
    expect(r.body.data).toMatchObject({ title: 'Kiểm tra buổi hôm nay', questionCount: 5, minutes: 10, state: 'open' })
    testId = r.body.data.id
  })
  it('students of the class see it (open, not started); another class does not', async () => {
    const r = await request(app).get(`/api/classes/${classId}/tests`).set(bearer(kids.an.token))
    expect(r.body.data.items).toEqual([expect.objectContaining({ id: testId, state: 'open', status: 'notStarted', score: null })])
    const t = await request(app).get(`/api/classes/${classId}/tests`).set(bearer(other))
    expect(t.status).toBe(403)
  })
})

describe('a student does the test', () => {
  it('start: the server makes the paper; no answer reaches the device', async () => {
    const r = await start(testId, 'an')
    expect(r.status).toBe(201)
    const a = r.body.data
    anAttempt = a.id
    expect(a.total).toBe(5)
    expect(a.status).toBe('running')
    expect(new Date(a.deadline).getTime() - new Date(a.startedAt).getTime()).toBe(10 * 60_000)
    const text = JSON.stringify(a.questions)
    expect(text).not.toMatch(/"right"|"correct"|"given"|"wordId"|"meaning"/)
    for (const q of a.questions) {
      expect(['wordToMeaning', 'meaningToWord', 'typing']).toContain(q.kind)
      expect(q.options.length).toBe(q.kind === 'typing' ? 0 : 4)
    }
  })
  it('coming back continues the SAME attempt (same paper); one attempt only', async () => {
    const again = await start(testId, 'an')
    expect(again.status).toBe(200)
    expect(again.body.data.id).toBe(anAttempt)
    const first = await request(app).get(`/api/test-attempts/${anAttempt}`).set(bearer(kids.an.token))
    expect(again.body.data.questions).toEqual(first.body.data.questions)
  })
  it('"Bắt đầu" twice at once still makes one attempt', async () => {
    const [x, y] = await Promise.all([start(testId, 'chi'), start(testId, 'chi')])
    expect(x.body.data.id).toBe(y.body.data.id)
    const { TestAttempt } = await import('./models/Test.js')
    expect(await TestAttempt.countDocuments({ testId, studentId: kids.chi.id })).toBe(1)
  })
  it('answers are graded by the server, once each', async () => {
    const rights = await rightAnswers(anAttempt)
    const r1 = await answer(anAttempt, 0, rights[0].toUpperCase(), 'an')
    expect(r1.status).toBe(200)
    expect(r1.body.data.answered).toBe(1)
    expect(r1.body.data.correct).toBeNull() // not shown before handing in
    expect((await answer(anAttempt, 1, 'zzz', 'an')).status).toBe(200)
    const twice = await answer(anAttempt, 0, 'zzz', 'an')
    expect(twice.status).toBe(409)
    expect(twice.body.message).toMatch(/đã trả lời/)
    expect((await answer(anAttempt, 9, 'x', 'an')).status).toBe(409)
    // Somebody else's attempt: not found.
    expect((await answer(anAttempt, 2, 'x', 'binh')).status).toBe(404)
  })
  it('"Nộp bài": the score out of 10 (unanswered = wrong); which answers were wrong stays hidden while the test is open', async () => {
    const r = await request(app).post(`/api/test-attempts/${anAttempt}/finish`).set(bearer(kids.an.token))
    expect(r.status).toBe(200)
    expect(r.body.data).toMatchObject({ status: 'finished', finished: true, correct: 1, total: 5, score: testScore(1, 5), resultsVisible: false })
    expect(JSON.stringify(r.body.data.questions)).not.toMatch(/"right"/)
    expect((await answer(anAttempt, 2, 'x', 'an')).body.message).toMatch(/đã nộp/)
    // Pressing it again changes nothing.
    const again = await request(app).post(`/api/test-attempts/${anAttempt}/finish`).set(bearer(kids.an.token))
    expect(again.body.data.score).toBe(testScore(1, 5))
  })
})

describe('the clock is the server\'s', () => {
  it('time out: unanswered count wrong, no more answers', async () => {
    const s = await start(testId, 'binh')
    const id = s.body.data.id
    const rights = await rightAnswers(id)
    await answer(id, 0, rights[0], 'binh')
    await answer(id, 1, rights[1], 'binh')
    const { TestAttempt } = await import('./models/Test.js')
    await TestAttempt.updateOne({ _id: id }, { $set: { deadline: new Date(Date.now() - 10_000) } })
    const late = await answer(id, 2, rights[2], 'binh')
    expect(late.status).toBe(409)
    expect(late.body.message).toMatch(/hết giờ/)
    const g = await request(app).get(`/api/test-attempts/${id}`).set(bearer(kids.binh.token))
    expect(g.body.data).toMatchObject({ status: 'timedOut', finished: true, correct: 2, score: testScore(2, 5) })
    const saved = await TestAttempt.findById(id).lean()
    expect(saved!.finishedAt).not.toBeNull()
    expect(saved!.handedIn).toBe(false)
  })
  it('a test not open yet cannot be started', async () => {
    const later = await create({ title: 'Tuần sau', opensAt: iso(H), closesAt: iso(3 * H) })
    const r = await start(later.body.data.id, 'an')
    expect(r.status).toBe(409)
    expect(r.body.message).toMatch(/chưa mở/)
    // …and nothing is in it, so it can be deleted.
    expect((await request(app).delete(`/api/tests/${later.body.data.id}`).set(bearer(teacher))).status).toBe(200)
  })
})

describe('the teacher\'s results, edits and closing', () => {
  it('every student with status, score, time and each answer', async () => {
    const r = await request(app).get(`/api/tests/${testId}/results`).set(bearer(teacher))
    expect(r.status).toBe(200)
    const row = (name: string) => r.body.data.rows.find((x: { student: { name: string } }) => x.student.name === name)
    expect(row('Lê An').attempt).toMatchObject({ status: 'finished', score: testScore(1, 5), correct: 1, answered: 2 })
    expect(row('Lê An').attempt.questions[1]).toMatchObject({ given: 'zzz', correct: false })
    expect(row('Lê An').attempt.questions[0].right).toBeTruthy()
    expect(row('Trần Bình').attempt.status).toBe('timedOut')
    expect(row('Võ Chi').attempt.status).toBe('running')
    expect(row('Lý Dũng').attempt).toBeNull()
    expect((await request(app).get(`/api/tests/${testId}/results`).set(bearer(other))).status).toBe(403)
  })
  it('after somebody started: words / time cannot change, deleting is refused; renaming is fine', async () => {
    const e = await request(app).patch(`/api/tests/${testId}`).set(bearer(teacher)).send({ questionCount: 3 })
    expect(e.status).toBe(409)
    const d = await request(app).delete(`/api/tests/${testId}`).set(bearer(teacher))
    expect(d.status).toBe(409)
    expect(d.body.message).toMatch(/không xóa được/)
    const n = await request(app).patch(`/api/tests/${testId}`).set(bearer(teacher)).send({ title: 'Kiểm tra từ buổi 1' })
    expect(n.status).toBe(200)
    expect(n.body.data.title).toBe('Kiểm tra từ buổi 1')
  })
  it('closing early: running attempts end now, nobody new can start, the student now sees which answers were wrong', async () => {
    const c = await request(app).patch(`/api/tests/${testId}`).set(bearer(teacher)).send({ close: true })
    expect(c.status).toBe(200)
    expect(c.body.data.state).toBe('closed')
    expect((await request(app).patch(`/api/tests/${testId}`).set(bearer(teacher)).send({ close: true })).status).toBe(409)
    const late = await start(testId, 'dung')
    expect(late.status).toBe(409)
    expect(late.body.message).toMatch(/đã đóng/)
    const { TestAttempt } = await import('./models/Test.js')
    const chi = await TestAttempt.findOne({ testId, studentId: kids.chi.id }).lean()
    expect(chi!.deadline.getTime()).toBeLessThanOrEqual(Date.now())
    const mine = await request(app).get(`/api/test-attempts/${anAttempt}`).set(bearer(kids.an.token))
    expect(mine.body.data.resultsVisible).toBe(true)
    expect(mine.body.data.questions[1]).toMatchObject({ given: 'zzz', correct: false })
    expect(mine.body.data.questions[1].right).toBeTruthy()
  })
  it('a removed student\'s attempt stays in the results', async () => {
    await request(app).delete(`/api/classes/${classId}/students/${kids.binh.id}`).set(bearer(teacher))
    const r = await request(app).get(`/api/tests/${testId}/results`).set(bearer(teacher))
    const b = r.body.data.rows.find((x: { student: { name: string } }) => x.student.name === 'Trần Bình')
    expect(b.student.inClass).toBe(false)
    expect(b.attempt.score).toBe(testScore(2, 5))
  })
})

describe('no ⭐, no Leitner change, everything in the log', () => {
  it('a test gives no ⭐ and moves no word', async () => {
    const p = await request(app).get('/api/me/points').set(bearer(kids.an.token))
    expect(p.body.data.total).toBe(0)
    const { WordProgress } = await import('./models/Study.js')
    expect(await WordProgress.countDocuments({ studentId: kids.an.id })).toBe(0)
  })
  it('create, start, hand in, close, delete are in the class log', async () => {
    const r = await request(app).get(`/api/classes/${classId}/activity-logs?limit=200`).set(bearer(teacher))
    const actions = r.body.data.items.map((i: { action: string }) => i.action)
    for (const a of ['test.create', 'test.start', 'test.finish', 'test.update', 'test.close', 'test.delete']) expect(actions).toContain(a)
    const fin = r.body.data.items.find((i: { action: string }) => i.action === 'test.finish')
    expect(fin.details).toMatchObject({ correct: 1, total: 5, score: testScore(1, 5) })
  })
})
