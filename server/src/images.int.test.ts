/**
 * Phase 10 end to end: pictures for words — emoji + uploaded picture, the class's
 * teacher only; signed picture addresses; pictures removed with their word.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import request from 'supertest'
import type { Express } from 'express'
import { bearer, createClass, signUpStudent, signUpTeacher, startTestApp } from './testing/testApp.js'
import { WordImage } from './models/WordImage.js'
import { IMAGE_MAX_BYTES } from './utils/imageRules.js'

let app: Express
let stop: () => Promise<void>
let teacher = ''
let otherTeacher = ''
let an = ''
let classId = ''
const DAY = '2026-12-08'
const ids: Record<string, string> = {}

// Smallest real pictures: the server only checks the first bytes and the size.
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1])
const WEBP = Buffer.from([0x52, 0x49, 0x46, 0x46, 4, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x20])

beforeAll(async () => {
  ({ app, stop } = await startTestApp())
  teacher = (await signUpTeacher(app, 'lan@a.vn')).accessToken
  otherTeacher = (await signUpTeacher(app, 'hoa@a.vn')).accessToken
  const cls = await createClass(app, teacher, 'Lớp 3A')
  classId = cls.id
  an = (await signUpStudent(app, cls.joinCode, 'an.nguyen', 'An')).accessToken
  const res = await request(app).post('/api/vocab-words').set(bearer(teacher)).send({
    classId, date: DAY, scope: 'class', kind: 'lesson',
    items: [{ word: 'apple', meaning: 'quả táo' }, { word: 'Cats', meaning: 'những con mèo' }, { word: 'photosynthesis', meaning: 'quang hợp' }],
  })
  for (const w of res.body.data.added) ids[w.word] = w.id
  const mine = await request(app).post('/api/vocab-words').set(bearer(an)).send({ classId, date: DAY, scope: 'student', kind: 'notMemorized', items: [{ word: 'dog', meaning: 'con chó' }] })
  ids.dog = mine.body.data.added[0].id
}, 120_000)
afterAll(async () => { await stop() })

const putImage = (token: string, id: string, bytes: Buffer) => request(app).put(`/api/vocab-words/${id}/image`).set(bearer(token)).send({ data: bytes.toString('base64') })
const words = (token: string) => request(app).get('/api/vocab-words').set(bearer(token)).query({ classId, date: DAY })

describe('emoji', () => {
  it('new words have none; the teacher sets, changes and clears one', async () => {
    const before = await words(teacher)
    expect(before.body.data.every((w: { emoji: string; imageUrl: string }) => w.emoji === '' && w.imageUrl === '')).toBe(true)
    const set = await request(app).put(`/api/vocab-words/${ids.apple}`).set(bearer(teacher)).send({ emoji: ' 🍏 ' })
    expect(set.status).toBe(200)
    expect(set.body.data.emoji).toBe('🍏')
    expect((await request(app).put(`/api/vocab-words/${ids.apple}`).set(bearer(teacher)).send({ emoji: 'táo' })).status).toBe(400)
    // Editing the word without `emoji` keeps it.
    const edited = await request(app).put(`/api/vocab-words/${ids.apple}`).set(bearer(teacher)).send({ meaning: 'táo' })
    expect(edited.body.data.emoji).toBe('🍏')
    expect((await request(app).put(`/api/vocab-words/${ids.apple}`).set(bearer(teacher)).send({ emoji: '' })).body.data.emoji).toBe('')
  })

  it('a student cannot set one, even on a word in their own notebook; another teacher cannot either', async () => {
    const own = await request(app).put(`/api/vocab-words/${ids.dog}`).set(bearer(an)).send({ emoji: '🐶' })
    expect(own.status).toBe(403)
    // The student can still edit their word itself.
    expect((await request(app).put(`/api/vocab-words/${ids.dog}`).set(bearer(an)).send({ meaning: 'chó' })).status).toBe(200)
    expect((await request(app).put(`/api/vocab-words/${ids.apple}`).set(bearer(otherTeacher)).send({ emoji: '🍎' })).status).toBe(403)
    expect((await request(app).post(`/api/classes/${classId}/emoji-fills`).set(bearer(an)).send({ date: DAY })).status).toBe(403)
    expect((await request(app).post(`/api/classes/${classId}/emoji-fills`).set(bearer(otherTeacher)).send({ date: DAY })).status).toBe(403)
  })

  it('"Gợi ý emoji" fills only words without one, notebooks included; a second run changes nothing', async () => {
    await request(app).put(`/api/vocab-words/${ids.apple}`).set(bearer(teacher)).send({ emoji: '🍏' })
    const fill = await request(app).post(`/api/classes/${classId}/emoji-fills`).set(bearer(teacher)).send({ date: DAY })
    expect(fill.status).toBe(200)
    expect(fill.body.data).toEqual({ checked: 3, filled: 2 }) // Cats, dog — not photosynthesis (no suggestion), not apple (has one)
    const byWord = Object.fromEntries((await words(teacher)).body.data.map((w: { word: string; emoji: string }) => [w.word, w.emoji]))
    expect(byWord).toMatchObject({ apple: '🍏', Cats: '🐱', photosynthesis: '' })
    const studentView = await request(app).get('/api/vocab-words').set(bearer(an)).query({ classId, date: DAY })
    expect(studentView.body.data.find((w: { word: string }) => w.word === 'dog').emoji).toBe('🐶')
    expect((await request(app).post(`/api/classes/${classId}/emoji-fills`).set(bearer(teacher)).send({ date: DAY })).body.data.filled).toBe(0)
  })
})

describe('uploaded pictures', () => {
  let firstUrl = ''

  it('the teacher uploads a picture; the signed address shows it, cached for good', async () => {
    const res = await putImage(teacher, ids.apple, JPEG)
    expect(res.status).toBe(200)
    firstUrl = res.body.data.imageUrl
    expect(firstUrl).toMatch(/^\/api\/word-images\/[a-f\d]{24}\?s=/)
    const img = await request(app).get(firstUrl)
    expect(img.status).toBe(200)
    expect(img.headers['content-type']).toBe('image/jpeg')
    expect(img.headers['cache-control']).toContain('immutable')
    expect(img.headers['x-content-type-options']).toBe('nosniff')
    expect(Buffer.compare(img.body as Buffer, JPEG)).toBe(0)
  })

  it('a wrong or missing signature looks like no picture', async () => {
    const id = firstUrl.split('/').pop()!.split('?')[0]
    expect((await request(app).get(`/api/word-images/${id}?s=xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx`)).status).toBe(404)
    expect((await request(app).get(`/api/word-images/${id}`)).status).toBe(400)
  })

  it('students see the picture address with their words and in study items', async () => {
    const list = await request(app).get('/api/vocab-words').set(bearer(an)).query({ classId, date: DAY })
    expect(list.body.data.find((w: { word: string }) => w.word === 'apple').imageUrl).toBe(firstUrl)
    const study = await request(app).get(`/api/classes/${classId}/study-items`).set(bearer(an)).query({ date: DAY })
    const apple = study.body.data.items.find((w: { word: string }) => w.word === 'apple')
    expect(apple).toMatchObject({ emoji: '🍏', imageUrl: firstUrl })
    expect(study.body.data.pool.find((w: { word: string }) => w.word === 'Cats').emoji).toBe('🐱')
  })

  it('refused: not a picture (SVG/text), too heavy, a student, another teacher', async () => {
    expect((await putImage(teacher, ids.apple, Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'))).status).toBe(400)
    const heavy = Buffer.alloc(IMAGE_MAX_BYTES + 10)
    JPEG.copy(heavy)
    expect((await putImage(teacher, ids.apple, heavy)).status).toBe(400)
    expect((await putImage(an, ids.dog, JPEG)).status).toBe(403)
    expect((await putImage(otherTeacher, ids.apple, JPEG)).status).toBe(403)
    expect((await request(app).delete(`/api/vocab-words/${ids.apple}/image`).set(bearer(an))).status).toBe(403)
  })

  it('replacing removes the old picture; removing clears the address', async () => {
    const res = await putImage(teacher, ids.apple, WEBP)
    expect(res.body.data.imageUrl).not.toBe(firstUrl)
    expect((await request(app).get(firstUrl)).status).toBe(404)
    expect((await request(app).get(res.body.data.imageUrl)).headers['content-type']).toBe('image/webp')
    expect(await WordImage.countDocuments({ wordId: ids.apple })).toBe(1)
    const removed = await request(app).delete(`/api/vocab-words/${ids.apple}/image`).set(bearer(teacher))
    expect(removed.status).toBe(200)
    expect(removed.body.data).toMatchObject({ imageUrl: '', emoji: '🍏' })
    expect(await WordImage.countDocuments({ wordId: ids.apple })).toBe(0)
  })

  it('the teacher can picture a word in a student notebook; deleting the word deletes its picture', async () => {
    expect((await putImage(teacher, ids.dog, JPEG)).status).toBe(200)
    expect(await WordImage.countDocuments({ wordId: ids.dog })).toBe(1)
    // The student deletes their own word: the picture goes with it.
    expect((await request(app).delete(`/api/vocab-words/${ids.dog}`).set(bearer(an))).status).toBe(200)
    expect(await WordImage.countDocuments({ wordId: ids.dog })).toBe(0)
  })

  it('"pictureChoose" is an answer like any other', async () => {
    const r = await request(app).post('/api/reviews').set(bearer(an)).send({ answerId: `pic-${Date.now()}`, wordId: ids.apple, mode: 'pictureChoose', correct: true, msSpent: 800 })
    expect(r.status).toBe(201)
    expect(r.body.data.progress.box).toBe(1)
  })
})
