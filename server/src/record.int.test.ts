/**
 * "Hồ sơ học tập" (đợt 13 bước 2) end to end: the record of one student (sessions, minutes,
 * homework with every hand-in and grade, notebook, log), every answer, the teacher only, a
 * removed student still readable, and the parents' "🕒 Nhật ký học" = the same sessions.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import request from 'supertest'
import type { Express } from 'express'
import { bearer, createClass, signUpStudent, signUpTeacher, startTestApp } from './testing/testApp.js'
import { dayInZone } from './utils/srsRules.js'

let app: Express
let stop: () => Promise<void>
let teacher = ''
let other = ''
let an = ''
let anId = ''
let binh = ''
let binhId = ''
let classId = ''
const TODAY = dayInZone(new Date())
const ids: Record<string, string> = {}
let n = 0
const newId = () => `rec-${Date.now().toString(36)}-${n++}`
const MIN = 60_000
// Two sessions: 40 and 20 minutes ago (answers 1 minute apart), all in the past hour.
const t0 = Date.now() - 45 * MIN

beforeAll(async () => {
  ({ app, stop } = await startTestApp())
  teacher = (await signUpTeacher(app, 'rec@a.vn')).accessToken
  other = (await signUpTeacher(app, 'rec2@a.vn', 'Cô Hoa')).accessToken
  const cls = await createClass(app, teacher, 'Lớp 2R')
  classId = cls.id
  const a = await signUpStudent(app, cls.joinCode, 'an.rec', 'Lê An')
  an = a.accessToken; anId = a.user.id
  const b = await signUpStudent(app, cls.joinCode, 'binh.rec', 'Trần Bình')
  binh = b.accessToken; binhId = b.user.id
  const res = await request(app).post('/api/vocab-words').set(bearer(teacher)).send({
    classId, date: TODAY, scope: 'class', kind: 'lesson', items: [{ word: 'cat', meaning: 'con mèo' }, { word: 'dog', meaning: 'con chó' }],
  })
  for (const w of res.body.data.added) ids[w.word] = w.id
  const answer = (word: string, correct: boolean, at: number, given: string) =>
    request(app).post('/api/reviews').set(bearer(an)).send({ answerId: newId(), wordId: ids[word], mode: 'typing', correct, msSpent: 20_000, given, answeredAt: at })
  await answer('cat', true, t0, 'cat')
  await answer('dog', false, t0 + MIN, 'dok')
  await answer('dog', true, t0 + 25 * MIN, 'dog')
  // An's own notebook word.
  await request(app).post('/api/vocab-words').set(bearer(an)).send({ classId, date: TODAY, scope: 'student', kind: 'notMemorized', items: [{ word: 'kite', meaning: 'con diều' }] })
  // Homework handed in twice and graded twice.
  const hw = await request(app).post(`/api/classes/${classId}/assignments`).set(bearer(teacher)).send({
    date: TODAY, dueAt: new Date(Date.now() + 30 * 3600_000).toISOString(), items: [{ kind: 'sentences', instructions: 'Viết 1 câu' }],
  })
  const aid = hw.body.data[0].id
  await request(app).put(`/api/assignments/${aid}/submission`).set(bearer(an)).send({ text: 'A cat.' })
  await request(app).put(`/api/assignments/${aid}/submission`).set(bearer(an)).send({ text: 'I see a cat.' })
  const subs = await request(app).get(`/api/assignments/${aid}/submissions`).set(bearer(teacher))
  const sid = subs.body.data.submissions[0].id
  await request(app).put(`/api/submissions/${sid}/grade`).set(bearer(teacher)).send({ score: 6 })
  await request(app).put(`/api/submissions/${sid}/grade`).set(bearer(teacher)).send({ score: 8, comment: 'Đã sửa' })
}, 120_000)
afterAll(async () => { await stop() })

const record = (token: string, student: string, days = 7) => request(app).get(`/api/classes/${classId}/students/${student}/record?days=${days}`).set(bearer(token))

describe("the teacher's record of one student", () => {
  it('sessions, summary, minutes per day and the week map agree', async () => {
    const r = await record(teacher, anId)
    expect(r.status).toBe(200)
    const d = r.body.data
    expect(d.student).toMatchObject({ name: 'Lê An', username: 'an.rec', inClass: true })
    expect(d.keepDays).toBe(180)
    expect(d.sessions).toHaveLength(2)
    // Newest first.
    expect(d.sessions[0]).toMatchObject({ answers: 1, correct: 1 })
    expect(d.sessions[1]).toMatchObject({ answers: 2, correct: 1, wrongWords: [{ word: 'dog', given: 'dok', times: 1 }] })
    expect(d.sessions[1].start).toBe(t0 - 20_000)
    expect(d.summary).toMatchObject({ studyDays: 1, sessions: 2, answers: 3, correct: 2, minutes: 1, studyMinutes: 1 })
    expect(d.byDay).toHaveLength(7)
    expect(d.byDay.reduce((s: number, x: { minutes: number }) => s + x.minutes, 0)).toBe(1)
    expect((d.heat as number[][]).flat().reduce((s, x) => s + x, 0)).toBe(1)
  })
  it('homework with both hand-ins and the replaced grade; the notebook; the log about the student', async () => {
    const d = (await record(teacher, anId)).body.data
    expect(d.homework).toHaveLength(1)
    expect(d.homework[0]).toMatchObject({ name: 'Viết câu trong app', state: 'done', late: false })
    expect(d.homework[0].submission.handIns.map((h: { text: string }) => h.text)).toEqual(['A cat.', 'I see a cat.'])
    expect(d.homework[0].submission).toMatchObject({ score: 8, comment: 'Đã sửa', gradeHistory: [{ score: 6, comment: '' }] })
    expect(d.notebook).toMatchObject([{ word: 'kite', meaning: 'con diều', kind: 'notMemorized' }])
    const actions = (d.activity as { action: string }[]).map((l) => l.action)
    expect(actions).toEqual(['submission.grade', 'submission.grade', 'submission.handIn', 'submission.handIn', 'family.signUp'])
  })
  it('every answer, oldest first, with what was typed', async () => {
    const r = await request(app).get(`/api/classes/${classId}/students/${anId}/answers?from=${t0 - MIN}&to=${Date.now() + MIN}`).set(bearer(teacher))
    expect(r.status).toBe(200)
    expect(r.body.data.items.map((a: { word: string; given: string; correct: boolean }) => [a.word, a.given, a.correct])).toEqual([
      ['cat', 'cat', true], ['dog', 'dok', false], ['dog', 'dog', true],
    ])
    expect(r.body.data.items[0]).toMatchObject({ modeLabel: 'Gõ từ', meaning: 'con mèo', exactTime: true, at: t0 })
    expect(r.body.data.more).toBe(false)
    // One session's window only.
    const one = await request(app).get(`/api/classes/${classId}/students/${anId}/answers?from=${t0 + 20 * MIN}&to=${Date.now()}`).set(bearer(teacher))
    expect(one.body.data.items).toHaveLength(1)
    // A window longer than what is kept is refused.
    expect((await request(app).get(`/api/classes/${classId}/students/${anId}/answers?from=1&to=${Date.now()}`).set(bearer(teacher))).status).toBe(400)
  })
  it('only the class teacher; not the student, not another teacher; a stranger is not found', async () => {
    expect((await record(other, anId)).status).toBe(403)
    expect((await record(an, anId)).status).toBe(403)
    expect((await record(teacher, anId, 60)).status).toBe(400)
    const stranger = await signUpTeacher(app, 'x@a.vn')
    expect((await record(teacher, stranger.user.id)).status).toBe(404)
  })
  it('a removed student keeps their record (evidence)', async () => {
    await request(app).post('/api/reviews').set(bearer(binh)).send({ answerId: newId(), wordId: ids.cat, mode: 'typing', correct: true, msSpent: 5000, given: 'cat' })
    await request(app).delete(`/api/classes/${classId}/students/${binhId}`).set(bearer(teacher))
    const r = await record(teacher, binhId)
    expect(r.status).toBe(200)
    expect(r.body.data.student.inClass).toBe(false)
    expect(r.body.data.summary.answers).toBe(1)
    expect((r.body.data.activity as { action: string }[])[0].action).toBe('class.removeStudent')
  })
})

describe("parents' 🕒 Nhật ký học", () => {
  it('the same sessions as the teacher sees, newest first, no word list', async () => {
    const res = await request(app).post(`/api/classes/${classId}/progress-reports`).set(bearer(teacher)).send({ studentIds: [anId], days: 7, sections: ['studyLog'] })
    expect(res.status).toBe(201)
    const token = res.body.data[0].token ?? res.body.data[0].url?.split('/').pop()
    const page = await request(app).get(`/api/shared-reports/${token}`)
    const log = page.body.data.data.studyLog
    expect(log).toMatchObject({ studyDays: 1, sessions: 2, minutes: 1 })
    expect(log.items).toHaveLength(2)
    expect(log.items[1]).toEqual({ start: t0 - 20_000, end: t0 + MIN, minutes: 0.7, answers: 2, correct: 1 })
    expect(JSON.stringify(page.body)).not.toMatch(/dok|wrongWords/)
    expect(page.body.data.data.words).toBeUndefined()
  })
})
