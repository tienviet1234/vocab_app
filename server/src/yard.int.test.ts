// "Sân lớp" (15/12): the class's mascots + today's facts, short names only, no points/ranks.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import request from 'supertest'
import { Types } from 'mongoose'
import type { Express } from 'express'
import { bearer, createClass, signUpStudent, signUpTeacher, startTestApp } from './testing/testApp.js'
import { ReviewLog } from './models/Study.js'
import { SpeedRound } from './models/SpeedRound.js'
import { Box } from './models/Box.js'
import { addDays, dayInZone } from './utils/srsRules.js'
import { STUDYING_NOW_MS, yardBubbles, type YardKid } from './utils/yardRules.js'

let app: Express
let stop: () => Promise<void>
let teacher = '', other = ''
let an = '', anId = '', binh = '', binhId = '', chiId = ''
let classId = ''
const ids: Record<string, string> = {}
const TODAY = dayInZone(new Date())
const oid = (s: string) => new Types.ObjectId(s)
let n = 0
const newId = () => `yd-${Date.now().toString(36)}-${n++}`

beforeAll(async () => {
  ;({ app, stop } = await startTestApp())
  teacher = (await signUpTeacher(app, 'lan@a.vn')).accessToken
  other = (await signUpTeacher(app, 'hoa@a.vn', 'Cô Hoa')).accessToken
  const cls = await createClass(app, teacher, 'Lớp 1A')
  classId = cls.id
  const a = await signUpStudent(app, cls.joinCode, 'an.nguyen', 'Nguyễn Văn An')
  an = a.accessToken; anId = a.user.id
  const b = await signUpStudent(app, cls.joinCode, 'binh.tran', 'Trần Thị Bình')
  binh = b.accessToken; binhId = b.user.id
  chiId = (await signUpStudent(app, cls.joinCode, 'chi.le', 'Lê Minh Chi')).user.id
  const res = await request(app).post('/api/vocab-words').set(bearer(teacher)).send({
    classId, date: TODAY, scope: 'class', kind: 'lesson', items: [{ word: 'cat', meaning: 'con mèo' }, { word: 'dog', meaning: 'con chó' }],
  })
  for (const w of res.body.data.added) ids[w.word] = w.id
}, 120_000)
afterAll(async () => { await stop() })

const yard = (token: string) => request(app).get(`/api/classes/${classId}/yard`).set(bearer(token))
const kid = (kids: YardKid[], id: string) => kids.find((k) => k.id === id)!

describe('sân lớp', () => {
  it('everyone is there, nothing today = no bubble, starter look', async () => {
    const res = await yard(teacher)
    expect(res.status).toBe(200)
    expect(res.body.data).toMatchObject({ on: true, today: TODAY, me: null })
    const kids: YardKid[] = res.body.data.kids
    expect(kids.map((k) => k.shortName).sort()).toEqual(['Minh Chi', 'Thị Bình', 'Văn An'])
    for (const k of kids) {
      expect(yardBubbles(k.facts)).toEqual([])
      expect(k.mascotId).toBeNull()
      expect(k.facts.studyingNow).toBe(false)
    }
  })

  it("today's facts: words, studying now, goal, box, streak — nothing for a child who did nothing", async () => {
    // An: 2 words right now (+20 ⭐), a speed round (+60 ⭐) → goal 50 reached; opened a box today.
    for (const w of ['cat', 'dog']) {
      await request(app).post('/api/reviews').set(bearer(an)).send({ answerId: newId(), wordId: ids[w], mode: 'typing', correct: true, msSpent: 800 })
    }
    await request(app).post('/api/reviews').set(bearer(an)).send({ answerId: newId(), wordId: ids.cat, mode: 'typing', correct: false, msSpent: 800 })
    await SpeedRound.create({ roundId: newId(), studentId: oid(anId), classId: oid(classId), day: TODAY, answered: 70, correct: 60, msPlayed: 60_000, newBest: true })
    await Box.create({ studentId: oid(anId), classId: oid(classId), key: newId(), reason: 'dayComplete', tier: 'common', earnedAt: new Date(), openedAt: new Date(), mascotId: 'meo-muop' })
    // Bình: studied yesterday and today, but 10 minutes ago (not "now").
    const old = new Date(Date.now() - STUDYING_NOW_MS - 7 * 60_000)
    const log = (day: string) => ({
      answerId: newId(), studentId: oid(binhId), classId: oid(classId), wordId: oid(ids.dog), lessonDate: day, day, mode: 'typing',
      correct: true, msSpent: 500, boxAfter: 1, word: 'dog', meaning: 'con chó', given: 'dog', answeredAt: null, createdAt: old,
    })
    await ReviewLog.collection.insertMany([log(addDays(TODAY, -1)), log(TODAY)])

    const kids: YardKid[] = (await yard(teacher)).body.data.kids
    const a = kid(kids, anId)
    expect(a.facts).toMatchObject({ wordsToday: 2, goalReached: true, studyingNow: true, studiedToday: true, boxMascotId: 'meo-muop', homeworkOnTime: 0, testsFinished: 0 })
    expect(a.mascotId).toBe('meo-muop')
    expect(yardBubbles(a.facts)).toEqual(['🎁 Vừa mở được Mèo Mướp!', '🎯 Đạt mục tiêu hôm nay!', '📚 Học 2 từ hôm nay'])
    const b = kid(kids, binhId)
    expect(b.facts).toMatchObject({ wordsToday: 1, streak: 2, studiedToday: true, studyingNow: false, goalReached: false })
    expect(yardBubbles(b.facts)).toEqual(['🔥 2 ngày học liền', '📚 Học 1 từ hôm nay'])
    expect(yardBubbles(kid(kids, chiId).facts)).toEqual([])
  })

  it('a box opened on another day is the look, not today\'s news', async () => {
    await Box.create({ studentId: oid(chiId), classId: oid(classId), key: newId(), reason: 'streak', tier: 'rare', earnedAt: new Date('2026-01-03'), openedAt: new Date('2026-01-03T05:00:00Z'), mascotId: 'tho-bong' })
    const c = kid((await yard(teacher)).body.data.kids, chiId)
    expect(c.mascotId).toBe('tho-bong')
    expect(c.facts.boxMascotId).toBeNull()
  })

  it('a student sees the class with `me`; short names only, no points, no usernames', async () => {
    const res = await yard(binh)
    expect(res.status).toBe(200)
    expect(res.body.data.me).toBe(binhId)
    const text = JSON.stringify(res.body)
    expect(text).not.toMatch(/Nguyễn|Trần|an\.nguyen|binh\.tran|total|week|rank|"name"/)
  })

  it('board off: students get nobody, the teacher still sees the yard; other teachers never', async () => {
    await request(app).put(`/api/classes/${classId}`).set(bearer(teacher)).send({ leaderboardOn: false })
    expect((await yard(an)).body.data).toMatchObject({ on: false, kids: [] })
    expect((await yard(teacher)).body.data.kids).toHaveLength(3)
    await request(app).put(`/api/classes/${classId}`).set(bearer(teacher)).send({ leaderboardOn: true })
    expect((await yard(other)).status).toBe(403)
  })
})
