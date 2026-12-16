/**
 * Where each goal a student set stands — worked out from ReviewLog at read time with
 * utils/promiseRules.ts (nothing about "kept" is stored).
 */
import { Types } from 'mongoose'
import { ReviewLog } from '../models/Study.js'
import { StudentGoal } from '../models/SelfStudy.js'
import { VocabWord } from '../models/VocabWord.js'
import { ANSWERED_AT_MAX_PAST_DAYS } from '../utils/evidenceRules.js'
import {
  GOAL_LIMITS, dailyState, goalEnd, goalName, goalWhen, listenState, promiseSummary, type GoalRule, type GoalState, type PromiseSummary,
} from '../utils/promiseRules.js'
import { CENTER_TIME_ZONE, addDays, dayInZone } from '../utils/srsRules.js'

const LISTEN_MODES = ['listenChoose', 'listenType'] as const
/** When the student answered (device clock, checked on arrival), as a day in the center's time zone. */
const ANSWERED_DAY = { $dateToString: { format: '%Y-%m-%d', date: { $ifNull: ['$answeredAt', '$createdAt'] }, timezone: CENTER_TIME_ZONE } }

export interface GoalView extends GoalRule, GoalState { id: string; name: string; when: string; createdAt: Date }
export interface StudentGoals extends PromiseSummary { goals: GoalView[] }

type GoalDoc = GoalRule & { _id: Types.ObjectId; studentId: Types.ObjectId; wordIds: Types.ObjectId[]; createdAt: Date }

/**
 * Goals of `studentIds` in one class that ended at most `days` days ago, newest first, with
 * every student's days in a row. A student without goals is not in the map.
 */
export async function loadGoals(classId: unknown, studentIds: readonly string[], now = new Date(), days: number = GOAL_LIMITS.windowDays): Promise<Map<string, StudentGoals>> {
  const out = new Map<string, StudentGoals>()
  if (!studentIds.length) return out
  const cid = new Types.ObjectId(String(classId))
  const today = dayInZone(now)
  const docs = (await StudentGoal.find({ classId: cid, studentId: { $in: studentIds.map((s) => new Types.ObjectId(s)) }, to: { $gte: addDays(today, -days) } })
    .sort({ createdAt: -1 }).lean()) as unknown as GoalDoc[]
  if (!docs.length) return out
  const daily = docs.filter((g) => g.kind === 'dailyWords')
  const listen = docs.filter((g) => g.kind === 'listenDay')

  // Answers of the goals' days. The server gets an answer at most ANSWERED_AT_MAX_PAST_DAYS after it was given.
  const from = daily.reduce((m, g) => (g.from < m ? g.from : m), today)
  const to = daily.reduce((m, g) => (goalEnd(g) > m ? goalEnd(g) : m), from)
  const [perDay, heard, words] = await Promise.all([
    daily.length
      ? ReviewLog.aggregate<{ _id: { s: Types.ObjectId; d: string }; n: number }>([
          { $match: {
            classId: cid, studentId: { $in: daily.map((g) => g.studentId) }, correct: true,
            createdAt: { $gte: new Date(`${from}T00:00:00+07:00`), $lt: new Date(Date.parse(`${to}T00:00:00+07:00`) + (ANSWERED_AT_MAX_PAST_DAYS + 1) * 86_400_000) },
          } },
          { $group: { _id: { s: '$studentId', d: ANSWERED_DAY, w: '$wordId' } } },
          { $group: { _id: { s: '$_id.s', d: '$_id.d' }, n: { $sum: 1 } } },
        ])
      : [],
    listen.length
      ? ReviewLog.find({
          classId: cid, correct: true, mode: { $in: LISTEN_MODES },
          studentId: { $in: listen.map((g) => g.studentId) }, wordId: { $in: listen.flatMap((g) => g.wordIds) },
          createdAt: { $gte: new Date(Math.min(...listen.map((g) => g.createdAt.getTime()))) },
        }, 'studentId wordId answeredAt createdAt').lean()
      : [],
    listen.length ? VocabWord.find({ _id: { $in: listen.flatMap((g) => g.wordIds) } }, '_id').lean() : [],
  ])
  const counts = new Map<string, Map<string, number>>()
  for (const r of perDay) {
    const s = String(r._id.s)
    const row = counts.get(s) ?? new Map<string, number>()
    row.set(r._id.d, r.n)
    counts.set(s, row)
  }
  const exists = new Set(words.map((w) => String(w._id)))

  for (const g of docs) {
    const student = String(g.studentId)
    let state: GoalState
    if (g.kind === 'dailyWords') state = dailyState(g, counts.get(student) ?? new Map(), today)
    else {
      const ids = new Set(g.wordIds.map(String))
      const first = new Map<string, number>()
      for (const a of heard) {
        const w = String(a.wordId)
        const at = (a.answeredAt ?? a.createdAt).getTime()
        // Only what was done after the promise was made counts.
        if (String(a.studentId) !== student || !ids.has(w) || at < g.createdAt.getTime()) continue
        if (!first.has(w) || at < first.get(w)!) first.set(w, at)
      }
      state = listenState(g, [...ids], exists, new Map([...first].map(([w, at]) => [w, dayInZone(new Date(at))])), today)
    }
    const row = out.get(student) ?? { goals: [], streak: 0, kept: 0, settled: 0 }
    row.goals.push({
      id: String(g._id), kind: g.kind, from: g.from, to: g.to, perDay: g.perDay ?? null, lessonDate: g.lessonDate ?? null, createdOn: g.createdOn, stoppedOn: g.stoppedOn ?? null,
      createdAt: g.createdAt, name: goalName(g), when: goalWhen(g), ...state,
    })
    out.set(student, row)
  }
  for (const [s, row] of out) out.set(s, { ...row, ...promiseSummary(row.goals) })
  return out
}
