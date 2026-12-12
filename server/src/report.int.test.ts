/**
 * Parents' progress report (owner 12/12) end to end: the class's teacher previews a child,
 * picks the parts, gets one private link per child; the parent opens it without an account
 * and sees ONLY the chosen parts, frozen at the moment the link was made; links expire and
 * can be taken back.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import request from 'supertest'
import type { Express } from 'express'
import { bearer, createClass, signUpStudent, signUpTeacher, startTestApp } from './testing/testApp.js'
import { ProgressReport } from './models/ProgressReport.js'
import { dayInZone } from './utils/srsRules.js'

let app: Express
let stop: () => Promise<void>
let teacher = ''
let otherTeacher = ''
let an = ''
let anId = ''
let binhId = ''
let chiId = ''
let classId = ''
const TODAY = dayInZone(new Date())
const ids: Record<string, string> = {}
let n = 0
const inHours = (h: number) => new Date(Date.now() + h * 3600_000).toISOString()

beforeAll(async () => {
  ({ app, stop } = await startTestApp())
  teacher = (await signUpTeacher(app, 'lan@a.vn', 'Nguyễn Thị Lan')).accessToken
  otherTeacher = (await signUpTeacher(app, 'hoa@a.vn')).accessToken
  const cls = await createClass(app, teacher, 'Lớp 4B')
  classId = cls.id
  const a = await signUpStudent(app, cls.joinCode, 'an.le', 'Lê Minh An')
  an = a.accessToken; anId = a.user.id
  binhId = (await signUpStudent(app, cls.joinCode, 'binh.tran', 'Trần Bình')).user.id
  const other = await createClass(app, otherTeacher, 'Lớp khác')
  chiId = (await signUpStudent(app, other.joinCode, 'chi.vo', 'Võ Chi')).user.id
  const res = await request(app).post('/api/vocab-words').set(bearer(teacher)).send({
    classId, date: TODAY, scope: 'class', kind: 'lesson', items: [{ word: 'cat', meaning: 'con mèo' }, { word: 'dog', meaning: 'con chó' }],
  })
  for (const w of res.body.data.added) ids[w.word] = w.id
  for (const w of ['cat', 'dog']) {
    await request(app).post('/api/reviews').set(bearer(an)).send({ answerId: `report-answer-${n++}`, wordId: ids[w], mode: 'wordToMeaning', correct: true, msSpent: 900 })
  }
  // A written piece, handed in and graded.
  const hw = await request(app).post(`/api/classes/${classId}/assignments`).set(bearer(teacher)).send({
    date: TODAY, dueAt: inHours(30), items: [{ kind: 'sentences', title: 'Đặt câu', instructions: 'Đặt 2 câu.' }, { kind: 'learnDay' }],
  })
  const sentences = hw.body.data[0].id
  const sub = await request(app).put(`/api/assignments/${sentences}/submission`).set(bearer(an)).send({ text: 'I have a cat.' })
  await request(app).put(`/api/submissions/${sub.body.data.id}/grade`).set(bearer(teacher)).send({ score: 9, comment: 'Chữ đẹp!' })
}, 120_000)
afterAll(async () => { await stop() })

const preview = (token: string, studentId: string, days = 7) =>
  request(app).get(`/api/classes/${classId}/progress-preview`).set(bearer(token)).query({ studentId, days })
const make = (token: string, body: Record<string, unknown>) =>
  request(app).post(`/api/classes/${classId}/progress-reports`).set(bearer(token)).send({ days: 7, sections: ['stars', 'homework'], ...body })
const open = (t: string) => request(app).get(`/api/shared-reports/${t}`)
let linkAn = ''
let reportAnId = ''

describe('the teacher prepares', () => {
  it('preview: every part, with the same numbers as the app', async () => {
    const r = await preview(teacher, anId)
    expect(r.status).toBe(200)
    const d = r.body.data
    expect(d.child.name).toBe('Minh An')
    expect(d.className).toBe('Lớp 4B')
    expect(d.stars.inPeriod).toBeGreaterThan(0)
    expect(d.stars.byDay).toHaveLength(7)
    expect(d.words.total).toBe(2)
    expect(d.homework.items.map((i: { name: string; state: string }) => `${i.name}:${i.state}`).sort()).toEqual(['Học hết từ của buổi:onTime', 'Đặt câu:onTime'])
    expect(d.grades.items).toEqual([{ date: TODAY, name: 'Đặt câu', score: 9, comment: 'Chữ đẹp!' }])
    expect(d.collection.ofTotal).toBeGreaterThan(10)
  })
  it('only the class teacher, only children of the class, only 7 / 14 / 30 days', async () => {
    expect((await preview(otherTeacher, anId)).status).toBe(403)
    expect((await preview(an, anId)).status).toBe(403)
    expect((await preview(teacher, chiId)).status).toBe(400)
    expect((await preview(teacher, anId, 9)).status).toBe(400)
    expect((await make(otherTeacher, { studentIds: [anId] })).status).toBe(403)
    expect((await make(teacher, { studentIds: [anId, chiId] })).body.message).toMatch(/không còn trong lớp/)
    expect((await make(teacher, { studentIds: [anId], sections: ['ranking'] })).status).toBe(400)
    expect((await make(teacher, { studentIds: [anId], sections: [] })).body.message).toMatch(/ít nhất 1 mục/)
  })
  it('one link per child, with the chosen parts and the note', async () => {
    const r = await make(teacher, { studentIds: [anId, binhId], note: 'Tuần này con học chăm ạ.' })
    expect(r.status).toBe(201)
    expect(r.body.data).toHaveLength(2)
    const [x, y] = r.body.data
    expect(x.token).toMatch(/^[A-Za-z0-9_-]{24}$/)
    expect(x.token).not.toBe(y.token)
    expect(x.state).toBe('active')
    linkAn = r.body.data.find((d: { studentId: string }) => d.studentId === anId).token
    reportAnId = r.body.data.find((d: { studentId: string }) => d.studentId === anId).id
  })
})

describe('the parent opens the link (no account)', () => {
  it('sees only what the teacher chose — the rest is not in the reply at all', async () => {
    const r = await open(linkAn)
    expect(r.status).toBe(200)
    expect(r.headers['cache-control']).toBe('no-store')
    expect(r.headers['x-robots-tag']).toMatch(/noindex/)
    const d = r.body.data.data
    expect(Object.keys(d).sort()).toEqual(['child', 'className', 'homework', 'note', 'period', 'stars', 'teacherName'])
    expect(d.note).toBe('Tuần này con học chăm ạ.')
    expect(d.teacherName).toBe('Nguyễn Thị Lan')
    const text = JSON.stringify(r.body)
    for (const hidden of ['Lê Minh An', 'an.le', 'Chữ đẹp', 'Trần Bình', 'mastered', 'rank']) expect(text, hidden).not.toContain(hidden)
  })
  it('a snapshot: work done after the link was made does not change it', async () => {
    const before = (await open(linkAn)).body.data.data.stars.inPeriod
    const added = await request(app).post('/api/vocab-words').set(bearer(teacher)).send({ classId, date: TODAY, scope: 'class', kind: 'lesson', items: [{ word: 'run', meaning: 'chạy' }] })
    await request(app).post('/api/reviews').set(bearer(an)).send({ answerId: `report-answer-${n++}`, wordId: added.body.data.added[0].id, mode: 'wordToMeaning', correct: true, msSpent: 900 })
    expect((await preview(teacher, anId)).body.data.stars.inPeriod).toBeGreaterThan(before) // the app moved on…
    expect((await open(linkAn)).body.data.data.stars.inPeriod).toBe(before) // …the sent page did not
  })
  it('the teacher sees how often it was opened', async () => {
    const list = await request(app).get(`/api/classes/${classId}/progress-reports`).set(bearer(teacher))
    const mine = list.body.data.find((r: { id: string }) => r.id === reportAnId)
    expect(mine.views).toBe(3)
    expect(mine.studentName).toBe('Lê Minh An')
    expect(mine).not.toHaveProperty('data')
    expect((await request(app).get(`/api/classes/${classId}/progress-reports`).set(bearer(otherTeacher))).status).toBe(403)
  })
  it('wrong-looking or unknown links', async () => {
    expect((await open('abc')).status).toBe(400)
    expect((await open('A'.repeat(24))).status).toBe(404)
  })
})

describe('taking a link back, expiry', () => {
  it('only the class teacher can take it back; then it stops at once', async () => {
    expect((await request(app).delete(`/api/progress-reports/${reportAnId}`).set(bearer(otherTeacher))).status).toBe(403)
    expect((await request(app).delete(`/api/progress-reports/${reportAnId}`).set(bearer(an))).status).toBe(403)
    expect((await request(app).delete(`/api/progress-reports/${reportAnId}`).set(bearer(teacher))).status).toBe(200)
    const r = await open(linkAn)
    expect(r.status).toBe(410)
    expect(r.body.code).toBe('REVOKED')
    expect(JSON.stringify(r.body)).not.toContain('Tuần này')
    expect((await request(app).delete(`/api/progress-reports/${reportAnId}`).set(bearer(teacher))).status).toBe(200) // again: still fine
  })
  it('after 7 days it no longer opens', async () => {
    const r = await make(teacher, { studentIds: [binhId], sections: ['words'] })
    expect(new Date(r.body.data[0].expiresAt).getTime() - Date.now()).toBeGreaterThan(6.9 * 24 * 3600_000)
    await ProgressReport.updateOne({ token: r.body.data[0].token }, { $set: { expiresAt: new Date(Date.now() - 1000) } })
    const o = await open(r.body.data[0].token)
    expect(o.status).toBe(410)
    expect(o.body.code).toBe('EXPIRED')
  })
  it('a child who left the class: no new link, an old one still works until it ends', async () => {
    const r = await make(teacher, { studentIds: [binhId], sections: ['stars'] })
    await request(app).delete(`/api/classes/${classId}/students/${binhId}`).set(bearer(teacher))
    expect((await open(r.body.data[0].token)).status).toBe(200)
    expect((await make(teacher, { studentIds: [binhId] })).status).toBe(400)
  })
})
