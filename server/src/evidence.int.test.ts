/**
 * Evidence kept 180 days (owner 13/12): every answer keeps the word as answered, what was typed
 * and when; speed rounds keep every answer; hand-ins keep every "Nộp bài" and every replaced
 * grade; photos keep a small copy after the full one goes; teacher actions are logged.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import request from 'supertest'
import type { Express } from 'express'
import mongoose from 'mongoose'
import { bearer, createClass, signUpStudent, signUpTeacher, startTestApp } from './testing/testApp.js'
import { ReviewLog } from './models/Study.js'
import { SpeedRound } from './models/SpeedRound.js'
import { Submission, SubmissionPhoto } from './models/Homework.js'
import { ActivityLog } from './models/ActivityLog.js'
import { dayInZone } from './utils/srsRules.js'
import { EVIDENCE_KEEP_DAYS } from './utils/evidenceRules.js'

let app: Express
let stop: () => Promise<void>
let teacher = ''
let an = ''
let anId = ''
let binhId = ''
let classId = ''
const TODAY = dayInZone(new Date())
const ids: Record<string, string> = {}
let n = 0
const newId = () => `ev-${Date.now().toString(36)}-${n++}`
const inHours = (h: number) => new Date(Date.now() + h * 3600_000).toISOString()
const DAY = 86400_000
const FULL = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1]), Buffer.alloc(2000, 7)])
const SMALL = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 2, 9, 9])

beforeAll(async () => {
  ({ app, stop } = await startTestApp())
  teacher = (await signUpTeacher(app, 'ev@a.vn')).accessToken
  const cls = await createClass(app, teacher, 'Lớp 5E')
  classId = cls.id
  const a = await signUpStudent(app, cls.joinCode, 'an.ev', 'Lê An')
  an = a.accessToken; anId = a.user.id
  binhId = (await signUpStudent(app, cls.joinCode, 'binh.ev', 'Trần Bình')).user.id
  const res = await request(app).post('/api/vocab-words').set(bearer(teacher)).send({
    classId, date: TODAY, scope: 'class', kind: 'lesson', items: [{ word: 'apple', meaning: 'quả táo' }, { word: 'dog', meaning: 'con chó' }],
  })
  for (const w of res.body.data.added) ids[w.word] = w.id
}, 120_000)
afterAll(async () => { await stop() })

const log = async (filter: Record<string, unknown> = {}) => ActivityLog.find({ classId, ...filter }).sort({ createdAt: 1 }).lean()

describe('every answer keeps the word as answered, what was typed and when', () => {
  it('an answer saved offline 2 hours ago keeps its real time; a wrong device clock is not trusted', async () => {
    const twoHoursAgo = Date.now() - 2 * 3600_000
    const r = await request(app).post('/api/reviews').set(bearer(an)).send({
      answerId: newId(), wordId: ids.apple, mode: 'typing', correct: false, msSpent: 4200, given: '  aple ', answeredAt: twoHoursAgo,
    })
    expect(r.status).toBe(201)
    await request(app).post('/api/reviews').set(bearer(an)).send({
      answerId: newId(), wordId: ids.dog, mode: 'wordToMeaning', correct: true, msSpent: 1500, given: 'con chó', answeredAt: Date.now() + 3600_000,
    })
    const logs = await ReviewLog.find({ studentId: anId }).sort({ createdAt: 1 }).lean()
    expect(logs[0]).toMatchObject({ word: 'apple', meaning: 'quả táo', given: 'aple', correct: false })
    expect(logs[0].answeredAt!.getTime()).toBe(twoHoursAgo)
    expect(logs[1]).toMatchObject({ word: 'dog', meaning: 'con chó', given: 'con chó', answeredAt: null })
  })
  it('an app opened before 13/12 (no given / time) is still accepted', async () => {
    const r = await request(app).post('/api/reviews').set(bearer(an)).send({ answerId: newId(), wordId: ids.dog, mode: 'selfGrade', correct: true, msSpent: 900 })
    expect(r.status).toBe(201)
    expect(await ReviewLog.findOne({ studentId: anId, mode: 'selfGrade' }).lean()).toMatchObject({ given: '', answeredAt: null, word: 'dog' })
  })
  it('the teacher changes the meaning, then deletes the word: the answers still read "apple — quả táo", the log keeps both', async () => {
    expect((await request(app).put(`/api/vocab-words/${ids.apple}`).set(bearer(teacher)).send({ meaning: 'táo' })).status).toBe(200)
    expect((await request(app).delete(`/api/vocab-words/${ids.apple}`).set(bearer(teacher))).status).toBe(200)
    expect(await ReviewLog.findOne({ wordId: ids.apple }).lean()).toMatchObject({ word: 'apple', meaning: 'quả táo', given: 'aple' })
    const lines = await log({ action: { $in: ['vocab.update', 'vocab.delete'] } })
    expect(lines.map((l) => l.action)).toEqual(['vocab.update', 'vocab.delete'])
    expect(lines[0].details).toMatchObject({ word: 'apple', changes: { meaning: { from: 'quả táo', to: 'táo' } } })
    expect(lines[1].details).toMatchObject({ word: 'apple', meaning: 'táo', date: TODAY, scope: 'class' })
  })
  it('a speed round keeps every answer as graded by the server', async () => {
    const playedAt = Date.now() - 60_000
    const r = await request(app).post('/api/speed-rounds').set(bearer(an)).send({
      answerId: newId(), classId, msPlayed: 60000, playedAt,
      answers: [{ wordId: ids.dog, kind: 'wordToMeaning', picked: 'con chó' }, { wordId: ids.dog, kind: 'meaningToWord', picked: 'dok' }],
    })
    expect(r.status).toBe(201)
    const round = await SpeedRound.findOne({ studentId: anId }).lean()
    expect(round!.items).toEqual([
      { word: 'dog', meaning: 'con chó', kind: 'wordToMeaning', picked: 'con chó', correct: true },
      { word: 'dog', meaning: 'con chó', kind: 'meaningToWord', picked: 'dok', correct: false },
    ])
    expect(round!.playedAt!.getTime()).toBe(playedAt)
  })
})

describe('hand-ins and grades', () => {
  const hw: Record<string, string> = {}
  it('teacher gives two pieces; the log has what was given', async () => {
    const r = await request(app).post(`/api/classes/${classId}/assignments`).set(bearer(teacher)).send({
      date: TODAY, dueAt: inHours(30), items: [{ kind: 'photo', instructions: 'Bài 1 trang 5' }, { kind: 'sentences', instructions: 'Viết 2 câu' }],
    })
    expect(r.status).toBe(201)
    for (const a of r.body.data as { id: string; kind: string }[]) hw[a.kind] = a.id
    const [line] = await log({ action: 'assignment.create' })
    expect((line.details as { items: { kind: string }[] }).items.map((i) => i.kind)).toEqual(['photo', 'sentences'])
  })
  it('changing only the due time logs just that change; saving the same again logs nothing', async () => {
    const due = inHours(48)
    await request(app).put(`/api/assignments/${hw.sentences}`).set(bearer(teacher)).send({ dueAt: due, instructions: 'Viết 2 câu' })
    await request(app).put(`/api/assignments/${hw.sentences}`).set(bearer(teacher)).send({ dueAt: due })
    const lines = await log({ action: 'assignment.update' })
    expect(lines).toHaveLength(1)
    expect(Object.keys((lines[0].details as { changes: object }).changes)).toEqual(['dueAt'])
  })
  it('every press of "Nộp bài" is kept — handing in a changed text does not erase the first one', async () => {
    await request(app).put(`/api/assignments/${hw.sentences}/submission`).set(bearer(an)).send({ text: 'I has a dog.' })
    await request(app).put(`/api/assignments/${hw.sentences}/submission`).set(bearer(an)).send({ text: 'I have a dog.' })
    const sub = await Submission.findOne({ assignmentId: hw.sentences, studentId: anId }).lean()
    expect(sub!.text).toBe('I have a dog.')
    expect(sub!.handIns!.map((h) => h.text)).toEqual(['I has a dog.', 'I have a dog.'])
    const lines = await log({ action: 'submission.handIn' })
    expect(lines.map((l) => (l.details as { again: boolean }).again)).toEqual([false, true])
    expect(lines.every((l) => l.actorRole === 'student' && String(l.studentId) === anId)).toBe(true)
  })
  it('a changed grade keeps the one it replaced; the same grade again changes nothing', async () => {
    const sub = await Submission.findOne({ assignmentId: hw.sentences, studentId: anId }).lean()
    const grade = (score: number, comment: string) => request(app).put(`/api/submissions/${sub!._id}/grade`).set(bearer(teacher)).send({ score, comment })
    await grade(7, 'Sai "has"')
    await grade(7, 'Sai "has"')
    await grade(9, 'Đã sửa đúng')
    const after = await Submission.findById(sub!._id).lean()
    expect(after).toMatchObject({ score: 9, comment: 'Đã sửa đúng' })
    expect(after!.gradeHistory!.map((g) => [g.score, g.comment])).toEqual([[7, 'Sai "has"']])
    const lines = await log({ action: 'submission.grade' })
    expect(lines.map((l) => l.details)).toMatchObject([
      { from: null, to: { score: 7 } },
      { from: { score: 7, comment: 'Sai "has"' }, to: { score: 9, comment: 'Đã sửa đúng' } },
    ])
    // The teacher's list shows both histories.
    const list = await request(app).get(`/api/assignments/${hw.sentences}/submissions`).set(bearer(teacher))
    expect(list.body.data.submissions[0].handIns).toHaveLength(2)
    expect(list.body.data.submissions[0].gradeHistory).toMatchObject([{ score: 7 }])
  })
  it('a photo with its evidence copy: full for 60 days after grading, then the small copy, gone after 180 days', async () => {
    // Imported here: these read the environment that startTestApp sets.
    const { applyPhotoRetention } = await import('./services/homeworkJobs.js')
    const up = await request(app).post(`/api/assignments/${hw.photo}/submission-photos`).set(bearer(an))
      .send({ data: FULL.toString('base64'), evidence: SMALL.toString('base64') })
    expect(up.status).toBe(201)
    const bad = await request(app).post(`/api/assignments/${hw.photo}/submission-photos`).set(bearer(an))
      .send({ data: FULL.toString('base64'), evidence: Buffer.from('<svg/>').toString('base64') })
    expect(bad.status).toBe(400)
    await request(app).put(`/api/assignments/${hw.photo}/submission`).set(bearer(an)).send({})
    const sub = await Submission.findOne({ assignmentId: hw.photo, studentId: anId }).lean()
    await request(app).put(`/api/submissions/${sub!._id}/grade`).set(bearer(teacher)).send({ score: 8 })
    expect(await applyPhotoRetention(new Date(Date.now() + 59 * DAY))).toEqual({ shrunk: 0, deleted: 0 })
    expect(await applyPhotoRetention(new Date(Date.now() + 61 * DAY))).toEqual({ shrunk: 1, deleted: 0 })
    const photo = await SubmissionPhoto.findOne({ submissionId: sub!._id }).lean()
    expect(photo).toMatchObject({ size: SMALL.length, evidence: null })
    expect(Buffer.from((photo!.data as unknown as { buffer: Uint8Array }).buffer ?? photo!.data).equals(SMALL)).toBe(true)
    expect(photo!.shrunkAt).not.toBeNull()
    // Still readable by the teacher (same address).
    const url = (await request(app).get(`/api/assignments/${hw.photo}/submissions`).set(bearer(teacher))).body.data.submissions[0].photos[0].url as string
    const img = await request(app).get(url.replace(/^\/api/, '/api'))
    expect(img.status).toBe(200)
    expect(Number(img.headers['content-length'])).toBe(SMALL.length)
    expect(await applyPhotoRetention(new Date(Date.now() + 61 * DAY))).toEqual({ shrunk: 0, deleted: 0 }) // done once
    expect(await applyPhotoRetention(new Date(Date.now() + 181 * DAY))).toEqual({ shrunk: 0, deleted: 1 })
    expect(await Submission.findById(sub!._id).lean()).toMatchObject({ score: 8, photoIds: [] })
  })
})

describe("the teacher's actions log", () => {
  it('password reset (never the password), removed student (name kept), sign-ups', async () => {
    await request(app).put(`/api/classes/${classId}/students/${binhId}/password`).set(bearer(teacher)).send({ password: 'mat-khau-moi-1' })
    await request(app).delete(`/api/classes/${classId}/students/${binhId}`).set(bearer(teacher))
    const reset = (await log({ action: 'class.resetPassword' }))[0]
    expect(JSON.stringify(reset)).not.toMatch(/mat-khau-moi-1/)
    expect(String(reset.studentId)).toBe(binhId)
    expect((await log({ action: 'class.removeStudent' }))[0].details).toMatchObject({ name: 'Trần Bình', username: 'binh.ev' })
    expect((await log({ action: 'family.signUp' })).map((l) => String(l.studentId))).toEqual([anId, binhId])
  })
  it('GET activity-logs: newest first, one student, page by page, with names and labels', async () => {
    const all = await request(app).get(`/api/classes/${classId}/activity-logs`).set(bearer(teacher))
    expect(all.status).toBe(200)
    const items = all.body.data.items as { at: string; action: string; label: string; actorName: string; studentName: string | null }[]
    expect(all.body.data.keepDays).toBe(EVIDENCE_KEEP_DAYS)
    expect(items[0].action).toBe('class.removeStudent')
    expect(items[0]).toMatchObject({ label: 'Xóa em khỏi lớp', actorName: 'Cô Lan', studentName: 'Trần Bình' })
    expect(items.at(-1)!.action).toBe('class.create')
    for (let i = 1; i < items.length; i++) expect(items[i - 1].at >= items[i].at).toBe(true)
    const an1 = await request(app).get(`/api/classes/${classId}/activity-logs?studentId=${anId}`).set(bearer(teacher))
    expect((an1.body.data.items as { studentName: string }[]).every((l) => l.studentName === 'Lê An')).toBe(true)
    const page1 = await request(app).get(`/api/classes/${classId}/activity-logs?limit=3`).set(bearer(teacher))
    expect(page1.body.data.items).toHaveLength(3)
    expect(page1.body.data.more).toBe(true)
    const page2 = await request(app).get(`/api/classes/${classId}/activity-logs?limit=3&before=${encodeURIComponent(page1.body.data.items[2].at)}`).set(bearer(teacher))
    expect(page2.body.data.items[0].at < page1.body.data.items[2].at).toBe(true)
  })
  it('kept 180 days, then removed by the database itself', async () => {
    const ttl = (await ActivityLog.collection.indexes()).find((i) => JSON.stringify(i.key) === '{"createdAt":1}')
    expect(ttl?.expireAfterSeconds).toBe(EVIDENCE_KEEP_DAYS * 86400)
  })
  it('reminder records made at 60 days by an older server are moved to 180 days', async () => {
    const { syncTtlIndexes } = await import('./config/db.js')
    const col = mongoose.connection.db!.collection('reminderlogs')
    await col.insertOne({ x: 1 })
    await col.dropIndex('createdAt_1').catch(() => undefined)
    await col.createIndex({ createdAt: 1 }, { expireAfterSeconds: 60 * 86400 })
    expect(await syncTtlIndexes()).toEqual(['reminderlogs'])
    const index = (await col.indexes()).find((i) => i.name === 'createdAt_1')
    expect(index?.expireAfterSeconds).toBe(EVIDENCE_KEEP_DAYS * 86400)
    expect(await syncTtlIndexes()).toEqual([])
  })
})
