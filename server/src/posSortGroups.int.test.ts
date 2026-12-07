/**
 * Phase 7 end to end: the "Xếp loại từ" exercise (graded by the server, teacher report)
 * and students' own word groups (only the student changes them, the teacher looks).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import request from 'supertest'
import type { Express } from 'express'
import { bearer, createClass, signUpStudent, signUpTeacher, startTestApp } from './testing/testApp.js'
import { PosSortLog } from './models/PosSort.js'

let app: Express
let stop: () => Promise<void>
let teacher = ''
let otherTeacher = ''
let an = ''
let anId = ''
let binh = ''
let binhId = ''
let outsider = ''
let classId = ''
let otherClassId = ''
const DAY = '2026-12-07'
const ids: Record<string, string> = {}
let n = 0
const answerId = () => `ans-${Date.now().toString(36)}-${n++}`

beforeAll(async () => {
  ({ app, stop } = await startTestApp())
  teacher = (await signUpTeacher(app, 'lan@a.vn')).accessToken
  otherTeacher = (await signUpTeacher(app, 'hoa@a.vn', 'Cô Hoa')).accessToken
  const cls = await createClass(app, teacher, 'Lớp 3A')
  classId = cls.id
  const other = await createClass(app, otherTeacher, 'Lớp khác')
  otherClassId = other.id
  const a = await signUpStudent(app, cls.joinCode, 'an.nguyen', 'An')
  an = a.accessToken; anId = a.user.id
  const b = await signUpStudent(app, cls.joinCode, 'binh', 'Bình')
  binh = b.accessToken; binhId = b.user.id
  outsider = (await signUpStudent(app, other.joinCode, 'ngoai')).accessToken

  const add = async (token: string, body: Record<string, unknown>) => {
    const res = await request(app).post('/api/vocab-words').set(bearer(token)).send({ classId, date: DAY, ...body })
    for (const w of res.body.data.added) ids[w.word] = w.id
  }
  await add(teacher, { scope: 'class', kind: 'lesson', items: [
    { word: 'cat', pos: ['noun'] }, { word: 'run', pos: ['verb'] }, { word: 'happy', pos: ['adjective'] },
    { word: 'water', pos: ['noun', 'verb'] }, { word: 'quickly', pos: ['adverb'] }, { word: 'xyzzy', pos: [] },
  ] })
  await add(teacher, { scope: 'class', kind: 'lesson', date: '2026-12-01', items: [{ word: 'dog', pos: ['noun'] }] })
  await add(an, { scope: 'student', kind: 'notMemorized', items: [{ word: 'jump', pos: ['verb'] }] })
  await add(binh, { scope: 'student', kind: 'notMemorized', items: [{ word: 'swim', pos: ['verb'] }] })
  const o = await request(app).post('/api/vocab-words').set(bearer(otherTeacher)).send({ classId: otherClassId, date: DAY, scope: 'class', kind: 'lesson', items: [{ word: 'bird', pos: ['noun'] }] })
  ids.bird = o.body.data.added[0].id
}, 120_000)
afterAll(async () => { await stop() })

const items = (token: string, query: Record<string, string>) =>
  request(app).get(`/api/classes/${classId}/pos-sort-items`).set(bearer(token)).query(query)
const answer = (token: string, wordId: string, chosen: string, id = answerId()) =>
  request(app).post('/api/pos-sort-answers').set(bearer(token)).send({ answerId: id, wordId, chosen, msSpent: 1200 })
const report = (token: string) => request(app).get(`/api/classes/${classId}/pos-sort-report`).set(bearer(token)).query({ days: '7' })

describe('class boxes', () => {
  it('a new class sorts into Danh từ · Động từ · Tính từ; both views carry the boxes', async () => {
    expect((await request(app).get(`/api/classes/${classId}`).set(bearer(teacher))).body.data.posBoxes).toEqual(['noun', 'verb', 'adjective'])
    expect((await request(app).get(`/api/classes/${classId}`).set(bearer(an))).body.data.posBoxes).toEqual(['noun', 'verb', 'adjective'])
  })
  it('the teacher changes them: 2–4 distinct boxes; students and other teachers cannot', async () => {
    const one = await request(app).put(`/api/classes/${classId}`).set(bearer(teacher)).send({ posBoxes: ['noun'] })
    expect(one.status).toBe(400)
    expect(one.body.message).toBe('Chọn từ 2 đến 4 loại từ khác nhau.')
    expect((await request(app).put(`/api/classes/${classId}`).set(bearer(teacher)).send({ posBoxes: ['noun', 'noun'] })).status).toBe(400)
    expect((await request(app).put(`/api/classes/${classId}`).set(bearer(teacher)).send({ posBoxes: ['noun', 'bogus'] })).status).toBe(400)
    expect((await request(app).put(`/api/classes/${classId}`).set(bearer(an)).send({ posBoxes: ['noun', 'verb'] })).status).toBe(403)
    expect((await request(app).put(`/api/classes/${classId}`).set(bearer(otherTeacher)).send({ posBoxes: ['noun', 'verb'] })).status).toBe(403)
    const ok = await request(app).put(`/api/classes/${classId}`).set(bearer(teacher)).send({ posBoxes: ['adverb', 'noun'] })
    expect(ok.body.data.posBoxes).toEqual(['adverb', 'noun'])
    // back to the default for the rest of the file
    await request(app).put(`/api/classes/${classId}`).set(bearer(teacher)).send({ posBoxes: ['noun', 'verb', 'adjective'] })
  })
})

describe('a round', () => {
  it('a day: the class words + MY notebook, only words with a part of speech among the boxes', async () => {
    const res = await items(an, { date: DAY })
    expect(res.status).toBe(200)
    expect(res.body.data.boxes).toEqual(['noun', 'verb', 'adjective'])
    expect(res.body.data.items.map((w: { word: string }) => w.word)).toEqual(['cat', 'run', 'happy', 'water', 'jump'])
    expect(res.body.data.skipped).toBe(2) // quickly (adverb), xyzzy (none)
    expect(res.body.data.items[0]).toMatchObject({ word: 'cat', pos: ['noun'], ipaUS: 'kæt' })
  })
  it('needs a day; only students of the class; teachers do not do rounds', async () => {
    expect((await items(an, {})).status).toBe(400)
    expect((await items(outsider, { date: DAY })).status).toBe(403)
    expect((await items(teacher, { date: DAY })).status).toBe(403)
  })
})

describe('answers are graded by the server', () => {
  it('right / wrong from the word and the class boxes (the device never says "correct")', async () => {
    expect((await answer(an, ids.cat, 'noun')).body.data).toEqual({ correct: true, expected: ['noun'] })
    expect((await answer(an, ids.run, 'noun')).body.data).toEqual({ correct: false, expected: ['verb'] })
    expect((await answer(an, ids.water, 'verb')).body.data.correct).toBe(true) // noun OR verb
    expect((await answer(an, ids.jump, 'adjective')).body.data.correct).toBe(false) // own notebook word
  })
  it('the same answer sent twice (lost reply, retry) is counted once, same result', async () => {
    const id = answerId()
    const first = await answer(an, ids.happy, 'noun', id)
    const again = await answer(an, ids.happy, 'adjective', id) // a resend cannot change the answer
    expect(first.status).toBe(201)
    expect(again.status).toBe(200)
    expect(again.body.data).toEqual(first.body.data)
    expect(await PosSortLog.countDocuments({ answerId: id })).toBe(1)
  })
  it('the same answer arriving twice AT ONCE is still saved once', async () => {
    const id = answerId()
    const [a, b] = await Promise.all([answer(binh, ids.cat, 'verb', id), answer(binh, ids.cat, 'verb', id)])
    expect([a.status, b.status].sort()).toEqual([200, 201])
    expect(await PosSortLog.countDocuments({ answerId: id })).toBe(1)
  })
  it('refused: another student’s notebook word, another class, a word not in the exercise, a deleted word', async () => {
    expect((await answer(an, ids.swim, 'verb')).status).toBe(403)
    expect((await answer(an, ids.bird, 'noun')).status).toBe(403)
    const notSortable = await answer(an, ids.quickly, 'noun')
    expect(notSortable.status).toBe(409)
    expect(notSortable.body.code).toBe('NOT_SORTABLE')
    expect((await answer(an, '0123456789abcdef01234567', 'noun')).status).toBe(404)
    expect((await request(app).post('/api/pos-sort-answers').set(bearer(an)).send({ answerId: answerId(), wordId: ids.cat, chosen: 'bogus', msSpent: 1 })).status).toBe(400)
  })
  it('"luyện lại": words whose LATEST answer is wrong, most recent first', async () => {
    await answer(an, ids.run, 'verb') // run fixed
    const res = await items(an, { mode: 'mistakes' })
    expect(res.body.data.items.map((w: { word: string }) => w.word)).toEqual(['happy', 'jump'])
  })
})

describe('teacher report', () => {
  it('per student + most-confused words + words left out; only the class teacher', async () => {
    const res = await report(teacher)
    expect(res.status).toBe(200)
    const d = res.body.data
    const rowAn = d.students.find((s: { id: string }) => s.id === anId)
    expect(rowAn).toMatchObject({ name: 'An', answers: 6, correct: 3, accuracy: 50, stillWrong: 2 })
    expect(rowAn.mistakes.map((m: { word: string; fixed: boolean }) => [m.word, m.fixed])).toEqual([['happy', false], ['jump', false], ['run', true]])
    expect(d.students.find((s: { id: string }) => s.id === binhId)).toMatchObject({ answers: 1, correct: 0 })
    expect(d.confusedWords[0]).toMatchObject({ word: 'cat', studentsWrong: 1, commonWrongChoice: 'verb' })
    expect(d.unsortable).toEqual({ count: 2, examples: ['quickly', 'xyzzy'] })
    expect((await report(otherTeacher)).status).toBe(403)
    expect((await report(an)).status).toBe(403)
  })
})

describe('word groups', () => {
  let groupId = ''
  const groupsOf = async (token: string, studentId?: string) =>
    request(app).get('/api/word-groups').set(bearer(token)).query({ classId, ...(studentId ? { studentId } : {}) })

  it('a student makes a group; names are unique per student; the teacher cannot make one', async () => {
    const res = await request(app).post('/api/word-groups').set(bearer(an)).send({ classId, name: '  Con   vật ', emoji: '🐾' })
    expect(res.status).toBe(201)
    expect(res.body.data).toMatchObject({ name: 'Con vật', emoji: '🐾', words: [] })
    groupId = res.body.data.id
    const dup = await request(app).post('/api/word-groups').set(bearer(an)).send({ classId, name: 'CON VẬT' })
    expect(dup.status).toBe(400)
    expect(dup.body.message).toBe('Em đã có nhóm tên này rồi.')
    // Another student may use the same name.
    expect((await request(app).post('/api/word-groups').set(bearer(binh)).send({ classId, name: 'Con vật' })).status).toBe(201)
    expect((await request(app).post('/api/word-groups').set(bearer(teacher)).send({ classId, name: 'Cô' })).status).toBe(403)
    expect((await request(app).post('/api/word-groups').set(bearer(an)).send({ classId, name: 'x', emoji: '💣' })).status).toBe(400)
  })
  it('adds words of ANY day the student can see; refuses others; two adds at once both land', async () => {
    const res = await request(app).post(`/api/word-groups/${groupId}/words`).set(bearer(an))
      .send({ wordIds: [ids.cat, ids.dog, ids.jump, ids.swim, ids.bird, ids.cat] })
    expect(res.body.data).toMatchObject({ added: 3, alreadyIn: 0, notVisible: 2 })
    expect(res.body.data.group.words.map((w: { word: string }) => w.word)).toEqual(['cat', 'dog', 'jump'])
    await Promise.all([
      request(app).post(`/api/word-groups/${groupId}/words`).set(bearer(an)).send({ wordIds: [ids.water] }),
      request(app).post(`/api/word-groups/${groupId}/words`).set(bearer(an)).send({ wordIds: [ids.happy] }),
    ])
    const after = (await groupsOf(an)).body.data[0]
    expect(after.words.map((w: { word: string }) => w.word).sort()).toEqual(['cat', 'dog', 'happy', 'jump', 'water'])
  })
  it('only the owner changes it: not the teacher, not another student', async () => {
    expect((await request(app).post(`/api/word-groups/${groupId}/words`).set(bearer(teacher)).send({ wordIds: [ids.run] })).status).toBe(403)
    expect((await request(app).post(`/api/word-groups/${groupId}/words`).set(bearer(binh)).send({ wordIds: [ids.run] })).status).toBe(403)
    expect((await request(app).put(`/api/word-groups/${groupId}`).set(bearer(teacher)).send({ name: 'Cô đổi' })).status).toBe(403)
    expect((await request(app).delete(`/api/word-groups/${groupId}`).set(bearer(binh))).status).toBe(403)
    const renamed = await request(app).put(`/api/word-groups/${groupId}`).set(bearer(an)).send({ name: 'Động vật', emoji: '🌳' })
    expect(renamed.body.data).toMatchObject({ name: 'Động vật', emoji: '🌳' })
  })
  it('the teacher reads one student’s groups; a student reads only their own', async () => {
    const t = await groupsOf(teacher, anId)
    expect(t.status).toBe(200)
    expect(t.body.data.map((g: { name: string }) => g.name)).toEqual(['Động vật'])
    expect((await groupsOf(teacher)).status).toBe(400)
    expect((await groupsOf(otherTeacher, anId)).status).toBe(403)
    // Bình asks for An's groups: gets Bình's own.
    const b = await groupsOf(binh, anId)
    expect(b.body.data.map((g: { name: string; words: unknown[] }) => [g.name, g.words.length])).toEqual([['Con vật', 0]])
  })
  it('study a group: its words, of any day; someone else’s group is not found', async () => {
    const res = await request(app).get(`/api/classes/${classId}/study-items`).set(bearer(an)).query({ groupId })
    expect(res.body.data.mode).toBe('group')
    expect(res.body.data.items.map((w: { word: string }) => w.word).sort()).toEqual(['cat', 'dog', 'happy', 'jump', 'water'])
    expect((await request(app).get(`/api/classes/${classId}/study-items`).set(bearer(binh)).query({ groupId })).status).toBe(404)
  })
  it('a word taken out of the group, or deleted from the class, leaves the group', async () => {
    const out = await request(app).delete(`/api/word-groups/${groupId}/words/${ids.dog}`).set(bearer(an))
    expect(out.body.data.words.map((w: { word: string }) => w.word)).not.toContain('dog')
    expect((await request(app).get('/api/vocab-words').set(bearer(teacher)).query({ classId, date: '2026-12-01' })).body.data).toHaveLength(1) // the word itself stays
    await request(app).delete(`/api/vocab-words/${ids.water}`).set(bearer(teacher))
    const g = (await groupsOf(an)).body.data[0]
    expect(g.words.map((w: { word: string }) => w.word).sort()).toEqual(['cat', 'happy', 'jump'])
  })
  it('all the student’s words of every day, for the picker (newest day first)', async () => {
    const res = await request(app).get('/api/vocab-words').set(bearer(an)).query({ classId })
    const words = res.body.data.map((w: { word: string }) => w.word)
    expect(words).toContain('dog')
    expect(words).toContain('jump')
    expect(words).not.toContain('swim') // Bình's notebook
    expect(res.body.data[res.body.data.length - 1].word).toBe('dog') // 01/12 after 07/12
  })
  it('deleting a group keeps the words; a student who left can no longer change groups', async () => {
    const extra = await request(app).post('/api/word-groups').set(bearer(an)).send({ classId, name: 'Tạm' })
    expect((await request(app).delete(`/api/word-groups/${extra.body.data.id}`).set(bearer(an))).status).toBe(200)
    expect((await request(app).get('/api/vocab-words').set(bearer(an)).query({ classId, date: DAY })).body.data.map((w: { word: string }) => w.word)).toContain('cat')
    await request(app).delete(`/api/classes/${classId}/students/${anId}`).set(bearer(teacher))
    expect((await request(app).put(`/api/word-groups/${groupId}`).set(bearer(an)).send({ name: 'Sau khi rời' })).status).toBe(403)
    // The removed student is no longer in the report.
    expect((await report(teacher)).body.data.students.map((s: { id: string }) => s.id)).toEqual([binhId])
  })
})
