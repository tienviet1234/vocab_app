/** Teacher monitoring — permissions and numbers, end to end with a real MongoDB. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import request from 'supertest'
import type { Express } from 'express'
import { bearer, createClass, signUpStudent, signUpTeacher, startTestApp } from './testing/testApp.js'
import { dayInZone } from './utils/srsRules.js'

let app: Express
let stop: () => Promise<void>
let teacher: string
let otherTeacher: string
let classId: string
let hoa: { token: string; id: string }
let khoi: { token: string; id: string }
const today = dayInZone(new Date())
const ids: Record<string, string> = {}
let seq = 0

beforeAll(async () => {
  ;({ app, stop } = await startTestApp())
  teacher = (await signUpTeacher(app, 'lan@a.vn')).accessToken
  otherTeacher = (await signUpTeacher(app, 'hai@a.vn', 'Thầy Hải')).accessToken
  const cls = await createClass(app, teacher, 'Lớp 4C')
  classId = cls.id
  const h = await signUpStudent(app, cls.joinCode, 'hoa.mai', 'Hoa')
  const k = await signUpStudent(app, cls.joinCode, 'khoi.nguyen', 'Khôi')
  hoa = { token: h.accessToken, id: h.user.id }
  khoi = { token: k.accessToken, id: k.user.id }
  const added = await request(app).post('/api/vocab-words').set(bearer(teacher))
    .send({ classId, date: today, scope: 'class', kind: 'lesson', items: [{ word: 'rain', meaning: 'mưa' }, { word: 'snow', meaning: 'tuyết' }, { word: 'wind', meaning: 'gió' }] })
  for (const w of added.body.data.added) ids[w.word] = w.id
  const nb = await request(app).post('/api/vocab-words').set(bearer(hoa.token))
    .send({ classId, date: today, scope: 'student', kind: 'notUnderstood', items: [{ word: 'storm', meaning: 'bão' }] })
  ids.storm = nb.body.data.added[0].id
}, 120_000)

afterAll(async () => { await stop() })

const answer = (token: string, word: string, correct: boolean) =>
  request(app).post('/api/reviews').set(bearer(token)).send({ answerId: `mon-${seq++}-answer`, wordId: ids[word], mode: 'typing', correct, msSpent: 30_000 })
const monitoring = (token: string, days = '14') => request(app).get(`/api/classes/${classId}/monitoring?days=${days}`).set(bearer(token))

describe('teacher monitoring', () => {
  it('only the class teacher can see it', async () => {
    expect((await monitoring(otherTeacher)).status).toBe(403)
    expect((await monitoring(hoa.token)).status).toBe(403)
    expect((await monitoring(teacher, '99')).status).toBe(400)
  })

  it('reflects real answers: Hoa finishes the day, Khôi gets "rain" wrong 3 times', async () => {
    for (const w of ['rain', 'snow', 'wind', 'storm']) await answer(hoa.token, w, true)
    for (let i = 0; i < 3; i++) await answer(khoi.token, 'rain', false)

    const m = (await monitoring(teacher)).body.data
    expect(m.lessonDays).toEqual([{ date: today, classWords: 3 }])
    const hoaRow = m.students.find((s: { id: string }) => s.id === hoa.id)
    const khoiRow = m.students.find((s: { id: string }) => s.id === khoi.id)
    expect(hoaRow).toMatchObject({ lastStudiedDay: today, needsNudge: false, answersInRange: 4, accuracyInRange: 1, minutesInRange: 2, totalWords: 4, learning: 4 })
    expect(hoaRow.cells[0]).toMatchObject({ total: 4, answered: 4, correct: 4, status: 'done' })
    expect(hoaRow.notebook).toEqual({ assigned: 0, notMemorized: 0, notUnderstood: 1 })
    expect(khoiRow.cells[0]).toMatchObject({ total: 3, answered: 1, correct: 0, status: 'partial' })
    expect(khoiRow.accuracyInRange).toBe(0)
    expect(m.hardWords).toEqual([expect.objectContaining({ word: 'rain', answers: 4, wrong: 3, studentsWrong: 1 })])
    expect(m.summary).toMatchObject({ students: 2, studiedToday: 2, needNudge: 0 })
  })

  it('a student removed from the class disappears from the monitoring', async () => {
    await request(app).delete(`/api/classes/${classId}/students/${khoi.id}`).set(bearer(teacher))
    const m = (await monitoring(teacher, '7')).body.data
    expect(m.students.map((s: { id: string }) => s.id)).toEqual([hoa.id])
    expect(m.hardWords).toEqual([]) // only Hoa's answers remain: all correct
  })
})
