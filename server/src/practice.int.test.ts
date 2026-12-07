/**
 * Phase 8 end to end: listening answers, difficult words, "Ôn nhanh 60 giây"
 * (graded again by the server, no Leitner box changes).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import request from 'supertest'
import type { Express } from 'express'
import { bearer, createClass, signUpStudent, signUpTeacher, startTestApp } from './testing/testApp.js'
import { WordProgress } from './models/Study.js'
import { SpeedRound } from './models/SpeedRound.js'

let app: Express
let stop: () => Promise<void>
let teacher = ''
let an = ''
let anId = ''
let binh = ''
let outsider = ''
let classId = ''
const DAY = '2026-12-07'
const ids: Record<string, string> = {}
const MEANING: Record<string, string> = { cat: 'con mèo', dog: 'con chó', run: 'chạy', happy: 'vui', water: 'nước', book: 'quyển sách' }
let n = 0
const newId = () => `id-${Date.now().toString(36)}-${n++}`

beforeAll(async () => {
  ({ app, stop } = await startTestApp())
  teacher = (await signUpTeacher(app, 'lan@a.vn')).accessToken
  const cls = await createClass(app, teacher, 'Lớp 3A')
  classId = cls.id
  const other = await createClass(app, teacher, 'Lớp khác')
  const a = await signUpStudent(app, cls.joinCode, 'an.nguyen', 'An')
  an = a.accessToken; anId = a.user.id
  binh = (await signUpStudent(app, cls.joinCode, 'binh', 'Bình')).accessToken
  outsider = (await signUpStudent(app, other.joinCode, 'ngoai')).accessToken
  const res = await request(app).post('/api/vocab-words').set(bearer(teacher)).send({
    classId, date: DAY, scope: 'class', kind: 'lesson', items: Object.entries(MEANING).map(([word, meaning]) => ({ word, meaning })),
  })
  for (const w of res.body.data.added) ids[w.word] = w.id
  const mine = await request(app).post('/api/vocab-words').set(bearer(binh)).send({ classId, date: DAY, scope: 'student', kind: 'notMemorized', items: [{ word: 'swim', meaning: 'bơi' }] })
  ids.swim = mine.body.data.added[0].id
}, 120_000)
afterAll(async () => { await stop() })

const review = (token: string, wordId: string, mode: string, correct: boolean) =>
  request(app).post('/api/reviews').set(bearer(token)).send({ answerId: newId(), wordId, mode, correct, msSpent: 900 })
const studyItems = (token: string, query: Record<string, string> = {}) => request(app).get(`/api/classes/${classId}/study-items`).set(bearer(token)).query(query)
const speed = (token: string) => request(app).get(`/api/classes/${classId}/speed-review`).set(bearer(token))
const round = (token: string, answers: { wordId: string; kind: string; picked: string }[], answerId = newId(), cls = classId) =>
  request(app).post('/api/speed-rounds').set(bearer(token)).send({ answerId, classId: cls, answers, msPlayed: 60_000 })

describe('listening answers', () => {
  it('"nghe rồi chọn" and "nghe rồi gõ" are answers like any other (they move the word)', async () => {
    expect((await review(an, ids.cat, 'listenChoose', true)).status).toBe(201)
    const typed = await review(an, ids.dog, 'listenType', true)
    expect(typed.status).toBe(201)
    expect(typed.body.data.progress.box).toBe(1)
    expect((await review(an, ids.cat, 'listenSing', true)).status).toBe(400)
  })
})

describe('difficult words', () => {
  it('wrong twice → difficult; counted on the class page; its own session', async () => {
    await review(an, ids.run, 'typing', false)
    await review(an, ids.run, 'listenType', false)
    await review(an, ids.happy, 'typing', false) // one slip only
    const progress = await request(app).get(`/api/classes/${classId}/my-progress`).set(bearer(an))
    expect(progress.body.data.summary.difficult).toBe(1)
    const set = await studyItems(an, { mode: 'difficult' })
    expect(set.body.data.mode).toBe('difficult')
    expect(set.body.data.items.map((w: { word: string }) => w.word)).toEqual(['run'])
  })
  it('another student has their own difficult words', async () => {
    expect((await studyItems(binh, { mode: 'difficult' })).body.data.items).toEqual([])
    expect((await studyItems(binh, { mode: 'hard' })).status).toBe(400)
  })
})

describe('Ôn nhanh 60 giây', () => {
  it('only words the student has studied, with every class meaning as wrong options; not for outsiders', async () => {
    const r = await speed(an)
    expect(r.status).toBe(200)
    expect(r.body.data).toMatchObject({ seconds: 60, minWords: 4, best: 0, rounds: 0 })
    expect(r.body.data.items.map((w: { word: string }) => w.word).sort()).toEqual(['cat', 'dog', 'happy', 'run'])
    // Bình's notebook word is not in An's pool.
    expect(r.body.data.pool.map((w: { word: string }) => w.word)).not.toContain('swim')
    expect((await speed(outsider)).status).toBe(403)
    expect((await speed(teacher)).status).toBe(403)
  })
  it('the server grades the round again — a score cannot be claimed', async () => {
    const before = await WordProgress.find({ studentId: anId }).lean()
    const r = await round(an, [
      { wordId: ids.cat, kind: 'wordToMeaning', picked: 'con mèo' },
      { wordId: ids.dog, kind: 'meaningToWord', picked: 'DOG' },
      { wordId: ids.run, kind: 'wordToMeaning', picked: 'vui' },
      { wordId: ids.swim, kind: 'meaningToWord', picked: 'swim' }, // Bình's word: left out
    ])
    expect(r.status).toBe(201)
    expect(r.body.data).toEqual({ correct: 2, answered: 3, newBest: true, best: 2 })
    // No Leitner box moved.
    const after = await WordProgress.find({ studentId: anId }).lean()
    expect(after.map((p) => [String(p.wordId), p.box, p.reviews])).toEqual(before.map((p) => [String(p.wordId), p.box, p.reviews]))
  })
  it('the same round sent twice counts once', async () => {
    const id = newId()
    const answers = [
      { wordId: ids.cat, kind: 'wordToMeaning', picked: 'con mèo' }, { wordId: ids.dog, kind: 'wordToMeaning', picked: 'con chó' },
      { wordId: ids.happy, kind: 'meaningToWord', picked: 'happy' },
    ]
    const [a, b] = await Promise.all([round(an, answers, id), round(an, answers, id)])
    expect([a.status, b.status].sort()).toEqual([200, 201])
    expect(a.body.data.correct).toBe(3)
    expect(b.body.data.correct).toBe(3)
    expect(await SpeedRound.countDocuments({ roundId: id })).toBe(1)
    const r = await speed(an)
    expect(r.body.data).toMatchObject({ best: 3, rounds: 2 })
  })
  it('a lower score is not a new best; limits and class checked', async () => {
    const low = await round(an, [{ wordId: ids.cat, kind: 'wordToMeaning', picked: 'con mèo' }])
    expect(low.body.data).toEqual({ correct: 1, answered: 1, newBest: false, best: 3 })
    const tooMany = Array.from({ length: 121 }, () => ({ wordId: ids.cat, kind: 'wordToMeaning', picked: 'con mèo' }))
    expect((await round(an, tooMany)).status).toBe(400)
    expect((await round(an, [{ wordId: ids.cat, kind: 'spell', picked: 'cat' }])).status).toBe(400)
    expect((await round(outsider, [{ wordId: ids.cat, kind: 'wordToMeaning', picked: 'con mèo' }])).status).toBe(403)
  })
})
