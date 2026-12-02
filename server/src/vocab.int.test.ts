/** Vocabulary by lesson day — end to end through HTTP with a real MongoDB. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import request from 'supertest'
import type { Express } from 'express'
import { bearer, createClass, signUpStudent, signUpTeacher, startTestApp } from './testing/testApp.js'

let app: Express
let stop: () => Promise<void>
let teacher: string
let otherTeacher: string
let classId: string
let otherClassId: string
let an: { token: string; id: string }
let binh: { token: string; id: string }
let outsider: { token: string; id: string }

beforeAll(async () => {
  ;({ app, stop } = await startTestApp())
  teacher = (await signUpTeacher(app, 'lan@a.vn')).accessToken
  otherTeacher = (await signUpTeacher(app, 'hoa@a.vn', 'Cô Hoa')).accessToken
  const cls = await createClass(app, teacher, 'Lớp 3A')
  classId = cls.id
  const other = await createClass(app, otherTeacher, 'Lớp 5C')
  otherClassId = other.id
  const a = await signUpStudent(app, cls.joinCode, 'an.nguyen', 'An')
  const b = await signUpStudent(app, cls.joinCode, 'binh', 'Bình')
  const o = await signUpStudent(app, other.joinCode, 'out', 'Người ngoài')
  an = { token: a.accessToken, id: a.user.id }
  binh = { token: b.accessToken, id: b.user.id }
  outsider = { token: o.accessToken, id: o.user.id }
}, 120_000)

afterAll(async () => { await stop() })

const post = (token: string, body: object) => request(app).post('/api/vocab-words').set(bearer(token)).send(body)
const day = (token: string, date: string, extra = '') =>
  request(app).get(`/api/vocab-words?classId=${classId}&date=${date}${extra}`).set(bearer(token))

describe('vocabulary by lesson day', () => {
  it('teacher adds the class list of a day; duplicates and bad rows are reported, not dropped silently', async () => {
    const res = await post(teacher, {
      classId, date: '2026-11-28', scope: 'class', kind: 'lesson',
      items: [
        { word: 'apple', meaning: 'quả táo', example: 'I eat an apple.' },
        { word: 'Apple ', meaning: 'trùng' },
        { word: 'banana', meaning: 'quả chuối' },
        { word: 'x'.repeat(150) },
      ],
    })
    expect(res.status).toBe(201)
    expect(res.body.data.added.map((w: { word: string }) => w.word)).toEqual(['apple', 'banana'])
    expect(res.body.data.skipped).toEqual([
      { word: 'Apple', reason: 'duplicate' },
      { word: 'x'.repeat(150), reason: 'invalid' },
    ])
    const again = await post(teacher, { classId, date: '2026-11-28', scope: 'class', kind: 'lesson', items: [{ word: 'APPLE' }] })
    expect(again.body.data.added).toEqual([])
  })

  it('students cannot write the class list', async () => {
    const res = await post(an.token, { classId, date: '2026-11-28', scope: 'class', kind: 'lesson', items: [{ word: 'hack' }] })
    expect(res.status).toBe(403)
  })

  it('student adds to OWN notebook even if another id is sent', async () => {
    const res = await post(an.token, {
      classId, date: '2026-11-28', scope: 'student', studentId: binh.id, kind: 'notMemorized',
      items: [{ word: 'banana' }, { word: 'cherry', meaning: 'quả anh đào' }],
    })
    expect(res.status).toBe(201)
    expect(res.body.data.added.every((w: { studentId: string }) => w.studentId === an.id)).toBe(true)
  })

  it('same word can be in the class list AND a notebook (different lists)', async () => {
    const words = (await day(an.token, '2026-11-28')).body.data as { word: string; scope: string }[]
    expect(words.filter((w) => w.word === 'banana').map((w) => w.scope).sort()).toEqual(['class', 'student'])
  })

  it('teacher adds to a student notebook (dò bài chưa thuộc)', async () => {
    const res = await post(teacher, {
      classId, date: '2026-11-28', scope: 'student', studentId: binh.id, kind: 'notMemorized', items: [{ word: 'grape' }],
    })
    expect(res.status).toBe(201)
    expect(res.body.data.added[0].studentId).toBe(binh.id)
  })

  it('a word the teacher put into a notebook is read-only for that student', async () => {
    const words = (await day(binh.token, '2026-11-28')).body.data as { id: string; word: string; addedByTeacher?: boolean }[]
    const grape = words.find((w) => w.word === 'grape')!
    expect(grape.addedByTeacher).toBe(true)
    const del = await request(app).delete(`/api/vocab-words/${grape.id}`).set(bearer(binh.token))
    expect(del.status).toBe(403)
    expect(del.body.message).toMatch(/cô ghi/)
    expect((await request(app).put(`/api/vocab-words/${grape.id}`).set(bearer(binh.token)).send({ meaning: 'x' })).status).toBe(403)
    const own = (await day(an.token, '2026-11-28')).body.data.find((w: { word: string; scope: string }) => w.word === 'cherry' && w.scope === 'student')
    expect(own.addedByTeacher).toBe(false)
  })

  it('kind must match the list', async () => {
    expect((await post(teacher, { classId, date: '2026-11-28', scope: 'class', kind: 'assigned', items: [{ word: 'a1' }] })).status).toBe(400)
    expect((await post(an.token, { classId, date: '2026-11-28', scope: 'student', kind: 'lesson', items: [{ word: 'a1' }] })).status).toBe(400)
  })

  it('rejects impossible dates and students outside the class', async () => {
    expect((await post(teacher, { classId, date: '2026-02-30', scope: 'class', kind: 'lesson', items: [{ word: 'z' }] })).status).toBe(400)
    expect((await post(teacher, { classId, date: '2026-11-28', scope: 'student', studentId: outsider.id, kind: 'assigned', items: [{ word: 'z' }] })).status).toBe(400)
  })

  it('a student sees class words + own notebook only, never a classmate’s', async () => {
    const words = (await day(binh.token, '2026-11-28', `&studentId=${an.id}`)).body.data as { word: string; scope: string; studentId?: string }[]
    expect(words.filter((w) => w.scope === 'student').every((w) => w.studentId === binh.id)).toBe(true)
    expect(words.map((w) => w.word)).not.toContain('cherry')
  })

  it('teacher sees every notebook with student names; can filter one student', async () => {
    const all = (await day(teacher, '2026-11-28')).body.data as { word: string; studentName?: string }[]
    expect(all.find((w) => w.word === 'cherry')?.studentName).toBe('An')
    expect(all.find((w) => w.word === 'grape')?.studentName).toBe('Bình')
    const onlyAn = (await day(teacher, '2026-11-28', `&studentId=${an.id}`)).body.data as { word: string }[]
    expect(onlyAn.map((w) => w.word)).not.toContain('grape')
  })

  it('outsiders and other teachers cannot read or write', async () => {
    expect((await day(outsider.token, '2026-11-28')).status).toBe(403)
    expect((await day(otherTeacher, '2026-11-28')).status).toBe(403)
    expect((await post(otherTeacher, { classId, date: '2026-11-28', scope: 'class', kind: 'lesson', items: [{ word: 'z' }] })).status).toBe(403)
    // and nothing leaks into the other class
    const otherDays = await request(app).get(`/api/classes/${otherClassId}/vocab-days`).set(bearer(otherTeacher))
    expect(otherDays.body.data).toEqual([])
  })

  it('day list counts class words and notebook words per day, newest first', async () => {
    await post(teacher, { classId, date: '2026-11-30', scope: 'class', kind: 'lesson', items: [{ word: 'dog' }] })
    const tDays = (await request(app).get(`/api/classes/${classId}/vocab-days`).set(bearer(teacher))).body.data
    expect(tDays).toEqual([
      { date: '2026-11-30', classCount: 1, notebookCount: 0, studentCount: 0 },
      { date: '2026-11-28', classCount: 2, notebookCount: 3, studentCount: 2 },
    ])
    const anDays = (await request(app).get(`/api/classes/${classId}/vocab-days`).set(bearer(an.token))).body.data
    expect(anDays[1]).toEqual({ date: '2026-11-28', classCount: 2, notebookCount: 2, studentCount: 1 })
  })

  it('edit: owner can fix a typo; duplicate rename is refused; others cannot edit', async () => {
    const words = (await day(an.token, '2026-11-28')).body.data as { id: string; word: string; scope: string }[]
    const cherry = words.find((w) => w.word === 'cherry')!
    const fixed = await request(app).put(`/api/vocab-words/${cherry.id}`).set(bearer(an.token)).send({ word: 'Cherry', meaning: 'anh đào', kind: 'notUnderstood' })
    expect(fixed.status).toBe(200)
    expect(fixed.body.data).toMatchObject({ word: 'Cherry', meaning: 'anh đào', kind: 'notUnderstood' })
    const dup = await request(app).put(`/api/vocab-words/${cherry.id}`).set(bearer(an.token)).send({ word: 'BANANA' })
    expect(dup.status).toBe(409)
    expect((await request(app).put(`/api/vocab-words/${cherry.id}`).set(bearer(binh.token)).send({ word: 'x' })).status).toBe(403)
    expect((await request(app).put(`/api/vocab-words/${cherry.id}`).set(bearer(an.token)).send({ kind: 'lesson' })).status).toBe(400)
    const classWord = words.find((w) => w.scope === 'class')!
    expect((await request(app).put(`/api/vocab-words/${classWord.id}`).set(bearer(an.token)).send({ word: 'x' })).status).toBe(403)
  })

  it('delete: only the owner/teacher; deleted word is gone', async () => {
    const words = (await day(teacher, '2026-11-28')).body.data as { id: string; word: string }[]
    const grape = words.find((w) => w.word === 'grape')!
    expect((await request(app).delete(`/api/vocab-words/${grape.id}`).set(bearer(an.token))).status).toBe(403)
    expect((await request(app).delete(`/api/vocab-words/${grape.id}`).set(bearer(teacher))).status).toBe(200)
    expect((await request(app).delete(`/api/vocab-words/${grape.id}`).set(bearer(teacher))).status).toBe(404)
  })

  it('a student removed from the class loses access to it', async () => {
    await request(app).delete(`/api/classes/${classId}/students/${an.id}`).set(bearer(teacher))
    expect((await day(an.token, '2026-11-28')).status).toBe(403)
    expect((await post(an.token, { classId, date: '2026-11-28', scope: 'student', kind: 'assigned', items: [{ word: 'z' }] })).status).toBe(403)
  })

  it('more than 200 items in one save is refused with a clear message', async () => {
    const items = Array.from({ length: 201 }, (_, i) => ({ word: `w${i}` }))
    const res = await post(teacher, { classId, date: '2026-12-01', scope: 'class', kind: 'lesson', items })
    expect(res.status).toBe(400)
  })
})
