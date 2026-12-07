/**
 * Pronunciation + part of speech end to end: lookup, auto-fill on save, what a teacher
 * typed is kept, "fill empty fields" for old words, who may fill what.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import request from 'supertest'
import type { Express } from 'express'
import { bearer, createClass, signUpStudent, signUpTeacher, startTestApp } from './testing/testApp.js'

let app: Express
let stop: () => Promise<void>
let teacher = ''
let otherTeacher = ''
let student = ''
let studentId = ''
let classId = ''
const DATE = '2026-12-04'

beforeAll(async () => {
  ({ app, stop } = await startTestApp())
  const t = await signUpTeacher(app, 'lan@a.vn')
  teacher = t.accessToken
  otherTeacher = (await signUpTeacher(app, 'hoa@a.vn', 'Cô Hoa')).accessToken
  const cls = await createClass(app, teacher, 'Lớp 3A')
  classId = cls.id
  const s = await signUpStudent(app, cls.joinCode, 'baoanh')
  student = s.accessToken
  studentId = s.user.id
}, 120_000)
afterAll(async () => { await stop() })

const addWords = (token: string, body: Record<string, unknown>) =>
  request(app).post('/api/vocab-words').set(bearer(token)).send({ classId, date: DATE, ...body })
const dayWords = async (token: string) =>
  (await request(app).get('/api/vocab-words').set(bearer(token)).query({ classId, date: DATE })).body.data as
    { id: string; word: string; ipaUS: string; ipaUK: string; pos: string[]; scope: string }[]

describe('GET /api/dictionary-entries', () => {
  it('looks words up (US + UK learner style, part of speech)', async () => {
    const res = await request(app).get('/api/dictionary-entries').set(bearer(student)).query({ words: ['apple', 'Run', 'zzzq'] })
    expect(res.status).toBe(200)
    expect(res.body.data).toEqual([
      { word: 'apple', us: 'ˈæpəl', uk: 'ˈæpəl', pos: ['noun'] },
      { word: 'Run', us: 'rʌn', uk: 'rʌn', pos: ['verb'] },
      { word: 'zzzq', us: '', uk: '', pos: [] },
    ])
  })
  it('accepts one word, and the words[]= form axios sends; 200 at most', async () => {
    const one = await request(app).get('/api/dictionary-entries?words=teacher').set(bearer(teacher))
    expect(one.body.data[0]).toMatchObject({ us: 'ˈtiːtʃɚ', uk: 'ˈtiːtʃə' })
    const many = Array.from({ length: 200 }, (_, i) => `words[]=w${i}`).join('&')
    expect((await request(app).get(`/api/dictionary-entries?${many}`).set(bearer(teacher))).body.data).toHaveLength(200)
    const tooMany = Array.from({ length: 201 }, (_, i) => `words=w${i}`).join('&')
    expect((await request(app).get(`/api/dictionary-entries?${tooMany}`).set(bearer(teacher))).status).toBe(400)
  })
  it('needs a signed-in user', async () => {
    expect((await request(app).get('/api/dictionary-entries?words=apple')).status).toBe(401)
  })
})

describe('saving words', () => {
  it('fills pronunciation / part of speech the client did not send', async () => {
    const res = await addWords(teacher, { scope: 'class', kind: 'lesson', items: [{ word: 'computer', meaning: 'máy tính' }] })
    expect(res.status).toBe(201)
    expect(res.body.data.added[0]).toMatchObject({ ipaUS: 'kəmˈpjuːtɚ', ipaUK: 'kəmˈpjuːtə', pos: ['noun'] })
  })
  it('keeps exactly what the teacher gave — even empty, even different from the dictionary', async () => {
    const res = await addWords(teacher, {
      scope: 'class', kind: 'lesson',
      items: [{ word: 'banana', ipaUS: '/bəˈnæn.ə/', ipaUK: '', pos: [] }, { word: 'book', pos: ['verb'] }],
    })
    const [banana, book] = res.body.data.added
    expect(banana).toMatchObject({ ipaUS: 'bəˈnæn.ə', ipaUK: '', pos: [] })
    expect(book).toMatchObject({ ipaUS: 'bʊk', ipaUK: 'bʊk', pos: ['verb'] })
  })
  it('refuses an unknown part of speech and an over-long pronunciation', async () => {
    expect((await addWords(teacher, { scope: 'class', kind: 'lesson', items: [{ word: 'x1', pos: ['bogus'] }] })).status).toBe(400)
    const long = await addWords(teacher, { scope: 'class', kind: 'lesson', items: [{ word: 'x2', ipaUS: 'a'.repeat(150) }] })
    expect(long.body.data.skipped).toEqual([{ word: 'x2', reason: 'invalid' }])
  })
  it('a word can be edited: pronunciation and part of speech', async () => {
    const computer = (await dayWords(teacher)).find((w) => w.word === 'computer')!
    const res = await request(app).put(`/api/vocab-words/${computer.id}`).set(bearer(teacher)).send({ ipaUK: '[kəmˈpjuː.tər]', pos: ['noun', 'adjective'] })
    expect(res.status).toBe(200)
    expect(res.body.data).toMatchObject({ ipaUS: 'kəmˈpjuːtɚ', ipaUK: 'kəmˈpjuː.tər', pos: ['noun', 'adjective'] })
  })
  it('study items carry the pronunciation', async () => {
    const res = await request(app).get(`/api/classes/${classId}/study-items`).set(bearer(student)).query({ date: DATE })
    expect(res.body.data.items.find((i: { word: string }) => i.word === 'computer')).toMatchObject({ ipaUS: 'kəmˈpjuːtɚ', pos: ['noun', 'adjective'] })
  })
})

describe('POST /api/classes/:id/dictionary-fills', () => {
  it('fills ONLY empty fields of saved words; a typed value is never replaced', async () => {
    // banana was saved with ipaUK '' and pos [] (cleared on purpose) and a typed US value
    const res = await request(app).post(`/api/classes/${classId}/dictionary-fills`).set(bearer(teacher)).send({ date: DATE })
    expect(res.status).toBe(200)
    const banana = (await dayWords(teacher)).find((w) => w.word === 'banana')!
    expect(banana).toMatchObject({ ipaUS: 'bəˈnæn.ə', ipaUK: 'bəˈnɑːnə', pos: ['noun'] })
    const computer = (await dayWords(teacher)).find((w) => w.word === 'computer')!
    expect(computer.ipaUK).toBe('kəmˈpjuː.tər')
  })
  it('a word unknown to the dictionary is reported, not invented', async () => {
    await addWords(teacher, { scope: 'class', kind: 'lesson', items: [{ word: 'Ngọc Lan' }] })
    const res = await request(app).post(`/api/classes/${classId}/dictionary-fills`).set(bearer(teacher)).send({})
    expect(res.body.data.notFound).toBeGreaterThanOrEqual(1)
    expect((await dayWords(teacher)).find((w) => w.word === 'Ngọc Lan')).toMatchObject({ ipaUS: '', ipaUK: '', pos: [] })
  })
  it('a student fills only words they wrote themselves (the teacher’s notebook entries stay the teacher’s)', async () => {
    await addWords(student, { scope: 'student', kind: 'notMemorized', items: [{ word: 'giraffe', ipaUS: '', ipaUK: '', pos: [] }] })
    await addWords(teacher, { scope: 'student', studentId, kind: 'notMemorized', items: [{ word: 'elephant', ipaUS: '', ipaUK: '', pos: [] }] })
    const res = await request(app).post(`/api/classes/${classId}/dictionary-fills`).set(bearer(student)).send({ date: DATE })
    expect(res.status).toBe(200)
    const words = await dayWords(student)
    expect(words.find((w) => w.word === 'giraffe')).toMatchObject({ ipaUS: 'dʒəˈræf', pos: ['noun'] })
    expect(words.find((w) => w.word === 'elephant')).toMatchObject({ ipaUS: '', pos: [] })
  })
  it('another teacher cannot fill this class', async () => {
    expect((await request(app).post(`/api/classes/${classId}/dictionary-fills`).set(bearer(otherTeacher)).send({})).status).toBe(403)
  })
})
