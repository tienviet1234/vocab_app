/** Blind boxes — earned only by learning, opened once, end to end with a real MongoDB. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import request from 'supertest'
import type { Express } from 'express'
import { bearer, createClass, signUpStudent, signUpTeacher, startTestApp } from './testing/testApp.js'
import { addDays, dayInZone } from './utils/srsRules.js'
import { ReviewLog } from './models/Study.js'
import { Types } from 'mongoose'

let app: Express
let stop: () => Promise<void>
let teacher: string
let classId: string
let mai: { token: string; id: string }
let other: { token: string; id: string }
const today = dayInZone(new Date())
const ids: Record<string, string> = {}
let seq = 0

beforeAll(async () => {
  ;({ app, stop } = await startTestApp())
  teacher = (await signUpTeacher(app, 'lan@a.vn')).accessToken
  const cls = await createClass(app, teacher, 'Lớp 1A')
  classId = cls.id
  const m = await signUpStudent(app, cls.joinCode, 'mai.anh', 'Mai')
  const o = await signUpStudent(app, cls.joinCode, 'bao.long', 'Long')
  mai = { token: m.accessToken, id: m.user.id }
  other = { token: o.accessToken, id: o.user.id }
  const add = async (token: string, body: object) => (await request(app).post('/api/vocab-words').set(bearer(token)).send(body)).body.data.added
  for (const w of await add(teacher, { classId, date: today, scope: 'class', kind: 'lesson', items: [{ word: 'cat', meaning: 'con mèo' }, { word: 'dog', meaning: 'con chó' }] })) ids[w.word] = w.id
  for (const w of await add(mai.token, { classId, date: today, scope: 'student', kind: 'notMemorized', items: [{ word: 'fish' }] })) ids[w.word] = w.id
  // A notebook-only day (no teacher list): must never pay a box.
  for (const w of await add(mai.token, { classId, date: addDays(today, -1), scope: 'student', kind: 'assigned', items: [{ word: 'solo' }] })) ids[w.word] = w.id
}, 120_000)

afterAll(async () => { await stop() })

const review = (token: string, wordId: string, correct: boolean) =>
  request(app).post('/api/reviews').set(bearer(token)).send({ answerId: `box-${Date.now()}-${seq++}`, wordId, mode: 'typing', correct, msSpent: 3000 })
const boxes = (token: string) => request(app).get('/api/boxes').set(bearer(token))

describe('blind boxes', () => {
  it('a notebook-only day never pays a box', async () => {
    const r = await review(mai.token, ids.solo, true)
    expect(r.body.data.earned).toEqual([])
  })

  it('answering wrong does not finish the day; every word right at least once does — exactly one box', async () => {
    expect((await review(mai.token, ids.cat, false)).body.data.earned).toEqual([])
    expect((await review(mai.token, ids.cat, true)).body.data.earned).toEqual([])
    expect((await review(mai.token, ids.dog, true)).body.data.earned).toEqual([]) // own notebook word "fish" still missing
    const last = await review(mai.token, ids.fish, true)
    expect(last.body.data.earned).toHaveLength(1)
    expect(last.body.data.earned[0]).toMatchObject({ reason: 'dayComplete', tier: 'common', lessonDate: today })
    expect((await review(mai.token, ids.dog, true)).body.data.earned).toEqual([]) // same day never pays twice
  })

  it('box list shows it unopened, with the streak and the odds', async () => {
    const res = await boxes(mai.token)
    expect(res.status).toBe(200)
    expect(res.body.data.unopened).toHaveLength(1)
    expect(res.body.data.streak).toMatchObject({ days: 1, studiedToday: true, toNextBox: 2, every: 3 })
    expect(res.body.data.odds.common.legendary).toBe(0)
  })

  it('opening is once: a double tap returns the same mascot; it joins the collection', async () => {
    const boxId = (await boxes(mai.token)).body.data.unopened[0].id
    const [a, b] = await Promise.all([
      request(app).post(`/api/boxes/${boxId}/opening`).set(bearer(mai.token)),
      request(app).post(`/api/boxes/${boxId}/opening`).set(bearer(mai.token)),
    ])
    expect(a.status).toBe(200)
    expect(a.body.data.mascotId).toBeTruthy()
    expect(b.body.data.mascotId).toBe(a.body.data.mascotId)
    const after = (await boxes(mai.token)).body.data
    expect(after.unopened).toHaveLength(0)
    expect(after.collection).toEqual([expect.objectContaining({ mascotId: a.body.data.mascotId, count: 1 })])
  })

  it('a student cannot open someone else’s box; teachers have no boxes', async () => {
    const opened = (await boxes(mai.token)).body.data.opened[0].id
    expect((await request(app).post(`/api/boxes/${opened}/opening`).set(bearer(other.token))).status).toBe(404)
    expect((await boxes(teacher)).status).toBe(403)
  })

  it('3 days in a row earns one rare box on the 3rd day', async () => {
    // Two earlier study days for Long (history), then today's answer completes the streak.
    const base = { studentId: new Types.ObjectId(other.id), classId: new Types.ObjectId(classId), wordId: new Types.ObjectId(ids.cat), lessonDate: today, mode: 'typing', correct: true, msSpent: 1000, boxAfter: 1 }
    await ReviewLog.create([
      { ...base, answerId: 'hist-day-2', day: addDays(today, -2) },
      { ...base, answerId: 'hist-day-1', day: addDays(today, -1) },
    ])
    const r = await review(other.token, ids.dog, false)
    expect(r.body.data.earned).toEqual([expect.objectContaining({ reason: 'streak', tier: 'rare', streakDays: 3 })])
    // Right answer later the same day: no second streak box — but it finishes the day
    // (the history already holds "cat" right), so exactly the common day box comes.
    const later = (await review(other.token, ids.dog, true)).body.data.earned
    expect(later.map((b: { reason: string }) => b.reason)).toEqual(['dayComplete'])
    const rare = (await boxes(other.token)).body.data.unopened.find((b: { tier: string }) => b.tier === 'rare')
    const opened = await request(app).post(`/api/boxes/${rare.id}/opening`).set(bearer(other.token))
    expect(['rare', 'epic', 'legendary']).toContain(
      (await import('./utils/mascots.js')).MASCOT_BY_ID.get(opened.body.data.mascotId)!.rarity,
    )
  })
})
