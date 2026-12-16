/**
 * Who may do what — every API route tried by 6 roles:
 *   anon (not signed in) · tA (teacher of class A) · tB (teacher of another class)
 *   sA (student of A) · sB (student of another class) · gone (was in A, removed by the teacher).
 * 'ok' = 2xx; 'no' = 401 / 403 / 404 (refused, nothing written, nothing leaked).
 * Then: what each role SEES in lists (no student of another class, no removed student).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import request from 'supertest'
import type { Express } from 'express'
import { bearer, createClass, signUpStudent, signUpTeacher, startTestApp } from './testing/testApp.js'
import { Box } from './models/Box.js'
import { addDays, dayInZone } from './utils/srsRules.js'

type Role = 'anon' | 'tA' | 'tB' | 'sA' | 'sB' | 'gone'
const ROLES: Role[] = ['anon', 'tA', 'tB', 'sA', 'sB', 'gone']
type Want = 'ok' | 'no'

let app: Express
let stop: () => Promise<void>
const tok: Record<Role, string> = { anon: '', tA: '', tB: '', sA: '', sB: '', gone: '' }
const id: Record<string, string> = {}
const TODAY = dayInZone(new Date())
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1]).toString('base64')
let n = 0
const answerId = () => `role-${Date.now().toString(36)}-${n++}`
const inHours = (h: number) => new Date(Date.now() + h * 3600_000).toISOString()
let goneBefore: { total: number; today: number } = { total: 0, today: 0 }

function call(role: Role, method: 'get' | 'post' | 'put' | 'patch' | 'delete', path: string, body?: object, query?: object) {
  let r = request(app)[method](`/api${path}`)
  if (role !== 'anon') r = r.set(bearer(tok[role]))
  if (query) r = r.query(query)
  return body ? r.send(body) : r
}

beforeAll(async () => {
  ({ app, stop } = await startTestApp())
  const ta = await signUpTeacher(app, 'a@a.vn', 'Cô A')
  const tb = await signUpTeacher(app, 'b@a.vn', 'Cô B')
  tok.tA = ta.accessToken; tok.tB = tb.accessToken
  const A = await createClass(app, tok.tA, 'Lớp A')
  const B = await createClass(app, tok.tB, 'Lớp B')
  id.A = A.id; id.B = B.id; id.codeA = A.joinCode
  const sa = await signUpStudent(app, A.joinCode, 'sa.em', 'Em A')
  const sb = await signUpStudent(app, B.joinCode, 'sb.em', 'Em B')
  const gone = await signUpStudent(app, A.joinCode, 'gone.em', 'Em Đã Rời')
  tok.sA = sa.accessToken; tok.sB = sb.accessToken; tok.gone = gone.accessToken
  id.sA = sa.user.id; id.sB = sb.user.id; id.gone = gone.user.id

  const add = async (role: Role, classId: string, scope: string, kind: string, words: string[], studentId?: string) => {
    const r = await call(role, 'post', '/vocab-words', { classId, date: TODAY, scope, kind, studentId, items: words.map((word) => ({ word, meaning: `nghĩa ${word}` })) })
    if (r.status !== 201) throw new Error(`vocab ${r.status} ${JSON.stringify(r.body)}`)
    return r.body.data.added.map((w: { id: string }) => w.id) as string[]
  }
  ;[id.wA, id.wA2, id.wA3, id.wDel] = await add('tA', id.A, 'class', 'lesson', ['cat', 'dog', 'sun', 'tree'])
  ;[id.wB] = await add('tB', id.B, 'class', 'lesson', ['bird'])
  ;[id.noteA] = await add('sA', id.A, 'student', 'notMemorized', ['moon'], id.sA)
  ;[id.noteGone] = await add('gone', id.A, 'student', 'notMemorized', ['star'], id.gone)

  const group = async (role: Role, name: string) => {
    const r = await call(role, 'post', '/word-groups', { classId: id.A, name })
    if (r.status !== 201) throw new Error(`group ${r.status} ${JSON.stringify(r.body)}`)
    return r.body.data.id as string
  }
  id.gA = await group('sA', 'Động vật')
  id.gGone = await group('gone', 'Của em đã rời')

  const hw = await call('tA', 'post', '/assignments', { classId: id.A, date: TODAY, kind: 'photo', instructions: 'Chụp vở bài 3.', dueAt: inHours(30) })
  if (hw.status !== 201) throw new Error(`hw ${hw.status} ${JSON.stringify(hw.body)}`)
  id.hA = hw.body.data.id
  id.hA2 = (await call('tA', 'post', '/assignments', { classId: id.A, date: TODAY, kind: 'sentences', instructions: 'Đặt câu.', dueAt: inHours(30) })).body.data.id
  id.hB = (await call('tB', 'post', '/assignments', { classId: id.B, date: TODAY, kind: 'learnDay', dueAt: inHours(30) })).body.data.id
  const rep = await call('tA', 'post', `/classes/${id.A}/progress-reports`, { studentIds: [id.sA], days: 7, sections: ['stars'] })
  if (rep.status !== 201) throw new Error(`report ${rep.status} ${JSON.stringify(rep.body)}`)
  id.rA = rep.body.data[0].id; id.rTok = rep.body.data[0].token
  const photo = await call('sA', 'post', `/assignments/${id.hA}/submission-photos`, { data: JPEG })
  if (photo.status !== 201) throw new Error(`photo ${photo.status} ${JSON.stringify(photo.body)}`)
  id.pA = photo.body.data.id
  const sub = await call('sA', 'put', `/assignments/${id.hA}/submission`, {})
  if (sub.status !== 200) throw new Error(`hand-in ${sub.status} ${JSON.stringify(sub.body)}`)
  id.subA = sub.body.data.id
  const gonePhoto = await call('gone', 'post', `/assignments/${id.hA}/submission-photos`, { data: JPEG })
  id.pGone = gonePhoto.body.data.id

  const now = new Date()
  id.boxA = String((await Box.create({ studentId: id.sA, classId: id.A, key: 'test:a', reason: 'dayComplete', tier: 'common', earnedAt: now }))._id)
  id.boxGone = String((await Box.create({ studentId: id.gone, classId: id.A, key: 'test:g', reason: 'dayComplete', tier: 'common', earnedAt: now }))._id)

  // Some study so lists have something in them.
  await call('sA', 'post', '/reviews', { answerId: answerId(), wordId: id.wA, mode: 'typing', correct: true, msSpent: 800 })
  await call('gone', 'post', '/reviews', { answerId: answerId(), wordId: id.wA, mode: 'typing', correct: true, msSpent: 800 })

  // The student who will be removed hands in on time first: +20 ⭐ that must stay theirs.
  const goneIn = await call('gone', 'put', `/assignments/${id.hA}/submission`, {})
  if (goneIn.status !== 200) throw new Error(`gone hand-in ${goneIn.status}`)
  goneBefore = (await call('gone', 'get', '/me/points')).body.data

  // Timed tests (đợt 13.3): one in A that sA and the student to be removed started, one nobody started.
  const testBody = { title: 'Kiểm tra A', dates: [TODAY], questionCount: 3, kinds: ['typing'], minutes: 10, opensAt: new Date(Date.now() - 60_000).toISOString(), closesAt: inHours(3) }
  const tst = await call('tA', 'post', `/classes/${id.A}/tests`, testBody)
  if (tst.status !== 201) throw new Error(`test ${tst.status} ${JSON.stringify(tst.body)}`)
  id.testA = tst.body.data.id
  id.testDel = (await call('tA', 'post', `/classes/${id.A}/tests`, { ...testBody, title: 'Để xóa' })).body.data.id
  id.attA = (await call('sA', 'post', `/tests/${id.testA}/attempts`)).body.data.id
  id.attGone = (await call('gone', 'post', `/tests/${id.testA}/attempts`)).body.data.id
  if (!id.attA || !id.attGone) throw new Error('test attempts not started')

  // "Em tự học" (đợt 13.5): a goal and a hand-in of sA's own, and of the student to be removed.
  const promise = { kind: 'dailyWords', from: TODAY, to: addDays(TODAY, 2), perDay: 5 }
  const goalA = await call('sA', 'post', `/classes/${id.A}/goals`, { ...promise, clientId: answerId() })
  if (goalA.status !== 201) throw new Error(`goal ${goalA.status} ${JSON.stringify(goalA.body)}`)
  id.goalA = goalA.body.data.goals[0].id
  id.goalGone = (await call('gone', 'post', `/classes/${id.A}/goals`, { ...promise, clientId: answerId() })).body.data.goals[0].id
  const work = await call('sA', 'post', `/classes/${id.A}/self-works`, { clientId: answerId(), title: 'Vở của em A', photos: [{ data: JPEG }] })
  if (work.status !== 201) throw new Error(`self work ${work.status} ${JSON.stringify(work.body)}`)
  id.workA = work.body.data.id; id.pSelf = work.body.data.photos[0].id
  await call('gone', 'post', `/classes/${id.A}/self-works`, { clientId: answerId(), title: 'Của em đã rời', text: 'x' })

  const removed = await call('tA', 'delete', `/classes/${id.A}/students/${id.gone}`)
  if (removed.status !== 200) throw new Error(`remove ${removed.status}`)
}, 180_000)
afterAll(async () => { await stop() })

interface Row { name: string; method: 'get' | 'post' | 'put' | 'patch' | 'delete'; path: () => string; body?: (role: Role) => object; query?: () => object; want: Partial<Record<Role, Want>> }
const T = (tA: Want, tB: Want, sA: Want, sB: Want, gone: Want, anon: Want = 'no') => ({ anon, tA, tB, sA, sB, gone })

// Read-only or idempotent calls: every role tries them on the SAME object.
const READS: Row[] = [
  { name: 'list my classes', method: 'get', path: () => '/classes', want: T('ok', 'ok', 'ok', 'ok', 'ok') },
  { name: 'me', method: 'get', path: () => '/auth/me', want: T('ok', 'ok', 'ok', 'ok', 'ok') },
  { name: 'join-code preview (public)', method: 'get', path: () => `/join-codes/${id.codeA}`, want: T('ok', 'ok', 'ok', 'ok', 'ok', 'ok') },
  { name: 'class A', method: 'get', path: () => `/classes/${id.A}`, want: T('ok', 'no', 'ok', 'no', 'no') },
  { name: 'vocab days of A', method: 'get', path: () => `/classes/${id.A}/vocab-days`, want: T('ok', 'no', 'ok', 'no', 'no') },
  { name: 'words of A', method: 'get', path: () => '/vocab-words', query: () => ({ classId: id.A, date: TODAY }), want: T('ok', 'no', 'ok', 'no', 'no') },
  { name: "sA's notebook", method: 'get', path: () => '/vocab-words', query: () => ({ classId: id.A, date: TODAY, studentId: id.sA }), want: T('ok', 'no', 'ok', 'no', 'no') },
  { name: 'dictionary', method: 'get', path: () => '/dictionary-entries', query: () => ({ words: 'cat' }), want: T('ok', 'ok', 'ok', 'ok', 'ok') },
  { name: 'study items A', method: 'get', path: () => `/classes/${id.A}/study-items`, query: () => ({ date: TODAY }), want: T('no', 'no', 'ok', 'no', 'no') },
  { name: 'my progress A', method: 'get', path: () => `/classes/${id.A}/my-progress`, want: T('no', 'no', 'ok', 'no', 'no') },
  { name: 'speed review A', method: 'get', path: () => `/classes/${id.A}/speed-review`, want: T('no', 'no', 'ok', 'no', 'no') },
  { name: 'leaderboard A', method: 'get', path: () => `/classes/${id.A}/leaderboard`, want: T('ok', 'no', 'ok', 'no', 'no') },
  { name: 'yard A', method: 'get', path: () => `/classes/${id.A}/yard`, want: T('ok', 'no', 'ok', 'no', 'no') },
  { name: 'my points', method: 'get', path: () => '/me/points', want: T('no', 'no', 'ok', 'ok', 'ok') },
  { name: 'my boxes', method: 'get', path: () => '/boxes', want: T('no', 'no', 'ok', 'ok', 'ok') },
  { name: 'sort items A', method: 'get', path: () => `/classes/${id.A}/pos-sort-items`, query: () => ({ date: TODAY }), want: T('no', 'no', 'ok', 'no', 'no') },
  { name: 'sort report A', method: 'get', path: () => `/classes/${id.A}/pos-sort-report`, want: T('ok', 'no', 'no', 'no', 'no') },
  { name: 'groups A (own)', method: 'get', path: () => '/word-groups', query: () => ({ classId: id.A }), want: { anon: 'no', sA: 'ok', sB: 'no', gone: 'no' } },
  { name: "sA's groups", method: 'get', path: () => '/word-groups', query: () => ({ classId: id.A, studentId: id.sA }), want: T('ok', 'no', 'ok', 'no', 'no') },
  { name: 'assignments A', method: 'get', path: () => `/classes/${id.A}/assignments`, want: T('ok', 'no', 'ok', 'no', 'no') },
  { name: 'homework board A', method: 'get', path: () => `/classes/${id.A}/homework-board`, query: () => ({ date: TODAY }), want: T('ok', 'no', 'no', 'no', 'no') },
  { name: 'my homework', method: 'get', path: () => '/me/homework', want: T('no', 'no', 'ok', 'ok', 'ok') },
  { name: 'assignment hA', method: 'get', path: () => `/assignments/${id.hA}`, want: T('ok', 'no', 'ok', 'no', 'no') },
  { name: 'homework follow-ups A', method: 'get', path: () => `/classes/${id.A}/homework-followups`, want: T('ok', 'no', 'no', 'no', 'no') },
  { name: 'activity log of A', method: 'get', path: () => `/classes/${id.A}/activity-logs`, want: T('ok', 'no', 'no', 'no', 'no') },
  { name: "sA's record in A", method: 'get', path: () => `/classes/${id.A}/students/${id.sA}/record?days=7`, want: T('ok', 'no', 'no', 'no', 'no') },
  { name: "sA's answers in A", method: 'get', path: () => `/classes/${id.A}/students/${id.sA}/answers?from=${Date.now() - 86400000}&to=${Date.now()}`, want: T('ok', 'no', 'no', 'no', 'no') },
  { name: "activity log of A, sA's lines", method: 'get', path: () => `/classes/${id.A}/activity-logs?studentId=${id.sA}`, want: T('ok', 'no', 'no', 'no', 'no') },
  { name: 'progress preview of sA', method: 'get', path: () => `/classes/${id.A}/progress-preview`, query: () => ({ studentId: id.sA, days: 7 }), want: T('ok', 'no', 'no', 'no', 'no') },
  { name: 'progress reports of A', method: 'get', path: () => `/classes/${id.A}/progress-reports`, want: T('ok', 'no', 'no', 'no', 'no') },
  { name: "sA's report link (whoever has it)", method: 'get', path: () => `/shared-reports/${id.rTok}`, want: T('ok', 'ok', 'ok', 'ok', 'ok', 'ok') },
  { name: 'submissions of hA', method: 'get', path: () => `/assignments/${id.hA}/submissions`, want: T('ok', 'no', 'no', 'no', 'no') },
  { name: 'submission photo, bad signature', method: 'get', path: () => `/submission-photos/${id.pA}`, query: () => ({ s: 'x'.repeat(20) }), want: T('no', 'no', 'no', 'no', 'no') },
  { name: 'word picture, bad signature', method: 'get', path: () => `/word-images/${id.wA}`, query: () => ({ s: 'x'.repeat(20) }), want: T('no', 'no', 'no', 'no', 'no') },
  { name: 'monitoring A', method: 'get', path: () => `/classes/${id.A}/monitoring`, want: T('ok', 'no', 'no', 'no', 'no') },
  { name: 'weekly check A', method: 'get', path: () => `/classes/${id.A}/weekly-checks`, want: T('ok', 'no', 'no', 'no', 'no') },
  { name: 'push key', method: 'get', path: () => '/push-key', want: T('ok', 'ok', 'ok', 'ok', 'ok') },
  { name: 'tests of A', method: 'get', path: () => `/classes/${id.A}/tests`, want: T('ok', 'no', 'ok', 'no', 'no') },
  { name: 'results of test A', method: 'get', path: () => `/tests/${id.testA}/results`, want: T('ok', 'no', 'no', 'no', 'no') },
  { name: "sA's test attempt", method: 'get', path: () => `/test-attempts/${id.attA}`, want: T('no', 'no', 'ok', 'no', 'no') },
  { name: 'goals of A', method: 'get', path: () => `/classes/${id.A}/goals`, want: T('ok', 'no', 'ok', 'no', 'no') },
  { name: 'self-made hand-ins of A', method: 'get', path: () => `/classes/${id.A}/self-works`, want: T('ok', 'no', 'ok', 'no', 'no') },
  // Their own work: a removed student still sees their own result (nothing of anybody else).
  { name: "gone's own test attempt", method: 'get', path: () => `/test-attempts/${id.attGone}`, want: T('no', 'no', 'no', 'no', 'ok') },
]

// Writes: ONLY the refused roles try them here (a refused call must change nothing);
// the allowed role is tried once at the end of its row, on a throw-away object.
const WRITES: Row[] = [
  { name: 'rename class A', method: 'put', path: () => `/classes/${id.A}`, body: () => ({ name: 'Lớp A' }), want: T('ok', 'no', 'no', 'no', 'no') },
  { name: 'turn leaderboard of A', method: 'put', path: () => `/classes/${id.A}`, body: () => ({ leaderboardOn: true }), want: T('ok', 'no', 'no', 'no', 'no') },
  { name: 'remove sA from A', method: 'delete', path: () => `/classes/${id.A}/students/${id.sA}`, want: { anon: 'no', tB: 'no', sA: 'no', sB: 'no', gone: 'no' } },
  { name: "reset sA's password", method: 'put', path: () => `/classes/${id.A}/students/${id.sA}/password`, body: () => ({ password: '654321' }), want: { anon: 'no', tB: 'no', sA: 'no', sB: 'no', gone: 'no' } },
  { name: "new login card for sA", method: 'post', path: () => `/classes/${id.A}/login-cards`, body: () => ({ studentIds: [id.sA] }), want: { anon: 'no', tB: 'no', sA: 'no', sB: 'no', gone: 'no' } },
  { name: "sA's secret animal", method: 'put', path: () => `/classes/${id.A}/students/${id.sA}/picture`, body: () => ({ picture: 'cu-chu' }), want: { anon: 'no', tB: 'no', sA: 'no', sB: 'no', gone: 'no' } },
  { name: 'add a class word to A', method: 'post', path: () => '/vocab-words', body: () => ({ classId: id.A, date: TODAY, scope: 'class', kind: 'lesson', items: [{ word: 'rain', meaning: 'mưa' }] }), want: T('ok', 'no', 'no', 'no', 'no') },
  { name: "add to sA's notebook", method: 'post', path: () => '/vocab-words', body: () => ({ classId: id.A, date: TODAY, scope: 'student', kind: 'notMemorized', studentId: id.sA, items: [{ word: 'wind', meaning: 'gió' }] }), want: { anon: 'no', tB: 'no', sB: 'no', gone: 'no' } },
  { name: 'edit class word wA', method: 'put', path: () => `/vocab-words/${id.wA}`, body: () => ({ meaning: 'con mèo' }), want: T('ok', 'no', 'no', 'no', 'no') },
  { name: "edit sA's own note", method: 'put', path: () => `/vocab-words/${id.noteA}`, body: () => ({ meaning: 'mặt trăng' }), want: T('ok', 'no', 'ok', 'no', 'no') },
  { name: "edit gone's own note", method: 'put', path: () => `/vocab-words/${id.noteGone}`, body: () => ({ meaning: 'ngôi sao' }), want: { anon: 'no', tB: 'no', sA: 'no', sB: 'no', gone: 'no' } },
  { name: 'delete class word', method: 'delete', path: () => `/vocab-words/${id.wDel}`, want: T('ok', 'no', 'no', 'no', 'no') },
  { name: 'picture for wA', method: 'put', path: () => `/vocab-words/${id.wA}/image`, body: () => ({ data: JPEG }), want: { anon: 'no', tB: 'no', sA: 'no', sB: 'no', gone: 'no' } },
  { name: 'emoji fill A', method: 'post', path: () => `/classes/${id.A}/emoji-fills`, body: () => ({ date: TODAY }), want: T('ok', 'no', 'no', 'no', 'no') },
  { name: 'dictionary fill A', method: 'post', path: () => `/classes/${id.A}/dictionary-fills`, body: () => ({ date: TODAY }), want: { anon: 'no', tB: 'no', sB: 'no', gone: 'no' } },
  { name: 'new join code A', method: 'post', path: () => `/classes/${id.A}/join-code`, want: { anon: 'no', tB: 'no', sA: 'no', sB: 'no', gone: 'no' } },
  { name: 'review a word of A', method: 'post', path: () => '/reviews', body: () => ({ answerId: answerId(), wordId: id.wA2, mode: 'typing', correct: true, msSpent: 700 }), want: T('no', 'no', 'ok', 'no', 'no') },
  { name: 'review a word of B', method: 'post', path: () => '/reviews', body: () => ({ answerId: answerId(), wordId: id.wB, mode: 'typing', correct: true, msSpent: 700 }), want: { anon: 'no', tA: 'no', tB: 'no', sA: 'no', gone: 'no' } },
  { name: "review sA's own note", method: 'post', path: () => '/reviews', body: () => ({ answerId: answerId(), wordId: id.noteA, mode: 'typing', correct: true, msSpent: 700 }), want: { anon: 'no', tA: 'no', tB: 'no', sB: 'no', gone: 'no' } },
  { name: 'speed round in A', method: 'post', path: () => '/speed-rounds', body: () => ({ answerId: answerId(), classId: id.A, answers: [], msPlayed: 60_000 }), want: T('no', 'no', 'ok', 'no', 'no') },
  { name: 'sort answer on wA', method: 'post', path: () => '/pos-sort-answers', body: () => ({ answerId: answerId(), wordId: id.wA, chosen: 'noun', msSpent: 600 }), want: T('no', 'no', 'ok', 'no', 'no') },
  { name: 'avatar frame (none)', method: 'put', path: () => '/me/avatar-frame', body: () => ({ frame: null }), want: T('no', 'no', 'ok', 'ok', 'ok') },
  { name: 'daily goal', method: 'put', path: () => '/me/daily-goal', body: () => ({ goal: 100 }), want: T('no', 'no', 'ok', 'ok', 'ok') },
  { name: "open sA's box", method: 'post', path: () => `/boxes/${id.boxA}/opening`, want: { anon: 'no', tA: 'no', tB: 'no', sB: 'no', gone: 'no' } },
  { name: "open gone's own box", method: 'post', path: () => `/boxes/${id.boxGone}/opening`, want: { anon: 'no', tA: 'no', tB: 'no', sA: 'no', sB: 'no' } },
  { name: 'new group in A', method: 'post', path: () => '/word-groups', body: () => ({ classId: id.A, name: 'Mới' }), want: { anon: 'no', tA: 'no', tB: 'no', sB: 'no', gone: 'no' } },
  { name: "rename sA's group", method: 'put', path: () => `/word-groups/${id.gA}`, body: () => ({ name: 'Con vật' }), want: T('no', 'no', 'ok', 'no', 'no') },
  { name: "words into sA's group", method: 'post', path: () => `/word-groups/${id.gA}/words`, body: () => ({ wordIds: [id.wA] }), want: T('no', 'no', 'ok', 'no', 'no') },
  { name: "rename gone's group", method: 'put', path: () => `/word-groups/${id.gGone}`, body: () => ({ name: 'x' }), want: { anon: 'no', tA: 'no', tB: 'no', sA: 'no', sB: 'no', gone: 'no' } },
  { name: "delete sA's group", method: 'delete', path: () => `/word-groups/${id.gA}`, want: { anon: 'no', tA: 'no', tB: 'no', sB: 'no', gone: 'no' } },
  { name: 'give homework in A', method: 'post', path: () => '/assignments', body: () => ({ classId: id.A, date: TODAY, kind: 'listenDay', dueAt: inHours(30) }), want: { anon: 'no', tB: 'no', sA: 'no', sB: 'no', gone: 'no' } },
  { name: 'give a basket in A', method: 'post', path: () => `/classes/${id.A}/assignments`, body: () => ({ date: TODAY, dueAt: inHours(30), items: [{ kind: 'photo', instructions: 'Bài 5.' }] }), want: { anon: 'no', tB: 'no', sA: 'no', sB: 'no', gone: 'no' } },
  { name: 'make report links in A', method: 'post', path: () => `/classes/${id.A}/progress-reports`, body: () => ({ studentIds: [id.sA], days: 7, sections: ['stars'] }), want: { anon: 'no', tB: 'no', sA: 'no', sB: 'no', gone: 'no' } },
  { name: "take back sA's link", method: 'delete', path: () => `/progress-reports/${id.rA}`, want: { anon: 'no', tB: 'no', sA: 'no', sB: 'no', gone: 'no' } },
  { name: 'edit hA', method: 'put', path: () => `/assignments/${id.hA}`, body: () => ({ instructions: 'Chụp vở bài 3 nhé.' }), want: T('ok', 'no', 'no', 'no', 'no') },
  { name: 'delete hA2', method: 'delete', path: () => `/assignments/${id.hA2}`, want: { anon: 'no', tB: 'no', sA: 'no', sB: 'no', gone: 'no' } },
  { name: 'hand in hA2', method: 'put', path: () => `/assignments/${id.hA2}/submission`, body: () => ({ text: 'I like cats.' }), want: T('no', 'no', 'ok', 'no', 'no') },
  { name: 'photo for hA', method: 'post', path: () => `/assignments/${id.hA}/submission-photos`, body: () => ({ data: JPEG }), want: { anon: 'no', tA: 'no', tB: 'no', sB: 'no', gone: 'no' } },
  { name: 'homework of B', method: 'put', path: () => `/assignments/${id.hB}/submission`, body: () => ({ text: 'x' }), want: { anon: 'no', tA: 'no', tB: 'no', sA: 'no', gone: 'no' } },
  { name: "delete sA's photo", method: 'delete', path: () => `/submission-photos/${id.pA}`, want: { anon: 'no', tA: 'no', tB: 'no', sB: 'no', gone: 'no' } },
  { name: "delete gone's photo", method: 'delete', path: () => `/submission-photos/${id.pGone}`, want: { anon: 'no', tA: 'no', tB: 'no', sA: 'no', sB: 'no', gone: 'no' } },
  { name: "grade sA's hand-in", method: 'put', path: () => `/submissions/${id.subA}/grade`, body: () => ({ score: 9 }), want: T('ok', 'no', 'no', 'no', 'no') },
  { name: 'set a test in A', method: 'post', path: () => `/classes/${id.A}/tests`, body: () => ({ title: 'Mới', dates: [TODAY], questionCount: 3, kinds: ['typing'], minutes: 10, opensAt: new Date().toISOString(), closesAt: inHours(3) }), want: T('ok', 'no', 'no', 'no', 'no') },
  { name: 'rename test A', method: 'patch', path: () => `/tests/${id.testA}`, body: () => ({ title: 'Kiểm tra A (đổi tên)' }), want: T('ok', 'no', 'no', 'no', 'no') },
  { name: 'delete the untouched test', method: 'delete', path: () => `/tests/${id.testDel}`, want: T('ok', 'no', 'no', 'no', 'no') },
  { name: 'start test A', method: 'post', path: () => `/tests/${id.testA}/attempts`, want: T('no', 'no', 'ok', 'no', 'no') },
  { name: "answer in sA's attempt", method: 'put', path: () => `/test-attempts/${id.attA}/answers/0`, body: () => ({ given: 'cat', msSpent: 1000 }), want: T('no', 'no', 'ok', 'no', 'no') },
  { name: "hand in sA's attempt", method: 'post', path: () => `/test-attempts/${id.attA}/finish`, want: T('no', 'no', 'ok', 'no', 'no') },
  { name: 'set a goal in A', method: 'post', path: () => `/classes/${id.A}/goals`, body: () => ({ clientId: answerId(), kind: 'listenDay', lessonDate: TODAY, to: TODAY }), want: T('no', 'no', 'ok', 'no', 'no') },
  { name: "stop sA's goal", method: 'patch', path: () => `/goals/${id.goalA}`, body: () => ({ stopped: true }), want: T('no', 'no', 'ok', 'no', 'no') },
  { name: "stop gone's goal", method: 'patch', path: () => `/goals/${id.goalGone}`, body: () => ({ stopped: true }), want: T('no', 'no', 'no', 'no', 'no') },
  { name: 'hand in on their own in A', method: 'post', path: () => `/classes/${id.A}/self-works`, body: () => ({ clientId: answerId(), title: 'Viết câu', text: 'I like cats.' }), want: T('no', 'no', 'ok', 'no', 'no') },
  { name: "review sA's self-made hand-in", method: 'put', path: () => `/self-works/${id.workA}/review`, body: () => ({ score: 9, comment: 'Tốt' }), want: T('ok', 'no', 'no', 'no', 'no') },
  { name: 'take a photo out of a self-made hand-in (nobody can)', method: 'delete', path: () => `/submission-photos/${id.pSelf}`, want: T('no', 'no', 'no', 'no', 'no') },
  { name: 'push subscribe', method: 'post', path: () => '/push-subscriptions', body: () => ({ endpoint: 'https://push.example/abc', keys: { p256dh: 'k', auth: 'a' } }), want: { anon: 'no', tA: 'no', tB: 'no' } },
]

const isOk = (s: number) => s >= 200 && s < 300
const isNo = (s: number) => s === 401 || s === 403 || s === 404

describe('role matrix — reads', () => {
  for (const row of READS) {
    it(row.name, async () => {
      const got: string[] = []
      for (const role of ROLES) {
        const want = row.want[role]
        if (!want) continue
        const r = await call(role, row.method, row.path(), row.body?.(role), row.query?.())
        if (want === 'ok' ? !isOk(r.status) : !isNo(r.status)) got.push(`${role}: want ${want}, got ${r.status} ${r.body?.message ?? ''}`)
      }
      expect(got).toEqual([])
    })
  }
})

describe('role matrix — writes (refused first, then the allowed role)', () => {
  for (const row of WRITES) {
    it(row.name, async () => {
      const got: string[] = []
      const order = ROLES.filter((r) => row.want[r] === 'no').concat(ROLES.filter((r) => row.want[r] === 'ok'))
      for (const role of order) {
        const want = row.want[role]!
        const r = await call(role, row.method, row.path(), row.body?.(role), row.query?.())
        if (want === 'ok' ? !isOk(r.status) : !isNo(r.status)) got.push(`${role}: want ${want}, got ${r.status} ${r.body?.message ?? ''}`)
      }
      expect(got).toEqual([])
    })
  }
})

describe('what each role sees', () => {
  const names = (list: { name?: string }[]) => list.map((x) => x.name)
  it('class lists: nobody sees a class they are not in', async () => {
    expect(names((await call('tB', 'get', '/classes')).body.data)).not.toContain('Lớp A')
    expect(names((await call('sB', 'get', '/classes')).body.data)).not.toContain('Lớp A')
    expect(names((await call('gone', 'get', '/classes')).body.data)).not.toContain('Lớp A')
    expect(names((await call('sA', 'get', '/classes')).body.data)).toEqual(['Lớp A'])
  })
  it('a removed student is gone from every list of the class', async () => {
    const lists = [
      JSON.stringify((await call('tA', 'get', `/classes/${id.A}`)).body.data),
      JSON.stringify((await call('tA', 'get', `/classes/${id.A}/leaderboard`)).body.data),
      JSON.stringify((await call('sA', 'get', `/classes/${id.A}/leaderboard`)).body.data),
      JSON.stringify((await call('sA', 'get', `/classes/${id.A}/yard`)).body.data),
      JSON.stringify((await call('tA', 'get', `/classes/${id.A}/monitoring`)).body.data),
      JSON.stringify((await call('tA', 'get', `/classes/${id.A}/homework-board`, undefined, { date: TODAY })).body.data),
      JSON.stringify((await call('tA', 'get', `/classes/${id.A}/pos-sort-report`)).body.data),
      JSON.stringify((await call('tA', 'get', `/classes/${id.A}/homework-followups`)).body.data),
      JSON.stringify((await call('tA', 'get', `/classes/${id.A}/goals`)).body.data),
      JSON.stringify((await call('tA', 'get', `/classes/${id.A}/self-works`)).body.data),
    ]
    for (const l of lists) expect(l).not.toContain('Em Đã Rời')
  })
  it('a student sees no other student’s notebook words', async () => {
    const r = await call('sA', 'get', '/vocab-words', undefined, { classId: id.A, date: TODAY, studentId: id.gone })
    expect(JSON.stringify(r.body)).not.toContain('star')
  })
  it('students never get passwords, usernames of classmates, or hidden keys', async () => {
    const r = JSON.stringify((await call('sA', 'get', `/classes/${id.A}`)).body)
    expect(r).not.toMatch(/passwordHash|gone\.em/)
    const lb = JSON.stringify((await call('sA', 'get', `/classes/${id.A}/leaderboard`)).body)
    expect(lb).not.toMatch(/passwordHash|username/)
    // The yard carries short names only — never the full name, a username or points.
    const yard = JSON.stringify((await call('sA', 'get', `/classes/${id.A}/yard`)).body)
    expect(yard).not.toMatch(/passwordHash|username|"name"|total|rank/)
  })
  it('the removed student keeps every ⭐ — the homework bonus of the class they left too', async () => {
    expect(goneBefore.total).toBeGreaterThanOrEqual(20)
    const pts = (await call('gone', 'get', '/me/points')).body.data
    expect(pts.total).toBe(goneBefore.total)
    expect(pts.today).toBe(goneBefore.today)
  })
})

describe('features talking to each other', () => {
  it('leaderboard off: students see an empty board, the teacher still sees everyone', async () => {
    expect((await call('tA', 'put', `/classes/${id.A}`, { leaderboardOn: false })).status).toBe(200)
    const st = (await call('sA', 'get', `/classes/${id.A}/leaderboard`)).body.data
    expect(st.on).toBe(false)
    expect(st.students).toEqual([])
    expect((await call('tA', 'get', `/classes/${id.A}/leaderboard`)).body.data.students.length).toBe(1)
    // The yard follows the same switch.
    expect((await call('sA', 'get', `/classes/${id.A}/yard`)).body.data).toMatchObject({ on: false, kids: [] })
    expect((await call('tA', 'get', `/classes/${id.A}/yard`)).body.data.kids.length).toBe(1)
    // ⭐ and the daily goal do not depend on the board.
    expect((await call('sA', 'get', '/me/points')).body.data.total).toBeGreaterThan(0)
    await call('tA', 'put', `/classes/${id.A}`, { leaderboardOn: true })
  })
  it('a group only takes words the student can see', async () => {
    const g = await call('sA', 'post', '/word-groups', { classId: id.A, name: 'Thử' })
    expect(g.status).toBe(201)
    const r = await call('sA', 'post', `/word-groups/${g.body.data.id}/words`, { wordIds: [id.wB, id.noteGone, id.wA3] })
    const list = (await call('sA', 'get', '/word-groups', undefined, { classId: id.A })).body.data
    const mine = list.find((x: { id: string }) => x.id === g.body.data.id)
    expect(JSON.stringify(mine)).not.toMatch(new RegExp(`${id.wB}|${id.noteGone}`))
    expect(r.status).toBeLessThan(300)
  })
  it('new join code: the old one stops working at once, the new one works', async () => {
    const old = id.codeA
    const fresh = (await call('tA', 'post', `/classes/${id.A}/join-code`)).body.data.joinCode as string
    expect(fresh).not.toBe(old)
    expect((await call('anon', 'get', `/join-codes/${old}`)).status).toBe(404)
    const signUp = { childName: 'Em Lạ', picture: 'cu-chu' }
    expect((await call('anon', 'post', '/auth/family-signups', { ...signUp, joinCode: old })).status).toBe(404)
    expect((await call('anon', 'get', `/join-codes/${fresh}`)).status).toBe(200)
    id.codeA = fresh
  })
  it('the removed student joins again: their notebook, group and ⭐ are all still there', async () => {
    const r = await call('gone', 'post', '/class-memberships', { joinCode: id.codeA })
    expect(r.status).toBe(201)
    const words = JSON.stringify((await call('gone', 'get', '/vocab-words', undefined, { classId: id.A, date: TODAY })).body)
    expect(words).toContain('star')
    const groups = JSON.stringify((await call('gone', 'get', '/word-groups', undefined, { classId: id.A })).body)
    expect(groups).toContain('Của em đã rời')
    expect((await call('gone', 'get', '/me/points')).body.data.total).toBe(goneBefore.total)
    expect(JSON.stringify((await call('tA', 'get', `/classes/${id.A}/leaderboard`)).body)).toContain('Em Đã Rời')
  })
  it('a closed class: nobody new can join, the students keep learning and handing in', async () => {
    expect((await call('tA', 'put', `/classes/${id.A}`, { archived: true })).status).toBe(200)
    expect((await call('anon', 'get', `/join-codes/${id.codeA}`)).status).toBe(404)
    expect((await call('sB', 'post', '/class-memberships', { joinCode: id.codeA })).status).toBe(404)
    expect((await call('sA', 'get', `/classes/${id.A}/study-items`, undefined, { date: TODAY })).status).toBe(200)
    expect((await call('sA', 'post', '/reviews', { answerId: answerId(), wordId: id.wA3, mode: 'typing', correct: true, msSpent: 500 })).status).toBe(201)
    const given = await call('tA', 'post', '/assignments', { classId: id.A, date: TODAY, kind: 'listenDay', dueAt: inHours(30) })
    expect(given.status).toBe(201)
    expect(JSON.stringify((await call('sA', 'get', '/me/homework')).body.data)).toContain(given.body.data.id)
    expect((await call('tA', 'get', `/classes/${id.A}/homework-board`, undefined, { date: TODAY })).status).toBe(200)
    await call('tA', 'put', `/classes/${id.A}`, { archived: false })
  })
  it('password reset: the old password stops working, the new one works', async () => {
    expect((await call('tA', 'put', `/classes/${id.A}/students/${id.sA}/password`, { password: '654321' })).status).toBe(200)
    expect((await call('anon', 'post', '/auth/sessions', { identifier: 'sa.em', password: '123456' })).status).toBe(401)
    expect((await call('anon', 'post', '/auth/sessions', { identifier: 'sa.em', password: '654321' })).status).toBe(200)
  })
})

describe('mascot sets → avatar frame', () => {
  const GARDEN = ['mam-xanh', 'be-nam', 'coc-com', 'keo-bong']
  const give = (studentId: string, mascots: string[]) => Box.insertMany(mascots.map((m, i) => ({
    studentId, key: `set:${m}:${i}:${Date.now()}`, reason: 'dayComplete', tier: 'common', earnedAt: new Date(), openedAt: new Date(), mascotId: m,
  })))
  it('a frame of a set not yet complete is refused', async () => {
    await give(id.sA, GARDEN.slice(0, 3))
    const r = await call('sA', 'put', '/me/avatar-frame', { frame: 'vuon-nho' })
    expect(r.status).toBe(400)
    expect(r.body.message).toMatch(/gom đủ bộ Khu vườn nhỏ/)
    expect((await call('sA', 'put', '/me/avatar-frame', { frame: 'khong-co' })).status).toBe(400)
    const boxes = (await call('sA', 'get', '/boxes')).body.data
    expect(boxes.sets.find((x: { id: string }) => x.id === 'vuon-nho')).toMatchObject({ have: 3, total: 4, complete: false })
    expect(boxes.avatar.frame).toBeNull()
  })
  it('the full set unlocks the frame: worn on the boxes page and on the class leaderboard', async () => {
    await give(id.sA, [GARDEN[3]])
    expect((await call('sA', 'put', '/me/avatar-frame', { frame: 'vuon-nho' })).status).toBe(200)
    const boxes = (await call('sA', 'get', '/boxes')).body.data
    expect(boxes.avatar.frame).toBe('vuon-nho')
    expect(boxes.sets.find((x: { id: string }) => x.id === 'vuon-nho').complete).toBe(true)
    const board = (await call('tA', 'get', `/classes/${id.A}/leaderboard`)).body.data.students
    expect(board.find((x: { id: string }) => x.id === id.sA).frame).toBe('vuon-nho')
    expect(board.filter((x: { id: string }) => x.id !== id.sA).every((x: { frame: unknown }) => x.frame === null)).toBe(true)
  })
  it('taking it off works; a teacher has no frame', async () => {
    expect((await call('sA', 'put', '/me/avatar-frame', { frame: null })).status).toBe(200)
    expect((await call('sA', 'get', '/boxes')).body.data.avatar.frame).toBeNull()
    expect((await call('tA', 'put', '/me/avatar-frame', { frame: 'vuon-nho' })).status).toBe(403)
  })
})
