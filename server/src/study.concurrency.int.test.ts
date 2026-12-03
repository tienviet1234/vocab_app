/**
 * Regression (03/12): many answers to the same word at the same moment must ALL be
 * saved. With a retry cap of 3, the 4th+ racer was refused ("Could not save the
 * answer after several tries").
 */
import { afterAll, beforeAll, expect, it } from 'vitest'
import request from 'supertest'
import type { Express } from 'express'
import { bearer, createClass, signUpStudent, signUpTeacher, startTestApp } from './testing/testApp.js'
import { dayInZone } from './utils/srsRules.js'
import { ReviewLog } from './models/Study.js'

let app: Express
let stop: () => Promise<void>

beforeAll(async () => { ({ app, stop } = await startTestApp()) }, 120_000)
afterAll(async () => { await stop() })

it('15 simultaneous answers to one word: all accepted, all counted, logged once each', async () => {
  const teacher = (await signUpTeacher(app, 'co@a.vn')).accessToken
  const cls = await createClass(app, teacher, 'Lớp 5B')
  const student = await signUpStudent(app, cls.joinCode, 'an.khang', 'Khang')
  const added = await request(app).post('/api/vocab-words').set(bearer(teacher))
    .send({ classId: cls.id, date: dayInZone(new Date()), scope: 'class', kind: 'lesson', items: [{ word: 'river', meaning: 'dòng sông' }] })
  const wordId = added.body.data.added[0].id

  const N = 15
  const results = await Promise.all(Array.from({ length: N }, (_, i) =>
    request(app).post('/api/reviews').set(bearer(student.accessToken))
      .send({ answerId: `burst-${i}-answer`, wordId, mode: 'typing', correct: i % 3 !== 0, msSpent: 1000 })))

  expect(results.map((r) => r.status)).toEqual(Array(N).fill(201))
  const progress = (await request(app).get(`/api/classes/${cls.id}/my-progress`).set(bearer(student.accessToken))).body.data
  expect(progress.words[0]).toMatchObject({ wordId })
  const logs = await ReviewLog.countDocuments({ wordId, boxAfter: { $gte: 0 } })
  expect(logs).toBe(N)
  const final = results.map((r) => r.body.data.progress.reviews).sort((a: number, b: number) => b - a)[0]
  expect(final).toBe(N)
}, 60_000)
