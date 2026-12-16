/**
 * Weekly check (utils/weeklyRules.ts): takes and reads the stored snapshots. Taken by the server
 * every Monday morning (startWeeklyChecks, the server is awake 06:00–22:00) and, if it slept
 * through, the first time the teacher opens the class — both go through takeWeeklyChecks, which
 * only adds the students still missing (unique class + student + week), so running it twice or
 * on two servers never makes two checks.
 */
import { Types } from 'mongoose'
import { ClassModel } from '../models/Class.js'
import { User } from '../models/User.js'
import { ActivityLog } from '../models/ActivityLog.js'
import { ReviewLog, WordProgress } from '../models/Study.js'
import { PosSortLog } from '../models/PosSort.js'
import { SpeedRound } from '../models/SpeedRound.js'
import { Assignment } from '../models/Homework.js'
import { WeeklyCheck } from '../models/WeeklyCheck.js'
import { classProgress, unitStatusOf, unitsOf } from './homeworkProgress.js'
import { addDays, dayInZone, MASTERED_BOX } from '../utils/srsRules.js'
import { FOLLOW_UP_DAYS } from '../utils/homeworkRules.js'
import type { PosCode } from '../utils/dictionaryRules.js'
import {
  lastFullWeek, owedAtWeekEnd, slipReasons, weekEndMs, weekStats, zoneMidnightMs, type DayActivity, type WeekStats,
} from '../utils/weeklyRules.js'

type ClassLean = { _id: Types.ObjectId; studentIds: Types.ObjectId[]; posBoxes?: PosCode[] | null }

/** Activity per student per day in [from, to] (days, center time): word answers + sorting + speed rounds. */
async function activityOf(classId: Types.ObjectId, students: Types.ObjectId[], from: string, to: string): Promise<Map<string, DayActivity[]>> {
  const match = { classId, studentId: { $in: students }, day: { $gte: from, $lte: to } }
  type Row = { _id: { s: Types.ObjectId; d: string }; answers: number; correct: number; ms: number }
  const one = { $sum: 1 }
  const right = { $sum: { $cond: ['$correct', 1, 0] } }
  const [reviews, sorts, rounds] = await Promise.all([
    ReviewLog.aggregate<Row>([{ $match: match }, { $group: { _id: { s: '$studentId', d: '$day' }, answers: one, correct: right, ms: { $sum: '$msSpent' } } }]),
    PosSortLog.aggregate<Row>([{ $match: match }, { $group: { _id: { s: '$studentId', d: '$day' }, answers: one, correct: right, ms: { $sum: '$msSpent' } } }]),
    SpeedRound.aggregate<Row>([{ $match: match }, { $group: { _id: { s: '$studentId', d: '$day' }, answers: { $sum: '$answered' }, correct: { $sum: '$correct' }, ms: { $sum: '$msPlayed' } } }]),
  ])
  const out = new Map<string, DayActivity[]>()
  for (const r of [...reviews, ...sorts, ...rounds]) {
    const s = String(r._id.s)
    out.set(s, [...(out.get(s) ?? []), { day: r._id.d, answers: r.answers, correct: r.correct, ms: r.ms ?? 0 }])
  }
  return out
}

/** First day each student counts in the class: the last time they joined it, else when the account was made. */
async function sinceOf(classId: Types.ObjectId, students: { _id: Types.ObjectId; createdAt?: Date }[]): Promise<Map<string, string>> {
  const joins = await ActivityLog.aggregate<{ _id: Types.ObjectId; at: Date }>([
    { $match: { classId, studentId: { $in: students.map((s) => s._id) }, action: { $in: ['class.join', 'family.signUp'] } } },
    { $group: { _id: '$studentId', at: { $max: '$createdAt' } } },
  ])
  const joined = new Map(joins.map((j) => [String(j._id), j.at]))
  return new Map(students.map((s) => {
    const at = joined.get(String(s._id)) ?? s.createdAt
    return [String(s._id), at ? dayInZone(new Date(at)) : '']
  }))
}

/**
 * Take the check of week `monday` for every student of the class who has none yet. Returns how
 * many were added.
 */
export async function takeWeeklyChecks(cls: ClassLean, monday: string): Promise<number> {
  const classId = new Types.ObjectId(String(cls._id))
  const done = new Set((await WeeklyCheck.find({ classId, week: monday }, 'studentId').lean()).map((c) => String(c.studentId)))
  const todo = cls.studentIds.filter((s) => !done.has(String(s)))
  if (!todo.length) return 0
  const prevMonday = addDays(monday, -7)
  const ids = todo.map(String)

  const [students, activity, mastered, prevChecks, assignments] = await Promise.all([
    User.find({ _id: { $in: todo }, role: 'student' }, 'name createdAt').lean(),
    activityOf(classId, todo, prevMonday, addDays(monday, 6)),
    WordProgress.aggregate<{ _id: Types.ObjectId; n: number }>([
      { $match: { classId, studentId: { $in: todo }, box: { $gte: MASTERED_BOX } } },
      { $group: { _id: '$studentId', n: { $sum: 1 } } },
    ]),
    WeeklyCheck.find({ classId, week: prevMonday, studentId: { $in: todo } }).lean(),
    // Every unit due in the window of either week (homeworkRules FOLLOW_UP_DAYS before its end).
    Assignment.find({ classId, dueAt: { $gte: new Date(weekEndMs(prevMonday) - FOLLOW_UP_DAYS * 86_400_000), $lt: new Date(weekEndMs(monday)) } }).lean(),
  ])
  const since = await sinceOf(classId, students)
  const masteredOf = new Map(mastered.map((m) => [String(m._id), m.n]))
  const prevOf = new Map(prevChecks.map((c) => [String(c.studentId), c.stats as WeekStats]))
  const { statuses } = await classProgress(cls, assignments, ids)
  const units = unitsOf(assignments)

  const docs = []
  for (const s of students) {
    const id = String(s._id)
    const from = since.get(id) || null
    // Homework due before the student arrived is not theirs to owe.
    const mine = units
      .filter((u) => !from || u.dueAt.getTime() >= zoneMidnightMs(from))
      .map((u) => ({ dueAt: u.dueAt, at: unitStatusOf(u, statuses, id)?.at ?? null }))
    const act = activity.get(id) ?? []
    const cur = weekStats(monday, act, { since: from, mastered: masteredOf.get(id) ?? 0, owed: owedAtWeekEnd(mine, monday) })
    if (!cur) continue
    const prev = prevOf.get(id) ?? weekStats(prevMonday, act, { since: from, mastered: null, owed: owedAtWeekEnd(mine, prevMonday) })
    docs.push({ classId, studentId: s._id, name: s.name, week: monday, stats: cur, prev, reasons: slipReasons(cur, prev) })
  }
  if (!docs.length) return 0
  try {
    return (await WeeklyCheck.insertMany(docs, { ordered: false })).length
  } catch (err) {
    // Another run took some of them at the same moment: theirs stand, the others were added.
    if ((err as { code?: number }).code !== 11000) throw err
    return 0
  }
}

/** Classes already checked for a week by this server (a student who arrives later is not checked for it anyway). */
const checked = new Set<string>()

/** The last full week's checks of every class with students (the Monday-morning run). */
export async function takeAllWeeklyChecks(now = new Date()): Promise<{ classes: number; added: number }> {
  const monday = lastFullWeek(dayInZone(now))
  const classes = await ClassModel.find({ 'studentIds.0': { $exists: true } }, 'studentIds posBoxes').lean()
  let added = 0
  for (const cls of classes) {
    const key = `${String(cls._id)}|${monday}`
    if (checked.has(key)) continue
    added += await takeWeeklyChecks(cls, monday)
    checked.add(key)
  }
  return { classes: classes.length, added }
}

const EVERY = 60 * 60 * 1000
/** Started by server.ts (not by the tests, which call the functions directly). */
export function startWeeklyChecks(): void {
  const run = async () => {
    try {
      await takeAllWeeklyChecks()
    } catch (err) {
      console.error('[weekly checks]', err)
    }
  }
  setTimeout(() => void run(), 60_000).unref()
  setInterval(() => void run(), EVERY).unref()
}
