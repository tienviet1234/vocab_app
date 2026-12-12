/**
 * "Bài nhiều phần" (owner 12/12) end to end: several pieces given as ONE assignment — the
 * student sees one, it is done only when every part is, +20 ⭐ once, one score (its handed-in
 * part), one reminder, one line for the teacher's follow-ups and the parent report; the due
 * time / name / deletion are the whole set's.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import request from 'supertest'
import type { Express } from 'express'
import { bearer, createClass, signUpStudent, signUpTeacher, startTestApp } from './testing/testApp.js'
import { Assignment, Submission } from './models/Homework.js'
import { dayInZone } from './utils/srsRules.js'

let app: Express
let stop: () => Promise<void>
let teacher = ''
let otherTeacher = ''
let an = ''
let anId = ''
let binh = ''
let binhId = ''
let classId = ''
const TODAY = dayInZone(new Date())
const ids: Record<string, string> = {}
const MEANING: Record<string, string> = { cat: 'con mèo', dog: 'con chó', run: 'chạy' }
let n = 0
const newId = () => `set-${Date.now().toString(36)}-${n++}`
const inHours = (h: number) => new Date(Date.now() + h * 3600_000).toISOString()
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1])

beforeAll(async () => {
  ({ app, stop } = await startTestApp())
  teacher = (await signUpTeacher(app, 'mai@a.vn')).accessToken
  otherTeacher = (await signUpTeacher(app, 'cuc@a.vn')).accessToken
  const cls = await createClass(app, teacher, 'Lớp 3C')
  classId = cls.id
  const a = await signUpStudent(app, cls.joinCode, 'an.set', 'Lê An')
  an = a.accessToken; anId = a.user.id
  const b = await signUpStudent(app, cls.joinCode, 'binh.set', 'Trần Bình')
  binh = b.accessToken; binhId = b.user.id
  const res = await request(app).post('/api/vocab-words').set(bearer(teacher)).send({
    classId, date: TODAY, scope: 'class', kind: 'lesson', items: Object.entries(MEANING).map(([word, meaning]) => ({ word, meaning })),
  })
  for (const w of res.body.data.added) ids[w.word] = w.id
}, 120_000)
afterAll(async () => { await stop() })

const give = (token: string, items: Record<string, unknown>[], extra: Record<string, unknown> = {}) =>
  request(app).post(`/api/classes/${classId}/assignments`).set(bearer(token)).send({ date: TODAY, dueAt: inHours(30), items, ...extra })
const mine = async (token: string) => (await request(app).get('/api/me/homework').set(bearer(token))).body.data as { id: string; kind: string; setId: string | null; setTitle: string; status: { state: string } }[]
const todayPoints = async (token: string) => (await request(app).get('/api/me/points').set(bearer(token))).body.data.todayPoints as number
const part: Record<string, string> = {}
let setId = ''

describe('giving one assignment in several parts', () => {
  it('learn the words + a workbook photo, one name, one due time', async () => {
    const r = await give(teacher, [{ kind: 'learnDay' }, { kind: 'photo', instructions: 'Bài 3 trang 12.' }], { set: { title: '  Ôn Unit 3 ' } })
    expect(r.status).toBe(201)
    const out = r.body.data as { id: string; kind: string; setId: string; setTitle: string; dueAt: string }[]
    expect(out.map((a) => a.kind)).toEqual(['learnDay', 'photo'])
    expect(new Set(out.map((a) => a.setId)).size).toBe(1)
    expect(out[0].setId).toBeTruthy()
    expect(out.every((a) => a.setTitle === 'Ôn Unit 3' && a.dueAt === out[0].dueAt)).toBe(true)
    setId = out[0].setId
    for (const a of out) part[a.kind] = a.id
  })
  it('refused, nothing given: one part only, two handed-in parts, another teacher', async () => {
    const before = await Assignment.countDocuments({ classId })
    expect((await give(teacher, [{ kind: 'photo', instructions: 'x' }], { set: {} })).body.message).toMatch(/ít nhất 2 phần/)
    const two = await give(teacher, [{ kind: 'speed' }, { kind: 'photo', instructions: 'x' }, { kind: 'sentences', instructions: 'y' }], { set: {} })
    expect(two.status).toBe(400)
    expect(two.body.message).toMatch(/chỉ có 1 phần nộp bài/)
    expect((await give(teacher, [{ kind: 'speed' }, { kind: 'sentences', instructions: ' ' }], { set: {} })).body.message).toMatch(/^Phần 2: ghi đề bài/)
    expect((await give(otherTeacher, [{ kind: 'speed' }, { kind: 'sentences', instructions: 'y' }], { set: {} })).status).toBe(403)
    expect(await Assignment.countDocuments({ classId })).toBe(before)
  })
})

describe('the student', () => {
  it('learning every word does one part: the set stays to do, no +20 ⭐ yet', async () => {
    for (const id of Object.values(ids)) {
      expect((await request(app).post('/api/reviews').set(bearer(an)).send({ answerId: newId(), wordId: id, mode: 'meaningToWord', correct: true, msSpent: 900 })).status).toBe(201)
    }
    const todo = await mine(an)
    // Both parts come, so the card can show which one is left.
    expect(todo.map((a) => `${a.kind}:${a.status.state}`).sort()).toEqual(['learnDay:done', 'photo:missing'])
    expect(todo.every((a) => a.setId === setId)).toBe(true)
    expect(await todayPoints(an)).toBe(3 * 10) // 3 words right the first time, nothing for homework
  })
  it('one reminder for the set, not one per part', async () => {
    const { sendDueReminders } = await import('./services/homeworkJobs.js')
    await request(app).post('/api/push-subscriptions').set(bearer(an)).send({ endpoint: 'https://push.example/an-set', keys: { p256dh: 'k', auth: 'a' } })
    await request(app).post('/api/push-subscriptions').set(bearer(binh)).send({ endpoint: 'https://push.example/binh-set', keys: { p256dh: 'k', auth: 'a' } })
    const sent: { endpoint: string; payload: string }[] = []
    const sender = async (t: { endpoint: string }, payload: string) => { sent.push({ endpoint: t.endpoint, payload }); return 'ok' as const }
    const due = (await Assignment.findById(part.photo).lean())!.dueAt
    const r = await sendDueReminders(new Date(due.getTime() - 23 * 3600_000), sender)
    expect(r).toEqual({ students: 2, sent: 2 })
    // Bình has done nothing (2 parts left), An 1 part: both "1 bài".
    for (const x of sent) expect(JSON.parse(x.payload).body).toMatch(/^📌 Em còn 1 bài sắp hết hạn/)
  })
  it('the hand-in page shows the other parts; handing in the last part finishes the set → +20 ⭐ once', async () => {
    const page = await request(app).get(`/api/assignments/${part.photo}`).set(bearer(an))
    expect(page.body.data.set).toMatchObject({ id: setId, name: 'Ôn Unit 3', status: { state: 'missing', done: 1, total: 2 } })
    expect(page.body.data.set.parts.map((p: { kind: string; status: { state: string } }) => `${p.kind}:${p.status.state}`)).toEqual(['learnDay:done', 'photo:missing'])
    expect((await request(app).post(`/api/assignments/${part.photo}/submission-photos`).set(bearer(an)).send({ data: JPEG.toString('base64') })).status).toBe(201)
    const handed = await request(app).put(`/api/assignments/${part.photo}/submission`).set(bearer(an)).send({})
    expect(handed.status).toBe(200)
    // Every piece of the day (= the set) done on time → the day's box.
    expect(handed.body.data.earnedBoxes.map((b: { reason: string }) => b.reason)).toEqual(['homework'])
    expect(await mine(an)).toEqual([])
    expect(await todayPoints(an)).toBe(3 * 10 + 20)
  })
  it('the teacher gives ONE score — it is the whole set\'s', async () => {
    const sub = await Submission.findOne({ assignmentId: part.photo, studentId: anId }).lean()
    expect((await request(app).put(`/api/submissions/${sub!._id}/grade`).set(bearer(teacher)).send({ score: 9, comment: 'Giỏi lắm!' })).status).toBe(200)
    const page = await request(app).get(`/api/assignments/${part.learnDay}`).set(bearer(an))
    expect(page.body.data.set.status).toMatchObject({ state: 'done', late: false, score: 9, done: 2, total: 2 })
    expect(await todayPoints(an)).toBe(3 * 10 + 20)
    const board = await request(app).get(`/api/classes/${classId}/homework-board`).set(bearer(teacher)).query({ date: TODAY })
    expect(board.body.data.assignments.map((a: { setId: string }) => a.setId)).toEqual([setId, setId])
  })
})

describe('the whole set changes together', () => {
  it('a new due time or name on one part changes every part; a lone piece has no set name', async () => {
    const due = inHours(50)
    expect((await request(app).put(`/api/assignments/${part.photo}`).set(bearer(teacher)).send({ dueAt: due, setTitle: ' Ôn tập Unit 3 ' })).status).toBe(200)
    const parts = await Assignment.find({ setId }).lean()
    expect(parts.map((p) => [p.dueAt.toISOString(), p.setTitle])).toEqual([[due, 'Ôn tập Unit 3'], [due, 'Ôn tập Unit 3']])
    const lone = await give(teacher, [{ kind: 'speed' }])
    expect((await request(app).put(`/api/assignments/${lone.body.data[0].id}`).set(bearer(teacher)).send({ setTitle: 'x' })).status).toBe(400)
    expect((await request(app).put(`/api/assignments/${part.photo}`).set(bearer(otherTeacher)).send({ setTitle: 'x' })).status).toBe(403)
  })
  it('the parent report: one line for the set, one score', async () => {
    const rep = await request(app).get(`/api/classes/${classId}/progress-preview`).set(bearer(teacher)).query({ studentId: anId, days: 7 })
    const items = rep.body.data.homework.items as { name: string; state: string }[]
    expect(items.filter((i) => i.name.startsWith('Ôn tập'))).toEqual([expect.objectContaining({ name: 'Ôn tập Unit 3 (2 phần)', state: 'onTime' })])
    expect(rep.body.data.grades.items).toEqual([{ date: TODAY, name: 'Ôn tập Unit 3', score: 9, comment: 'Giỏi lắm!' }])
  })
  it('deleting a part deletes the set — refused once someone handed in or finished a part', async () => {
    const r = await request(app).delete(`/api/assignments/${part.learnDay}`).set(bearer(teacher))
    expect(r.status).toBe(409)
    expect(r.body.message).toMatch(/bài nhiều phần này/)
    const fresh = await give(teacher, [{ kind: 'listenDay' }, { kind: 'sentences', instructions: 'Viết 2 câu.' }], { set: {} })
    expect(fresh.status).toBe(201)
    expect(fresh.body.data[0].setTitle).toBe('')
    const del = await request(app).delete(`/api/assignments/${fresh.body.data[1].id}`).set(bearer(teacher))
    expect(del.status).toBe(200)
    expect(del.body.data.ids).toHaveLength(2)
    expect(await Assignment.countDocuments({ setId: fresh.body.data[0].setId })).toBe(0)
    expect(await Assignment.countDocuments({ setId })).toBe(2)
  })
  it('past due: Bình is followed up for ONE assignment, named by the set', async () => {
    await Assignment.updateMany({ classId }, { $set: { dueAt: new Date(Date.now() - 3600_000) } })
    const f = await request(app).get(`/api/classes/${classId}/homework-followups`).set(bearer(teacher))
    const b = f.body.data.students.find((s: { studentId: string }) => s.studentId === binhId)
    expect(b.overdue.filter((o: { set: string | null }) => o.set).map((o: { set: string }) => o.set)).toEqual(['Ôn tập Unit 3'])
    expect(f.body.data.students.find((s: { studentId: string }) => s.studentId === anId)?.overdue.some((o: { set: string | null }) => o.set) ?? false).toBe(false)
  })
})
