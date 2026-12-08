/**
 * Phase 9 end to end: ⭐ worked out from the answers the server keeps, the whole-class
 * leaderboard (never reset, on by default, the teacher can turn it off), the daily goal.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import request from 'supertest'
import { Types } from 'mongoose'
import type { Express } from 'express'
import { bearer, createClass, signUpStudent, signUpTeacher, startTestApp } from './testing/testApp.js'
import { ReviewLog } from './models/Study.js'
import { PosSortLog } from './models/PosSort.js'
import { SpeedRound } from './models/SpeedRound.js'
import { Box } from './models/Box.js'
import { dayInZone } from './utils/srsRules.js'
import { weekStart } from './utils/pointsRules.js'

let app: Express
let stop: () => Promise<void>
let teacher = ''
let otherTeacher = ''
let an = '', anId = ''
let binh = '', binhId = ''
let chiId = ''
let outsider = ''
let classId = '', otherClassId = ''
const ids: Record<string, string> = {}
const TODAY = dayInZone(new Date())
const LONG_AGO = '2026-01-05' // a Monday long before this week: still counts in the total
let n = 0
const newId = () => `pt-${Date.now().toString(36)}-${n++}`

beforeAll(async () => {
  ({ app, stop } = await startTestApp())
  teacher = (await signUpTeacher(app, 'lan@a.vn')).accessToken
  otherTeacher = (await signUpTeacher(app, 'hoa@a.vn', 'Cô Hoa')).accessToken
  const cls = await createClass(app, teacher, 'Lớp 3A')
  classId = cls.id
  const other = await createClass(app, teacher, 'Lớp 4B')
  otherClassId = other.id
  const a = await signUpStudent(app, cls.joinCode, 'an.nguyen', 'An')
  an = a.accessToken; anId = a.user.id
  const b = await signUpStudent(app, cls.joinCode, 'binh', 'Bình')
  binh = b.accessToken; binhId = b.user.id
  chiId = (await signUpStudent(app, cls.joinCode, 'chi', 'Chi')).user.id
  outsider = (await signUpStudent(app, other.joinCode, 'ngoai')).accessToken
  const res = await request(app).post('/api/vocab-words').set(bearer(teacher)).send({
    classId, date: TODAY, scope: 'class', kind: 'lesson', items: [{ word: 'cat', meaning: 'con mèo' }, { word: 'dog', meaning: 'con chó' }],
  })
  for (const w of res.body.data.added) ids[w.word] = w.id
}, 120_000)
afterAll(async () => { await stop() })

const review = (token: string, wordId: string, correct: boolean, answerId = newId()) =>
  request(app).post('/api/reviews').set(bearer(token)).send({ answerId, wordId, mode: 'typing', correct, msSpent: 900 })
const board = (token: string, cls = classId) => request(app).get(`/api/classes/${cls}/leaderboard`).set(bearer(token))
const myPoints = (token: string) => request(app).get('/api/me/points').set(bearer(token))
const oid = (s: string) => new Types.ObjectId(s)

describe('points from answers', () => {
  it('study: 10 the first right answer of a word that day, 2 again; wrong 0; a resent answer counts once', async () => {
    await review(an, ids.cat, false)
    const once = newId()
    await review(an, ids.cat, true, once)
    await review(an, ids.cat, true, once) // the same answer sent twice (bad network)
    await review(an, ids.cat, true)
    await review(an, ids.dog, true)
    const me = (await myPoints(an)).body.data
    expect(me.todayPoints).toBe(10 + 2 + 10)
    expect(me.total).toBe(22)
    expect(me.goal).toBe(50)
    expect(me.week).toHaveLength(7)
    expect(me.week.find((d: { day: string }) => d.day === TODAY)).toMatchObject({ points: 22, reached: false, future: false })
  })

  it('sorting and speed rounds add in; speed rounds at most 100 a day; old days stay in the total', async () => {
    const base = { studentId: oid(anId), classId: oid(classId), wordId: oid(ids.cat), word: 'cat', lessonDate: TODAY, chosen: 'noun', expected: ['noun'], msSpent: 500 }
    await PosSortLog.create([{ ...base, answerId: newId(), day: TODAY, correct: true }, { ...base, answerId: newId(), day: TODAY, correct: true }])
    await SpeedRound.create([
      { roundId: newId(), studentId: oid(anId), classId: oid(classId), day: TODAY, answered: 80, correct: 70, msPlayed: 60_000, newBest: true },
      { roundId: newId(), studentId: oid(anId), classId: oid(classId), day: TODAY, answered: 60, correct: 50, msPlayed: 60_000, newBest: false },
    ])
    await ReviewLog.create({ answerId: newId(), studentId: oid(anId), classId: oid(classId), wordId: oid(ids.dog), lessonDate: LONG_AGO, day: LONG_AGO, mode: 'typing', correct: true, msSpent: 500, boxAfter: 1 })
    const me = (await myPoints(an)).body.data
    expect(me.todayPoints).toBe(22 + (5 + 1) + 100)
    expect(me.total).toBe(128 + 10)
    expect(me.week.find((d: { day: string }) => d.day === TODAY)).toMatchObject({ points: 128, reached: true })
  })
})

describe('daily goal', () => {
  it('3 choices only; kept for the student', async () => {
    expect((await request(app).put('/api/me/daily-goal').set(bearer(an)).send({ goal: 75 })).status).toBe(400)
    expect((await request(app).put('/api/me/daily-goal').set(bearer(an)).send({ goal: 200 })).status).toBe(200)
    const me = (await myPoints(an)).body.data
    expect(me.goal).toBe(200)
    expect(me.week.find((d: { day: string }) => d.day === TODAY).reached).toBe(false)
    expect((await request(app).put('/api/me/daily-goal').set(bearer(teacher)).send({ goal: 100 })).status).toBe(403)
  })
})

describe('leaderboard', () => {
  it('on by default: the whole class, by total, with this week and today; picture = rarest mascot opened', async () => {
    await review(binh, ids.cat, true)
    await Box.create({ studentId: oid(binhId), classId: oid(classId), key: 'test:1', reason: 'dayComplete', tier: 'rare', earnedAt: new Date(), openedAt: new Date(), mascotId: 'rong-con' })
    await Box.create({ studentId: oid(binhId), key: 'test:2', reason: 'streak', tier: 'common', earnedAt: new Date() }) // not opened: no picture from it
    const res = await board(binh)
    expect(res.status).toBe(200)
    const data = res.body.data
    expect(data).toMatchObject({ on: true, today: TODAY, weekStart: weekStart(TODAY), me: binhId })
    expect(data.students.map((r: { id: string; total: number; week: number; today: number; rank: number }) => [r.id, r.total, r.week, r.today, r.rank])).toEqual([
      [anId, 138, 128, 128, 1], [binhId, 10, 10, 10, 2], [chiId, 0, 0, 0, 3],
    ])
    expect(data.students[1].mascotId).toBe('rong-con')
    expect(data.students[0].topOfWeek).toBe(true)
  })

  it('counts only answers in THIS class (the daily goal counts every class)', async () => {
    await SpeedRound.create({ roundId: newId(), studentId: oid(anId), classId: oid(otherClassId), day: TODAY, answered: 5, correct: 5, msPlayed: 60_000, newBest: true })
    expect((await board(an)).body.data.students[0].total).toBe(138)
  })

  it('who can see it: the class teacher and its students; not other classes or teachers', async () => {
    expect((await board(teacher)).body.data.me).toBeNull()
    expect((await board(outsider)).status).toBe(403)
    expect((await board(otherTeacher)).status).toBe(403)
    expect((await board(an, new Types.ObjectId().toString())).status).toBe(404)
  })

  it('the teacher turns it off: students get nothing, the teacher still sees it; on again = same points', async () => {
    expect((await request(app).put(`/api/classes/${classId}`).set(bearer(teacher)).send({ leaderboardOn: false })).status).toBe(200)
    expect((await board(an)).body.data).toMatchObject({ on: false, students: [] })
    expect((await board(teacher)).body.data.students).toHaveLength(3)
    const cls = await request(app).get(`/api/classes/${classId}`).set(bearer(teacher))
    expect(cls.body.data.leaderboardOn).toBe(false)
    await request(app).put(`/api/classes/${classId}`).set(bearer(teacher)).send({ leaderboardOn: true })
    expect((await board(an)).body.data.students[0].total).toBe(138)
  })
})
