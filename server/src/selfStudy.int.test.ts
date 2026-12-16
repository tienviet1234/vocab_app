/**
 * "Em tự học" end to end (đợt 13 bước 5): a student's own goals worked out from the answers, work
 * handed in without being asked, the teacher's look at both — and that neither gives ⭐, boxes,
 * reminders or homework counts, nor can be changed afterwards.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { Types } from 'mongoose'
import request from 'supertest'
import type { Express } from 'express'
import { bearer, createClass, signUpStudent, signUpTeacher, startTestApp } from './testing/testApp.js'
import { ActivityLog } from './models/ActivityLog.js'
import { Box } from './models/Box.js'
import { SubmissionPhoto } from './models/Homework.js'
import { SelfWork, StudentGoal } from './models/SelfStudy.js'
import { ReviewLog } from './models/Study.js'
import { SELF_WORK_LIMITS } from './utils/promiseRules.js'
import { addDays, dayInZone } from './utils/srsRules.js'

let app: Express
let stop: () => Promise<void>
let teacher = ''
let an = ''
let anId = ''
let binh = ''
let binhId = ''
let classId = ''
const TODAY = dayInZone(new Date())
const WORDS = ['cat', 'dog', 'run', 'happy', 'sun', 'tree', 'bird']
const ids: Record<string, string> = {}
let n = 0
const newId = () => `self-${Date.now().toString(36)}-${n++}`
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1])
const SMALL = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 9, 9])
const b64 = (b: Buffer) => b.toString('base64')

const api = {
  get: (token: string, path: string) => request(app).get(`/api${path}`).set(bearer(token)),
  post: (token: string, path: string, body: object) => request(app).post(`/api${path}`).set(bearer(token)).send(body),
  patch: (token: string, path: string, body: object) => request(app).patch(`/api${path}`).set(bearer(token)).send(body),
  put: (token: string, path: string, body: object) => request(app).put(`/api${path}`).set(bearer(token)).send(body),
}
const review = (token: string, word: string, mode: string, correct = true) =>
  api.post(token, '/reviews', { answerId: newId(), wordId: ids[word], mode, correct, msSpent: 900 })
const setGoal = (token: string, body: object) => api.post(token, `/classes/${classId}/goals`, { clientId: newId(), ...body })
const handIn = (token: string, body: object) => api.post(token, `/classes/${classId}/self-works`, { clientId: newId(), ...body })

beforeAll(async () => {
  ({ app, stop } = await startTestApp())
  teacher = (await signUpTeacher(app, 'lan@a.vn')).accessToken
  const cls = await createClass(app, teacher, 'Lớp 4B')
  classId = cls.id
  const a = await signUpStudent(app, cls.joinCode, 'an.le', 'Lê An')
  an = a.accessToken; anId = a.user.id
  const b = await signUpStudent(app, cls.joinCode, 'binh.tran', 'Trần Bình')
  binh = b.accessToken; binhId = b.user.id
  const res = await api.post(teacher, '/vocab-words', { classId, date: TODAY, scope: 'class', kind: 'lesson', items: WORDS.map((word) => ({ word, meaning: `nghĩa ${word}` })) })
  for (const w of res.body.data.added) ids[w.word] = w.id
  await Promise.all([StudentGoal.init(), SelfWork.init()])
}, 120_000)
afterAll(async () => { await stop() })

describe('a daily goal', () => {
  it('is refused when it cannot be kept or lies in the past; nothing is saved', async () => {
    const tooMany = await setGoal(an, { kind: 'dailyWords', from: TODAY, to: TODAY, perDay: 10 })
    expect([tooMany.status, tooMany.body.message]).toEqual([400, 'Lớp mới có 7 từ. Em chọn số từ nhỏ hơn nhé.'])
    expect((await setGoal(an, { kind: 'dailyWords', from: addDays(TODAY, -1), to: TODAY, perDay: 5 })).status).toBe(400)
    expect((await setGoal(an, { kind: 'dailyWords', from: TODAY, to: '2026-02-31', perDay: 5 })).status).toBe(400)
    expect(await StudentGoal.countDocuments()).toBe(0)
  })
  it('the same tap sent twice (and at once) is one goal', async () => {
    const body = { clientId: newId(), kind: 'dailyWords', from: TODAY, to: addDays(TODAY, 2), perDay: 5 }
    const sent = await Promise.all([1, 2, 3].map(() => api.post(an, `/classes/${classId}/goals`, body)))
    // One is created; the others find it (200), were too late (201) or meet it as an overlapping goal (400).
    expect(sent.some((r) => r.status === 201)).toBe(true)
    expect(await StudentGoal.countDocuments({ studentId: anId })).toBe(1)
    expect((await api.post(an, `/classes/${classId}/goals`, body)).status).toBe(200)
  })
  it('today is kept once 5 DIFFERENT words were answered right — repeats and mistakes do not count', async () => {
    for (const w of ['cat', 'cat', 'cat', 'dog', 'run', 'happy']) await review(an, w, 'typing')
    await review(an, 'sun', 'typing', false)
    let g = (await api.get(an, `/classes/${classId}/goals`)).body.data
    expect(g.goals[0]).toMatchObject({ name: 'Mỗi ngày ôn 5 từ', state: 'running', kept: 0, settled: 0 })
    expect(g.goals[0].days.map((d: { count: number; mark: string }) => [d.count, d.mark])).toEqual([[4, 'today'], [0, 'future'], [0, 'future']])
    expect(g).toMatchObject({ streak: 0, today: TODAY, words: 7 })
    await review(an, 'sun', 'typing')
    g = (await api.get(an, `/classes/${classId}/goals`)).body.data
    expect(g.goals[0].days[0]).toMatchObject({ count: 5, mark: 'kept' })
    expect(g.streak).toBe(1)
  })
  it('the teacher sees it, another student does not', async () => {
    const t = (await api.get(teacher, `/classes/${classId}/goals`)).body.data
    expect(t.students).toHaveLength(1)
    expect(t.students[0]).toMatchObject({ studentId: anId, name: 'Lê An', streak: 1, kept: 1 })
    expect((await api.get(binh, `/classes/${classId}/goals`)).body.data.goals).toEqual([])
  })
  it('past days: an answer saved offline counts for the day it was given; days in a row', async () => {
    const day = (k: number) => addDays(TODAY, -k)
    await StudentGoal.create({ clientId: newId(), classId, studentId: binhId, kind: 'dailyWords', from: day(4), to: day(1), perDay: 5, wordIds: [], createdOn: day(4) })
    const answer = (word: string, given: string, received: string) => ({
      answerId: newId(), studentId: binhId, classId, wordId: ids[word], lessonDate: TODAY, day: received, mode: 'typing', correct: true, msSpent: 900, boxAfter: 1, word, meaning: '',
      answeredAt: new Date(`${given}T20:00:00+07:00`), createdAt: new Date(`${received}T20:05:00+07:00`),
    })
    const five = WORDS.slice(0, 5)
    await ReviewLog.insertMany([
      ...five.map((w) => answer(w, day(4), day(4))),
      // day(3): only 3 words — missed. day(2): learned offline, sent the day after. day(1): kept.
      ...five.slice(0, 3).map((w) => answer(w, day(3), day(3))),
      ...five.map((w) => answer(w, day(2), day(1))),
      ...five.map((w) => answer(w, day(1), day(1))),
    ])
    const g = (await api.get(binh, `/classes/${classId}/goals`)).body.data
    expect(g.goals[0].days.map((d: { mark: string }) => d.mark)).toEqual(['kept', 'missed', 'kept', 'kept'])
    expect(g).toMatchObject({ streak: 2, kept: 3, settled: 4 })
    // Near midnight the day is Vietnam's, not UTC's.
    const { loadGoals } = await import('./services/studentGoals.js')
    expect((await loadGoals(classId, [binhId], new Date(`${TODAY}T00:30:00+07:00`))).get(binhId)).toMatchObject({ streak: 2 })
  })
})

describe('a listening goal', () => {
  it('counts only right LISTENING answers given after the promise; a word added later changes nothing', async () => {
    for (const w of WORDS) await review(an, w, 'listenType')
    const r = await setGoal(an, { kind: 'listenDay', lessonDate: TODAY, to: addDays(TODAY, 3) })
    expect(r.status).toBe(201)
    const mine = async () => (await api.get(an, `/classes/${classId}/goals`)).body.data.goals.find((g: { kind: string }) => g.kind === 'listenDay')
    expect((await mine()).progress).toEqual({ done: 0, total: 7, doneOn: null })
    for (const w of WORDS.slice(0, 6)) await review(an, w, 'listenChoose')
    await review(an, 'bird', 'typing')
    expect((await mine()).progress).toMatchObject({ done: 6, total: 7 })
    const late = await api.post(teacher, '/vocab-words', { classId, date: TODAY, scope: 'class', kind: 'lesson', items: [{ word: 'moon', meaning: 'mặt trăng' }] })
    ids.moon = late.body.data.added[0].id
    await review(an, 'bird', 'listenType')
    expect(await mine()).toMatchObject({ state: 'ended', kept: 1, progress: { done: 7, total: 7, doneOn: TODAY } })
  })
})

describe('stopping', () => {
  it('made by mistake: stopped the same day, it disappears from the class but stays in the record and the log', async () => {
    const r = await setGoal(binh, { kind: 'dailyWords', from: TODAY, to: addDays(TODAY, 30), perDay: 5 })
    const id = r.body.data.goals[0].id
    expect((await api.patch(an, `/goals/${id}`, { stopped: true })).status).toBe(404)
    const done = await api.patch(binh, `/goals/${id}`, { stopped: true })
    expect(done.body.data.goals.map((g: { id: string }) => g.id)).not.toContain(id)
    await api.patch(binh, `/goals/${id}`, { stopped: true })
    expect(await ActivityLog.countDocuments({ action: 'goal.stop', studentId: binhId })).toBe(1)
    const record = (await api.get(teacher, `/classes/${classId}/students/${binhId}/record?days=7`)).body.data
    expect(record.promise.goals.map((g: { state: string }) => g.state)).toEqual(['cancelled', 'ended'])
    expect(record.promise).toMatchObject({ streak: 2, kept: 3, settled: 4 })
  })
  it('a goal that is over cannot be stopped (its missed days stay)', async () => {
    const old = await StudentGoal.findOne({ studentId: binhId, to: addDays(TODAY, -1) }).lean()
    expect((await api.patch(binh, `/goals/${old!._id}`, { stopped: true })).status).toBe(409)
  })
})

describe('work handed in without being asked', () => {
  let workId = ''
  it('needs a name and something in it', async () => {
    expect((await handIn(an, { title: ' ', text: 'x' })).body.message).toMatch(/tên bài/)
    expect((await handIn(an, { title: 'Vở', text: ' ' })).body.message).toMatch(/chụp ảnh/)
    expect((await handIn(an, { title: 'Vở', photos: [{ data: b64(Buffer.from('not a picture')) }] })).status).toBe(400)
    expect([await SelfWork.countDocuments(), await SubmissionPhoto.countDocuments()]).toEqual([0, 0])
  })
  it('sent twice at once (weak signal): one hand-in, one set of photos', async () => {
    const body = { clientId: newId(), title: 'Vở bài tập trang 12', text: 'Con làm thêm ạ', photos: [{ data: b64(JPEG), evidence: b64(SMALL) }, { data: b64(JPEG) }] }
    const sent = await Promise.all([1, 2, 3].map(() => api.post(an, `/classes/${classId}/self-works`, body)))
    expect(sent.every((r) => r.status === 200 || r.status === 201)).toBe(true)
    expect(new Set(sent.map((r) => r.body.data.id)).size).toBe(1)
    workId = sent[0].body.data.id
    expect([await SelfWork.countDocuments(), await SubmissionPhoto.countDocuments()]).toEqual([1, 2])
    expect(await ActivityLog.countDocuments({ action: 'selfWork.handIn' })).toBe(1)
    const photo = await request(app).get(sent[0].body.data.photos[0].url)
    expect([photo.status, photo.headers['content-type']]).toEqual([200, 'image/jpeg'])
  })
  it('three full photos with their copies fit in one request', async () => {
    const full = Buffer.concat([JPEG, Buffer.alloc(300 * 1024 - JPEG.length)])
    const copy = Buffer.concat([SMALL, Buffer.alloc(60 * 1024 - SMALL.length)])
    const r = await handIn(binh, { title: 'Ba ảnh', photos: [1, 2, 3].map(() => ({ data: b64(full), evidence: b64(copy) })) })
    expect(r.status).toBe(201)
    expect(r.body.data.photos).toHaveLength(3)
  })
  it('the teacher sees who and what; a student sees only their own', async () => {
    const t = (await api.get(teacher, `/classes/${classId}/self-works`)).body.data.items
    expect(t.map((w: { studentName: string }) => w.studentName).sort()).toEqual(['Lê An', 'Trần Bình'])
    expect((await api.get(binh, `/classes/${classId}/self-works`)).body.data.items.map((w: { title: string }) => w.title)).toEqual(['Ba ảnh'])
  })
  it('the teacher only looks, then scores: the student sees it, the earlier review is kept', async () => {
    const seen = await api.put(teacher, `/self-works/${workId}/review`, { score: null, comment: '' })
    expect(seen.body.data).toMatchObject({ score: null, comment: '' })
    expect(seen.body.data.reviewedAt).toBeTruthy()
    expect((await api.put(teacher, `/self-works/${workId}/review`, { score: 10.3, comment: '' })).status).toBe(400)
    await api.put(teacher, `/self-works/${workId}/review`, { score: 9, comment: ' Chăm quá! ' })
    await api.put(teacher, `/self-works/${workId}/review`, { score: 9, comment: 'Chăm quá!' })
    expect((await api.get(an, `/classes/${classId}/self-works`)).body.data.items[0]).toMatchObject({ score: 9, comment: 'Chăm quá!' })
    expect((await SelfWork.findById(workId).lean())!.reviewHistory).toHaveLength(1)
    expect(await ActivityLog.countDocuments({ action: 'selfWork.review' })).toBe(2)
    // Waiting ones come first for the teacher.
    expect((await api.get(teacher, `/classes/${classId}/self-works`)).body.data.items.map((w: { studentName: string }) => w.studentName)).toEqual(['Trần Bình', 'Lê An'])
    const record = (await api.get(teacher, `/classes/${classId}/students/${anId}/record?days=7`)).body.data
    expect(record.selfWorks[0]).toMatchObject({ title: 'Vở bài tập trang 12', photos: 2, score: 9, reviewHistory: [{ score: null, comment: '' }] })
  })
  it(`at most ${SELF_WORK_LIMITS.perDay} a day`, async () => {
    for (let i = 0; i < SELF_WORK_LIMITS.perDay - 1; i++) expect((await handIn(an, { title: `Bài ${i}`, text: 'I like cats.' })).status).toBe(201)
    expect((await handIn(an, { title: 'Nữa', text: 'x' })).body.message).toMatch(/Mai nộp tiếp/)
  })
})

describe('kept apart from homework', () => {
  it('no ⭐, no box, no homework anywhere because of goals and self-made hand-ins', async () => {
    const before = (await api.get(binh, '/me/points')).body.data
    const boxes = await Box.countDocuments({ studentId: binhId })
    expect((await setGoal(binh, { kind: 'listenDay', lessonDate: TODAY, to: TODAY })).status).toBe(201)
    expect((await handIn(binh, { title: 'Thêm', text: 'I can run.' })).status).toBe(201)
    const after = (await api.get(binh, '/me/points')).body.data
    expect([after.total, after.todayPoints]).toEqual([before.total, before.todayPoints])
    expect(await Box.countDocuments({ studentId: binhId })).toBe(boxes)
    expect((await api.get(binh, '/me/homework')).body.data).toEqual([])
    expect((await api.get(teacher, `/classes/${classId}/homework-followups`)).body.data.students).toEqual([])
  })
  it('their photos never take homework\'s room, and have their own limit', async () => {
    const cid = new Types.ObjectId(classId)
    const fake = await SubmissionPhoto.insertMany(Array.from({ length: SELF_WORK_LIMITS.photosPerClass }, () => ({
      submissionId: new Types.ObjectId(), owner: 'self', classId: cid, studentId: anId, mime: 'image/jpeg', data: JPEG, size: JPEG.length,
    })))
    expect((await handIn(binh, { title: 'Ảnh', photos: [{ data: b64(JPEG) }] })).body.code).toBe('PHOTO_LIMIT')
    expect(await SubmissionPhoto.countDocuments({ classId: cid, shrunkAt: null, owner: { $ne: 'self' } })).toBe(0)
    await SubmissionPhoto.deleteMany({ _id: { $in: fake.map((f) => f._id) } })
  })
  it('photos: small copies after 60 days, gone after 180 — also when the teacher never looked; the work stays', async () => {
    // Loaded here: it reads the settings, which startTestApp fills in first.
    const { applyPhotoRetention } = await import('./services/homeworkJobs.js')
    const days = (k: number) => new Date(Date.now() + k * 86_400_000)
    const waiting = await SelfWork.findOne({ title: 'Ba ảnh' }).lean()
    expect(waiting!.reviewedAt).toBeNull()
    expect(await applyPhotoRetention(days(59))).toEqual({ shrunk: 0, deleted: 0 })
    // Bình's 3 photos and An's first one have a copy; An's second has none and stays full size.
    expect(await applyPhotoRetention(days(61))).toEqual({ shrunk: 4, deleted: 0 })
    expect((await applyPhotoRetention(days(181))).deleted).toBe(5)
    const gone = (await api.get(binh, `/classes/${classId}/self-works`)).body.data.items.find((w: { title: string }) => w.title === 'Ba ảnh')
    expect(gone).toMatchObject({ photos: [] })
    expect(gone.photosDeletedAt).toBeTruthy()
  })
})
