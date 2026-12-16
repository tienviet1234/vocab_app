// Weekly check (đợt 13 bước 4): snapshot of last week, compared with the week before, "đang tụt"
// with reasons, teacher only, taken once and kept as it was.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import request from 'supertest'
import { Types } from 'mongoose'
import type { Express } from 'express'
import { bearer, createClass, signUpStudent, signUpTeacher, startTestApp } from './testing/testApp.js'
import { ReviewLog, WordProgress } from './models/Study.js'
import { SpeedRound } from './models/SpeedRound.js'
import { ActivityLog } from './models/ActivityLog.js'
import { User } from './models/User.js'
import { ClassModel } from './models/Class.js'
import { Assignment, Submission } from './models/Homework.js'
import { WeeklyCheck } from './models/WeeklyCheck.js'
import { takeAllWeeklyChecks, takeWeeklyChecks } from './services/weeklyCheck.js'
import { addDays, dayInZone } from './utils/srsRules.js'
import { daysOfWeek, lastFullWeek, weekEndMs, zoneMidnightMs } from './utils/weeklyRules.js'

let app: Express
let stop: () => Promise<void>
let teacher = '', other = '', anToken = ''
const sid: Record<string, string> = {}
let classId = '', class2 = ''
const W = lastFullWeek(dayInZone(new Date()))
const P = addDays(W, -7)
const oid = (s: string) => new Types.ObjectId(s)
let n = 0
const wordId = new Types.ObjectId()

/** `answers` answers on each of `weekdays` (0 = Monday) of the week `monday`, `right` correct. */
async function studied(student: string, cls: string, monday: string, weekdays: number[], answers = 10, right = answers) {
  const rows = []
  for (const i of weekdays) {
    const day = daysOfWeek(monday)[i]
    for (let k = 0; k < answers; k++) {
      rows.push({
        answerId: `wk-${n++}`, studentId: oid(student), classId: oid(cls), wordId, lessonDate: day, day, mode: 'typing',
        correct: k < right, msSpent: 6_000, boxAfter: 1, word: 'cat', meaning: 'con mèo', given: 'cat', answeredAt: null,
        createdAt: new Date(zoneMidnightMs(day) + 10 * 3_600_000),
      })
    }
  }
  if (rows.length) await ReviewLog.collection.insertMany(rows)
}
/** The student arrived in the class on `day` (12:00 center time). */
async function arrived(student: string, day: string) {
  const at = new Date(zoneMidnightMs(day) + 12 * 3_600_000)
  await ActivityLog.collection.updateMany({ studentId: oid(student) }, { $set: { createdAt: at } })
  await User.collection.updateOne({ _id: oid(student) }, { $set: { createdAt: at } })
}

beforeAll(async () => {
  ;({ app, stop } = await startTestApp())
  teacher = (await signUpTeacher(app, 'lan@a.vn')).accessToken
  other = (await signUpTeacher(app, 'hoa@a.vn', 'Cô Hoa')).accessToken
  const cls = await createClass(app, teacher, 'Lớp 1A')
  classId = cls.id
  for (const [key, name] of [['an', 'Nguyễn Văn An'], ['binh', 'Trần Thị Bình'], ['chi', 'Lê Minh Chi'], ['dung', 'Phạm Dũng']] as const) {
    const s = await signUpStudent(app, cls.joinCode, `${key}.wk`, name)
    sid[key] = s.user.id
    if (key === 'an') anToken = s.accessToken
  }
  for (const k of ['an', 'binh', 'chi']) await arrived(sid[k], '2026-01-05')
  await arrived(sid.dung, daysOfWeek(W)[3]) // Thursday of last week

  // An: every day both weeks, 90 % — fine.
  await studied(sid.an, classId, P, [0, 1, 2, 3, 4, 5, 6], 10, 9)
  await studied(sid.an, classId, W, [0, 1, 2, 3, 4, 5, 6], 10, 9)
  // Bình: 5 days the week before, only Monday last week.
  await studied(sid.binh, classId, P, [0, 1, 2, 3, 4], 10, 9)
  await studied(sid.binh, classId, W, [0], 10, 9)
  // Chi: every day, 90 % → 60 % (a speed round counts too).
  await studied(sid.chi, classId, P, [0, 1, 2, 3, 4, 5, 6], 10, 9)
  await studied(sid.chi, classId, W, [0, 1, 2, 3, 4, 5, 6], 10, 6)
  await SpeedRound.create({ roundId: `wk-${n++}`, studentId: oid(sid.chi), classId: oid(classId), day: daysOfWeek(W)[2], answered: 10, correct: 6, msPlayed: 60_000, newBest: false })
  // Dũng: arrived Thursday, studied every day since.
  await studied(sid.dung, classId, W, [3, 4, 5, 6], 10, 9)
  await WordProgress.collection.insertOne({ studentId: oid(sid.an), classId: oid(classId), wordId, box: 4, dueDate: '2099-01-01', correct: 3 })

  // Class 2: two photo homework due last Wednesday; Em hands one in on Saturday (late), nothing else.
  const c2 = await createClass(app, teacher, 'Lớp 2B')
  class2 = c2.id
  sid.em = (await signUpStudent(app, c2.joinCode, 'em.wk', 'Võ Thị Em')).user.id
  await arrived(sid.em, '2026-01-05')
  const due = new Date(zoneMidnightMs(daysOfWeek(W)[2]) + 21 * 3_600_000)
  const teacherId = (await User.findOne({ email: 'lan@a.vn' }, '_id').lean())!._id
  const [, , third] = await Assignment.insertMany([1, 2, 3].map((i) => ({
    classId: oid(class2), date: daysOfWeek(W)[0], kind: 'photo', instructions: `Bài ${i}`, dueAt: due, createdBy: teacherId,
    createdAt: new Date(zoneMidnightMs(daysOfWeek(W)[0]) + 9 * 3_600_000),
  })))
  await Submission.collection.insertOne({
    assignmentId: third._id, classId: oid(class2), studentId: oid(sid.em), text: '', photoIds: [], submittedAt: new Date(zoneMidnightMs(daysOfWeek(W)[5]) + 3_600_000),
    score: null, comment: '', gradedAt: null, handIns: [], gradeHistory: [],
  })
}, 120_000)
afterAll(async () => { await stop() })

const checks = (token: string, cls = classId, week?: string) =>
  request(app).get(`/api/classes/${cls}/weekly-checks`).query(week ? { week } : {}).set(bearer(token))
type Row = { studentId: string; name: string; inClass: boolean; reasons: { code: string; text: string }[]; stats: Record<string, number | null>; prev: Record<string, number | null> | null }
const row = (rows: Row[], key: string) => rows.find((r) => r.studentId === sid[key])!

describe('weekly check', () => {
  it('the week before taken by the Monday run is the one compared with', async () => {
    const cls = (await ClassModel.findById(classId, 'studentIds posBoxes').lean())!
    expect(await takeWeeklyChecks(cls, P)).toBe(3) // Dũng was not there yet
    const stored = await WeeklyCheck.findOne({ classId: oid(classId), studentId: oid(sid.an), week: P }).lean()
    expect(stored!.stats).toMatchObject({ studyDays: 7, mastered: 1 })
  })

  it('last week: the "đang tụt" students first, each with the reasons', async () => {
    const res = await checks(teacher)
    expect(res.status).toBe(200)
    expect(res.body.data.week).toBe(W)
    const rows: Row[] = res.body.data.rows
    expect(rows.map((r) => r.name).slice(0, 2).sort()).toEqual(['Lê Minh Chi', 'Trần Thị Bình'])
    expect(row(rows, 'binh').reasons).toEqual([
      { code: 'studyDays', text: 'Học 1 ngày, tuần trước 5 ngày (giảm 4 ngày)' },
      { code: 'idle', text: '6 ngày liền không học' },
    ])
    expect(row(rows, 'chi').reasons).toEqual([{ code: 'accuracy', text: 'Đúng 48/80 câu (60%), tuần trước 63/70 câu (90%)' }])
    expect(row(rows, 'an').reasons).toEqual([])
    expect(row(rows, 'an').stats).toMatchObject({ studyDays: 7, answers: 70, minutes: 7, mastered: 1, owed: 0 })
    expect(row(rows, 'an').prev).toMatchObject({ studyDays: 7, mastered: 1 }) // the stored one
    // Dũng arrived on Thursday: 4 days counted, no week before to compare with.
    expect(row(rows, 'dung')).toMatchObject({ reasons: [], prev: null, stats: { daysCounted: 4, studyDays: 4 } })
    expect(res.body.data.weeks).toEqual([
      { week: W, label: expect.any(String), slipping: 2 },
      { week: P, label: expect.any(String), slipping: 0 },
    ])
  })

  it('homework still owed when the week ended (a late hand-in before Sunday night counts as handed in)', async () => {
    const rows: Row[] = (await checks(teacher, class2)).body.data.rows
    expect(row(rows, 'em').stats.owed).toBe(2)
    expect(row(rows, 'em').reasons.map((r) => r.text)).toEqual(['Cả tuần không học', 'Còn nợ 2 bài tập khi hết tuần'])
  })

  it('taken once: asking again or the Monday run adds nothing, and later answers do not change it', async () => {
    const before = await WeeklyCheck.countDocuments()
    await studied(sid.binh, classId, W, [3, 4, 5, 6])
    expect((await takeAllWeeklyChecks()).added).toBe(0)
    const rows: Row[] = (await checks(teacher)).body.data.rows
    expect(await WeeklyCheck.countDocuments()).toBe(before)
    expect(row(rows, 'binh').stats.studyDays).toBe(1)
  })

  it('an older week can be opened; an unknown week falls back to the last one', async () => {
    expect((await checks(teacher, classId, P)).body.data.week).toBe(P)
    expect((await checks(teacher, classId, '2020-01-06')).body.data.week).toBe(W)
  })

  it('a student who left stays in the weeks already taken', async () => {
    await request(app).delete(`/api/classes/${classId}/students/${sid.chi}`).set(bearer(teacher))
    const rows: Row[] = (await checks(teacher)).body.data.rows
    expect(row(rows, 'chi')).toMatchObject({ inClass: false, name: 'Lê Minh Chi' })
  })

  it("the student's record lists every week", async () => {
    const res = await request(app).get(`/api/classes/${classId}/students/${sid.binh}/record`).query({ days: 7 }).set(bearer(teacher))
    expect(res.status).toBe(200)
    expect(res.body.data.weeks.map((w: { week: string }) => w.week)).toEqual([W, P])
    expect(res.body.data.weeks[0].reasons.map((r: { code: string }) => r.code)).toEqual(['studyDays', 'idle'])
  })

  it('only the class teacher: another teacher, a student, nobody signed in are refused', async () => {
    expect((await checks(other)).status).toBe(403)
    expect((await checks(anToken)).status).toBe(403)
    expect((await request(app).get(`/api/classes/${classId}/weekly-checks`)).status).toBe(401)
  })

  it('the week ends on Sunday night, center time', () => {
    expect(weekEndMs(W) - zoneMidnightMs(W)).toBe(7 * 86_400_000)
  })
})
