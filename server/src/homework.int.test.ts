/**
 * Phase 11 end to end: homework per lesson day — automatic kinds worked out from the
 * answers (work done before counts), photo / text hand-ins graded by the teacher, the
 * day's results board, +20 ⭐ on time, reminders (fake push sender), photo clean-up.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import request from 'supertest'
import type { Express } from 'express'
import { bearer, createClass, signUpStudent, signUpTeacher, startTestApp } from './testing/testApp.js'
import { Assignment, PushSubscriptionModel, Submission, SubmissionPhoto } from './models/Homework.js'
import { SpeedRound } from './models/SpeedRound.js'
import { addDays, dayInZone } from './utils/srsRules.js'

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
const MEANING: Record<string, string> = { cat: 'con mèo', dog: 'con chó', run: 'chạy', happy: 'vui' }
let n = 0
const newId = () => `hw-${Date.now().toString(36)}-${n++}`
const inHours = (h: number) => new Date(Date.now() + h * 3600_000).toISOString()
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1])

beforeAll(async () => {
  ({ app, stop } = await startTestApp())
  teacher = (await signUpTeacher(app, 'lan@a.vn')).accessToken
  otherTeacher = (await signUpTeacher(app, 'hoa@a.vn')).accessToken
  const cls = await createClass(app, teacher, 'Lớp 4B')
  classId = cls.id
  const a = await signUpStudent(app, cls.joinCode, 'an.le', 'Lê An')
  an = a.accessToken; anId = a.user.id
  const b = await signUpStudent(app, cls.joinCode, 'binh.tran', 'Trần Bình')
  binh = b.accessToken; binhId = b.user.id
  const res = await request(app).post('/api/vocab-words').set(bearer(teacher)).send({
    classId, date: TODAY, scope: 'class', kind: 'lesson', items: Object.entries(MEANING).map(([word, meaning]) => ({ word, meaning })),
  })
  for (const w of res.body.data.added) ids[w.word] = w.id
}, 120_000)
afterAll(async () => { await stop() })

const review = (token: string, wordId: string, mode: string, correct = true) =>
  request(app).post('/api/reviews').set(bearer(token)).send({ answerId: newId(), wordId, mode, correct, msSpent: 900 })
const give = (token: string, body: Record<string, unknown>) =>
  request(app).post('/api/assignments').set(bearer(token)).send({ classId, date: TODAY, dueAt: inHours(30), ...body })
const board = () => request(app).get(`/api/classes/${classId}/homework-board`).set(bearer(teacher)).query({ date: TODAY })
const hw: Record<string, string> = {}

describe('giving homework', () => {
  it('An learns every word BEFORE anything is assigned (it will count)', async () => {
    for (const w of Object.keys(MEANING)) expect((await review(an, ids[w], 'listenType')).status).toBe(201)
  })
  it('the class teacher gives the 6 kinds; due time, goal and instructions are checked', async () => {
    for (const kind of ['learnDay', 'listenDay', 'photo']) {
      const r = await give(teacher, { kind, ...(kind === 'photo' ? { instructions: 'Làm bài 3 trang 12, chụp vở.' } : {}) })
      expect(r.status, kind).toBe(201)
      hw[kind] = r.body.data.id
    }
    hw.sortDay = (await give(teacher, { kind: 'sortDay', goal: 75 })).body.data.id
    hw.speed = (await give(teacher, { kind: 'speed', goal: 5 })).body.data.id
    hw.sentences = (await give(teacher, { kind: 'sentences', instructions: 'Đặt 2 câu với từ mới.' })).body.data.id
    expect(Object.values(hw).every(Boolean)).toBe(true)

    expect((await give(teacher, { kind: 'learnDay' })).status).toBe(409) // same kind, same day
    expect((await give(teacher, { kind: 'learnDay', date: '2026-01-05' })).body.message).toMatch(/chưa có từ/)
    expect((await give(teacher, { kind: 'photo', instructions: 'x', dueAt: inHours(-1) })).body.message).toMatch(/sau lúc này/)
    expect((await give(teacher, { kind: 'photo' })).body.message).toMatch(/đề bài/)
    expect((await give(teacher, { kind: 'sortDay', goal: 20 })).status).toBe(400)
    expect((await give(an, { kind: 'photo', instructions: 'x' })).status).toBe(403)
    expect((await give(otherTeacher, { kind: 'photo', instructions: 'x' })).status).toBe(403)
  })
})

describe('automatic kinds', () => {
  it('done before it was assigned counts; Bình has nothing yet', async () => {
    const r = await board()
    expect(r.status).toBe(200)
    const cell = (k: string, s: string) => r.body.data.cells[hw[k]][s]
    expect(cell('learnDay', anId)).toMatchObject({ state: 'done', late: false, done: 4, total: 4 })
    expect(cell('listenDay', anId)).toMatchObject({ state: 'done' })
    expect(cell('learnDay', binhId)).toMatchObject({ state: 'missing', done: 0, total: 4 })
    expect(r.body.data.students.map((s: { name: string }) => s.name)).toEqual(['Lê An', 'Trần Bình'])
  })
  it('learning in a normal (not listening) question does not do the listening homework', async () => {
    for (const w of Object.keys(MEANING)) await review(binh, ids[w], 'meaningToWord')
    const cells = (await board()).body.data.cells
    expect(cells[hw.learnDay][binhId].state).toBe('done')
    expect(cells[hw.listenDay][binhId]).toMatchObject({ state: 'missing', done: 0 })
  })
  it('sort: 75 % of the words sorted right; speed: a round with ≥ 5 right answers', async () => {
    const sort = (wordId: string, chosen: string) => request(app).post('/api/pos-sort-answers').set(bearer(binh)).send({ answerId: newId(), wordId, chosen, msSpent: 800 })
    await sort(ids.cat, 'noun'); await sort(ids.dog, 'noun')
    expect((await board()).body.data.cells[hw.sortDay][binhId]).toMatchObject({ state: 'missing', done: 2 })
    await sort(ids.happy, 'adjective')
    expect((await board()).body.data.cells[hw.sortDay][binhId].state).toBe('done')
    await SpeedRound.create({ roundId: newId(), studentId: binhId, classId, day: TODAY, answered: 6, correct: 4 })
    expect((await board()).body.data.cells[hw.speed][binhId]).toMatchObject({ state: 'missing', done: 4, total: 5 })
    await SpeedRound.create({ roundId: newId(), studentId: binhId, classId, day: TODAY, answered: 7, correct: 6 })
    expect((await board()).body.data.cells[hw.speed][binhId]).toMatchObject({ state: 'done', done: 6 })
  })
  it('done after the due time = late', async () => {
    // Due "now": An's listening answers (at the start) were before it, Bình's come after.
    await Assignment.updateOne({ _id: hw.listenDay }, { $set: { dueAt: new Date() } })
    await new Promise((r) => setTimeout(r, 20))
    for (const w of Object.keys(MEANING)) await review(binh, ids[w], 'listenChoose')
    expect((await board()).body.data.cells[hw.listenDay][binhId]).toMatchObject({ state: 'done', late: true })
    expect((await board()).body.data.cells[hw.listenDay][anId]).toMatchObject({ state: 'done', late: false })
  })
  it('a word the teacher adds after the students were done undoes nothing — no ⭐ taken back', async () => {
    const points = async () => (await request(app).get('/api/me/points').set(bearer(an))).body.data.total as number
    const before = await points()
    expect((await request(app).post('/api/vocab-words').set(bearer(teacher)).send({
      classId, date: TODAY, scope: 'class', kind: 'lesson', items: [{ word: 'sun', meaning: 'mặt trời' }],
    })).status).toBe(201)
    const cells = (await board()).body.data.cells
    expect(cells[hw.learnDay][anId]).toMatchObject({ state: 'done', late: false })
    expect(cells[hw.learnDay][binhId].state).toBe('done')
    expect(cells[hw.listenDay][anId].state).toBe('done')
    expect(cells[hw.sortDay][binhId].state).toBe('done')
    expect(await points()).toBe(before)
  })
  it('never takes ⭐ back: no deleting finished app work, no moving the due time into the past, no harder goal', async () => {
    const put = (id: string, body: Record<string, unknown>) => request(app).put(`/api/assignments/${id}`).set(bearer(teacher)).send(body)
    const del = await request(app).delete(`/api/assignments/${hw.learnDay}`).set(bearer(teacher))
    expect(del.status).toBe(409)
    expect(del.body.message).toMatch(/2 em làm xong/)
    expect((await put(hw.learnDay, { dueAt: inHours(-48) })).body.message).toMatch(/nộp muộn/)
    expect((await put(hw.learnDay, { dueAt: inHours(48) })).status).toBe(200)
    expect((await put(hw.sortDay, { goal: 100 })).body.message).toMatch(/chỉ hạ/)
    expect((await put(hw.sortDay, { goal: 60 })).status).toBe(200)
    expect((await put(hw.sortDay, { goal: 75 })).status).toBe(400) // back up again: still harder than 60
    expect((await board()).body.data.cells[hw.sortDay][binhId].state).toBe('done')
  })
})

describe('hand-ins', () => {
  const photo = (token: string, id = hw.photo, bytes = JPEG) => request(app).post(`/api/assignments/${id}/submission-photos`).set(bearer(token)).send({ data: bytes.toString('base64') })
  const handIn = (token: string, id: string, text = '') => request(app).put(`/api/assignments/${id}/submission`).set(bearer(token)).send({ text })
  let firstPhotoUrl = ''

  it('photos: a draft until "Nộp bài"; at most 3; nothing handed in without a photo', async () => {
    expect((await handIn(an, hw.photo)).body.message).toMatch(/ít nhất 1 ảnh/)
    const first = await photo(an)
    expect(first.status).toBe(201)
    firstPhotoUrl = first.body.data.photos[0].url
    expect(first.body.data.submittedAt).toBeNull()
    expect((await board()).body.data.cells[hw.photo][anId].state).toBe('missing') // a draft is not handed in
    // A workbook photo is ~150 KB (the device aims there) — bigger than a word picture's 60 KB cap.
    expect((await photo(an, hw.photo, Buffer.concat([JPEG, Buffer.alloc(150 * 1024)]))).status).toBe(201)
    expect((await photo(an, hw.photo, Buffer.concat([JPEG, Buffer.alloc(301 * 1024)]))).status).toBe(400)
    await photo(an)
    expect((await photo(an)).status).toBe(400)
    const done = await handIn(an, hw.photo, 'Con làm xong rồi ạ')
    expect(done.status).toBe(200)
    expect(done.body.data.submittedAt).not.toBeNull()
    expect((await board()).body.data.cells[hw.photo][anId]).toMatchObject({ state: 'waiting', late: false })
  })
  it('the photo address works only with its signature; other students and the app kinds cannot hand in', async () => {
    const img = await request(app).get(firstPhotoUrl)
    expect(img.status).toBe(200)
    expect(img.headers['content-type']).toBe('image/jpeg')
    const id = firstPhotoUrl.split('/').pop()!.split('?')[0]
    expect((await request(app).get(`/api/submission-photos/${id}?s=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA`)).status).toBe(404)
    expect((await request(app).delete(`/api/submission-photos/${id}`).set(bearer(binh))).status).toBe(404)
    expect((await handIn(an, hw.learnDay)).status).toBe(400)
    expect((await handIn(binh, hw.sentences, '   ')).body.message).toMatch(/viết bài/)
  })
  it('text hand-in after the due time is accepted and marked late; changing it later keeps the first time', async () => {
    await Assignment.updateOne({ _id: hw.sentences }, { $set: { dueAt: new Date(Date.now() - 60_000) } })
    const first = await handIn(binh, hw.sentences, 'I have a cat.')
    const again = await handIn(binh, hw.sentences, 'I have a cat. My dog can run.')
    expect(again.body.data.text).toBe('I have a cat. My dog can run.')
    expect(again.body.data.submittedAt).toBe(first.body.data.submittedAt)
    expect((await board()).body.data.cells[hw.sentences][binhId]).toMatchObject({ state: 'waiting', late: true })
  })
  it('the teacher grades (0–10, halves); then the student cannot change it; the assignment cannot be deleted', async () => {
    const list = await request(app).get(`/api/assignments/${hw.photo}/submissions`).set(bearer(teacher))
    expect(list.body.data.submissions).toHaveLength(1)
    expect(list.body.data.submissions[0]).toMatchObject({ studentName: 'Lê An', late: false, text: 'Con làm xong rồi ạ' })
    expect(list.body.data.submissions[0].photos).toHaveLength(3)
    const subId = list.body.data.submissions[0].id
    expect((await request(app).put(`/api/submissions/${subId}/grade`).set(bearer(teacher)).send({ score: 8.3 })).status).toBe(400)
    expect((await request(app).put(`/api/submissions/${subId}/grade`).set(bearer(otherTeacher)).send({ score: 8 })).status).toBe(403)
    const graded = await request(app).put(`/api/submissions/${subId}/grade`).set(bearer(teacher)).send({ score: 8.5, comment: 'Chữ đẹp!' })
    expect(graded.body.data).toMatchObject({ score: 8.5, comment: 'Chữ đẹp!' })
    expect((await board()).body.data.cells[hw.photo][anId]).toMatchObject({ state: 'done', score: 8.5 })
    expect((await photo(an)).status).toBe(409)
    expect((await handIn(an, hw.photo, 'sửa')).status).toBe(409)
    expect((await request(app).delete(`/api/assignments/${hw.photo}`).set(bearer(teacher))).status).toBe(409)
    const mine = await request(app).get(`/api/assignments/${hw.photo}`).set(bearer(an))
    expect(mine.body.data.submission).toMatchObject({ score: 8.5, comment: 'Chữ đẹp!' })
    expect((await request(app).get(`/api/assignments/${hw.photo}/submissions`).set(bearer(an))).status).toBe(403)
  })
  it('an assignment nobody handed in can be deleted', async () => {
    const extra = await give(teacher, { kind: 'photo', instructions: 'Bài thêm' })
    expect((await request(app).delete(`/api/assignments/${extra.body.data.id}`).set(bearer(teacher))).status).toBe(200)
  })
})

describe('lists, points, reminders, clean-up', () => {
  it('the student sees their own status; "/me/homework" lists only what is still to do', async () => {
    const list = await request(app).get(`/api/classes/${classId}/assignments`).set(bearer(binh))
    expect(list.body.data).toHaveLength(6)
    expect(list.body.data.every((a: { status: unknown; counts?: unknown }) => a.status && !a.counts)).toBe(true)
    const todo = await request(app).get('/api/me/homework').set(bearer(binh))
    expect(todo.body.data.map((a: { kind: string }) => a.kind)).toEqual(['photo'])
    expect(todo.body.data[0].className).toBe('Lớp 4B')
    const teacherList = await request(app).get(`/api/classes/${classId}/assignments`).set(bearer(teacher))
    expect(teacherList.body.data.find((a: { id: string }) => a.id === hw.learnDay).counts).toMatchObject({ students: 2, handedIn: 2 })
  })
  it('+20 ⭐ for each piece done on time (late ones: nothing extra)', async () => {
    const me = await request(app).get('/api/me/points').set(bearer(an))
    // An: 4 words right first time (40) + learnDay, listenDay, photo on time (60).
    expect(me.body.data.todayPoints).toBe(40 + 3 * 20)
    const b = await request(app).get('/api/me/points').set(bearer(binh))
    // Bình: 4 words (40) + later listening repeats (4 × 2) + 3 sorts (15) + speed 10 right (10)
    // + learnDay, sortDay, speed on time (60); listenDay and sentences late: 0.
    expect(b.body.data.todayPoints).toBe(40 + 8 + 15 + 10 + 60)
  })
  it('reminders: only to students who still have it to do, once, with no name or content', async () => {
    const { sendDueReminders } = await import('./services/homeworkJobs.js')
    expect((await request(app).post('/api/push-subscriptions').set(bearer(binh)).send({ endpoint: 'https://push.example/bình', keys: { p256dh: 'k', auth: 'a' } })).status).toBe(201)
    await request(app).post('/api/push-subscriptions').set(bearer(an)).send({ endpoint: 'https://push.example/an', keys: { p256dh: 'k', auth: 'a' } })
    expect((await request(app).post('/api/push-subscriptions').set(bearer(teacher)).send({ endpoint: 'https://push.example/t', keys: { p256dh: 'k', auth: 'a' } })).status).toBe(403)
    expect((await request(app).post('/api/push-subscriptions').set(bearer(an)).send({ endpoint: 'http://insecure', keys: { p256dh: 'k', auth: 'a' } })).status).toBe(400)

    const sent: { endpoint: string; payload: string }[] = []
    const sender = async (t: { endpoint: string }, payload: string) => { sent.push({ endpoint: t.endpoint, payload }); return 'ok' as const }
    const photoDue = (await Assignment.findById(hw.photo).lean())!.dueAt
    const dayBefore = new Date(photoDue.getTime() - 23 * 3600_000)
    const r = await sendDueReminders(dayBefore, sender)
    // Bình still owes the photo (sort / speed done); An owes sort + speed (photo handed in).
    expect(r).toEqual({ students: 2, sent: 2 })
    const to = (who: string) => JSON.parse(sent.find((x) => x.endpoint === `https://push.example/${who}`)!.payload).body
    expect(to('bình')).toMatch(/^📌 Em còn 1 bài sắp hết hạn/)
    expect(to('an')).toMatch(/^📌 Em còn 2 bài sắp hết hạn/)
    for (const x of sent) expect(x.payload).not.toMatch(/Bình|An|Lớp 4B|chụp vở|Xếp/)
    expect((await sendDueReminders(dayBefore, sender)).sent).toBe(0) // once only
    // A device that was reset is forgotten.
    const gone = async () => 'gone' as const
    await sendDueReminders(new Date(photoDue.getTime() - 3600_000), gone)
    expect(await PushSubscriptionModel.countDocuments({ endpoint: 'https://push.example/bình' })).toBe(0)
  })
  it('photos (no evidence copy: sent by an app before 13/12) stay full until 180 days, then go; the score and comment stay', async () => {
    const { applyPhotoRetention } = await import('./services/homeworkJobs.js')
    expect(await applyPhotoRetention(new Date(Date.now() + 59 * 86400_000))).toEqual({ shrunk: 0, deleted: 0 })
    expect(await applyPhotoRetention(new Date(Date.now() + 61 * 86400_000))).toEqual({ shrunk: 0, deleted: 0 })
    expect(await SubmissionPhoto.countDocuments({})).toBe(3)
    expect(await applyPhotoRetention(new Date(Date.now() + 181 * 86400_000))).toEqual({ shrunk: 0, deleted: 3 })
    expect(await SubmissionPhoto.countDocuments({})).toBe(0)
    const sub = await Submission.findOne({ assignmentId: hw.photo }).lean()
    expect(sub).toMatchObject({ score: 8.5, comment: 'Chữ đẹp!', photoIds: [] })
    expect(sub!.photosDeletedAt).not.toBeNull()
  })
})

describe('blind boxes for homework (owner 09/12)', () => {
  let t2 = ''
  let cls2 = ''
  let chi = ''
  let dung = ''
  const day = (n: number) => { const d = new Date(`${TODAY}T00:00:00Z`); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10) }
  const days = [day(6), day(4), day(2)]
  const sentences: Record<string, string> = {}
  const boxes = async (token: string) => (await request(app).get('/api/boxes').set(bearer(token))).body.data.unopened as { reason: string; tier: string; lessonDate: string; streakDays?: number }[]
  const write = (token: string, id: string) => request(app).put(`/api/assignments/${id}/submission`).set(bearer(token)).send({ text: 'I like cats.' })

  beforeAll(async () => {
    t2 = (await signUpTeacher(app, 'thu@a.vn')).accessToken
    const c = await createClass(app, t2, 'Lớp 5A')
    cls2 = c.id
    chi = (await signUpStudent(app, c.joinCode, 'chi.vo', 'Võ Chi')).accessToken
    dung = (await signUpStudent(app, c.joinCode, 'dung.ha', 'Hà Dũng')).accessToken
    for (const d of days) {
      const r = await request(app).post('/api/assignments').set(bearer(t2)).send({ classId: cls2, date: d, kind: 'sentences', instructions: 'Viết 2 câu.', dueAt: inHours(30) })
      sentences[d] = r.body.data.id
    }
  })

  it('every assignment of a day done on time → a common box; the 3rd day in a row → also a rare one', async () => {
    const first = await write(chi, sentences[days[0]])
    expect(first.body.data.earnedBoxes).toMatchObject([{ reason: 'homework', tier: 'common', lessonDate: days[0] }])
    await write(chi, sentences[days[1]])
    const third = await write(chi, sentences[days[2]])
    expect(third.body.data.earnedBoxes.map((b: { reason: string }) => b.reason).sort()).toEqual(['homework', 'homeworkStreak'])
    const mine = await boxes(chi)
    expect(mine.filter((b) => b.reason === 'homework')).toHaveLength(3)
    expect(mine.filter((b) => b.reason === 'homeworkStreak')).toMatchObject([{ tier: 'rare', lessonDate: days[2], streakDays: 3 }])
  })
  it('handing in again, looking again: never a second box for the same thing', async () => {
    expect((await write(chi, sentences[days[2]])).body.data.earnedBoxes).toEqual([])
    expect(await boxes(chi)).toHaveLength(4)
  })
  it('homework added after the box was earned does not take it back', async () => {
    await request(app).post('/api/assignments').set(bearer(t2)).send({ classId: cls2, date: days[0], kind: 'speed', goal: 5, dueAt: inHours(30) })
    expect(await boxes(chi)).toHaveLength(4)
  })
  it('a day with something not done: no box (Dũng hands in only 2 of the 3 days, the middle one is missing)', async () => {
    await write(dung, sentences[days[0]]) // day 1 now also has the speed homework given before Dũng finished it → not complete
    await write(dung, sentences[days[2]])
    const mine = await boxes(dung)
    expect(mine.map((b) => b.lessonDate)).toEqual([days[2]])
    expect(mine.some((b) => b.reason === 'homeworkStreak')).toBe(false)
  })
  it('the teacher is told who to follow up: past due and nothing done (homework still open does not count)', async () => {
    const followUps = async () => (await request(app).get(`/api/classes/${cls2}/homework-followups`).set(bearer(t2))).body.data.students as { name: string; overdue: { id: string }[]; late: number }[]
    expect(await followUps()).toEqual([]) // everything is still before its due time
    // Due time passed (moved directly in the database: the API never moves it into the past).
    await Assignment.updateOne({ _id: sentences[days[1]] }, { $set: { dueAt: new Date(Date.now() - 3600_000) } })
    const list = await followUps()
    expect(list.map((f) => f.name)).toEqual(['Hà Dũng'])
    expect(list[0].overdue.map((x) => x.id)).toEqual([sentences[days[1]]])
    await write(dung, sentences[days[1]]) // late, but done: off the "not done" list
    expect(await followUps()).toEqual([])
    expect((await request(app).get(`/api/classes/${cls2}/homework-followups`).set(bearer(teacher))).status).toBe(403)
  })
})

describe('several pieces at once — "giỏ bài" (owner 12/12)', () => {
  const DAY = addDays(TODAY, -1) // "/me/homework" lists the last 30 days
  const bundle = (token: string, items: Record<string, unknown>[], extra: Record<string, unknown> = {}) =>
    request(app).post(`/api/classes/${classId}/assignments`).set(bearer(token)).send({ date: DAY, dueAt: inHours(30), items, ...extra })
  const countDay = () => Assignment.countDocuments({ classId, date: DAY })

  it('two workbook photos + a speed round in one click, each photo with its own short name', async () => {
    const r = await bundle(teacher, [
      { kind: 'photo', title: 'Bài 3 tr.12', instructions: 'Làm bài 3 trang 12.' },
      { kind: 'photo', title: 'Bài 5 tr.14', instructions: 'Làm bài 5 trang 14.' },
      { kind: 'speed', goal: 8 },
    ])
    expect(r.status).toBe(201)
    expect(r.body.data.map((a: { kind: string; title: string }) => `${a.kind}:${a.title}`)).toEqual(['photo:Bài 3 tr.12', 'photo:Bài 5 tr.14', 'speed:'])
    expect(new Set(r.body.data.map((a: { dueAt: string }) => a.dueAt)).size).toBe(1)
    const b = await request(app).get(`/api/classes/${classId}/homework-board`).set(bearer(teacher)).query({ date: DAY })
    expect(b.body.data.assignments.map((a: { title: string }) => a.title)).toEqual(['Bài 3 tr.12', 'Bài 5 tr.14', ''])
    const mine = await request(app).get('/api/me/homework').set(bearer(binh))
    expect(mine.body.data.filter((a: { date: string }) => a.date === DAY).map((a: { title: string }) => a.title).sort()).toEqual(['', 'Bài 3 tr.12', 'Bài 5 tr.14'])
  })
  it('one wrong piece → nothing is given (named in the message)', async () => {
    const before = await countDay()
    const r = await bundle(teacher, [{ kind: 'photo', instructions: 'Bài 6.' }, { kind: 'sentences', instructions: '  ' }])
    expect(r.status).toBe(400)
    expect(r.body.message).toMatch(/^Bài 2: ghi đề bài/)
    expect((await bundle(teacher, [{ kind: 'photo', instructions: 'Bài 6.' }, { kind: 'speed' }])).status).toBe(409) // speed already given that day
    expect((await bundle(teacher, [{ kind: 'learnDay' }])).body.message).toMatch(/chưa có từ/)
    expect((await bundle(teacher, [{ kind: 'photo', instructions: 'x', title: 'x'.repeat(41) }])).status).toBe(400)
    expect((await bundle(teacher, [{ kind: 'photo', instructions: 'x' }], { dueAt: inHours(-1) })).body.message).toMatch(/sau lúc này/)
    expect(await countDay()).toBe(before)
  })
  it('only the class teacher; a renamed piece keeps its name', async () => {
    expect((await bundle(an, [{ kind: 'photo', instructions: 'x' }])).status).toBe(403)
    expect((await bundle(otherTeacher, [{ kind: 'photo', instructions: 'x' }])).status).toBe(403)
    const one = await Assignment.findOne({ classId, date: DAY, title: 'Bài 5 tr.14' }).lean()
    const r = await request(app).put(`/api/assignments/${one!._id}`).set(bearer(teacher)).send({ title: '  Bài 5 trang 14 ' })
    expect(r.body.data.title).toBe('Bài 5 trang 14')
    expect((await request(app).put(`/api/assignments/${one!._id}`).set(bearer(otherTeacher)).send({ title: 'x' })).status).toBe(403)
  })
})
