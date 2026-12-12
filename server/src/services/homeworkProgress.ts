/**
 * Where each student stands on each assignment — worked out at read time from what the
 * server already keeps (answers, sort answers, speed rounds, hand-ins), with the pure
 * rules of utils/homeworkRules.ts. Nothing is stored about "done", so it can never go
 * out of step with the answers.
 */
import { Types } from 'mongoose'
import { VocabWord } from '../models/VocabWord.js'
import { ReviewLog } from '../models/Study.js'
import { PosSortLog } from '../models/PosSort.js'
import { SpeedRound } from '../models/SpeedRound.js'
import { HomeworkCompletion, Submission, type IAssignment, type ISubmission } from '../models/Homework.js'
import {
  allWordsCompletion, goalOf, homeworkUnits, isAutoKind, isHearable, setName, shareCompletion, speedCompletion, statusOf, unitStatus, type HomeworkStatus,
} from '../utils/homeworkRules.js'
import { isSortable, posBoxesOf } from '../utils/posSortRules.js'
import type { PosCode } from '../utils/dictionaryRules.js'

export type AssignmentLean = Pick<IAssignment, 'classId' | 'date' | 'kind' | 'goal' | 'dueAt' | 'createdAt' | 'instructions'>
  & { title?: string; setId?: Types.ObjectId | null; setTitle?: string } & { _id: Types.ObjectId }
export type SubmissionLean = Pick<ISubmission, 'assignmentId' | 'studentId' | 'text' | 'photoIds' | 'submittedAt' | 'score' | 'comment' | 'gradedAt' | 'photosDeletedAt'> & { _id: Types.ObjectId }

const LISTEN_MODES = ['listenChoose', 'listenType']
const key = (s: unknown, w: unknown) => `${String(s)}|${String(w)}`

export interface ClassProgress {
  /** assignment id → student id → status */
  statuses: Map<string, Map<string, HomeworkStatus>>
  /** assignment id → student id → hand-in (photo / sentences only) */
  submissions: Map<string, Map<string, SubmissionLean>>
  /** Day words per assignment date (class list), for display. */
  dayWordCount: Map<string, number>
}

/** Statuses of `studentIds` on `assignments` — all of ONE class. */
export async function classProgress(
  cls: { _id: Types.ObjectId; posBoxes?: PosCode[] | null },
  assignments: AssignmentLean[],
  studentIds: string[],
): Promise<ClassProgress> {
  const statuses = new Map<string, Map<string, HomeworkStatus>>()
  const submissions = new Map<string, Map<string, SubmissionLean>>()
  const dayWordCount = new Map<string, number>()
  if (!assignments.length || !studentIds.length) {
    for (const a of assignments) statuses.set(String(a._id), new Map())
    return { statuses, submissions, dayWordCount }
  }
  const students = studentIds.map((id) => new Types.ObjectId(id))
  const has = (k: string) => assignments.some((a) => a.kind === k)

  // The lesson days' class lists.
  const dates = [...new Set(assignments.filter((a) => ['learnDay', 'sortDay', 'listenDay'].includes(a.kind)).map((a) => a.date))]
  const words = dates.length ? await VocabWord.find({ classId: cls._id, scope: 'class', date: { $in: dates } }, 'date word pos createdAt').lean() : []
  const byDate = new Map<string, typeof words>()
  for (const w of words) byDate.set(w.date, [...(byDate.get(w.date) ?? []), w])
  for (const d of dates) dayWordCount.set(d, byDate.get(d)?.length ?? 0)
  const boxes = posBoxesOf(cls)

  const autoIds = assignments.filter((a) => isAutoKind(a.kind)).map((a) => a._id)
  const [reviews, sorts, rounds, subs, kept] = await Promise.all([
    has('learnDay') || has('listenDay')
      ? ReviewLog.aggregate<{ _id: { s: unknown; w: unknown }; first: Date; firstListen: Date | null }>([
          { $match: { studentId: { $in: students }, wordId: { $in: words.map((w) => w._id) }, correct: true } },
          { $group: { _id: { s: '$studentId', w: '$wordId' }, first: { $min: '$createdAt' }, firstListen: { $min: { $cond: [{ $in: ['$mode', LISTEN_MODES] }, '$createdAt', null] } } } },
        ])
      : [],
    has('sortDay')
      ? PosSortLog.aggregate<{ _id: { s: unknown; w: unknown }; first: Date }>([
          { $match: { studentId: { $in: students }, wordId: { $in: words.map((w) => w._id) }, correct: true } },
          { $group: { _id: { s: '$studentId', w: '$wordId' }, first: { $min: '$createdAt' } } },
        ])
      : [],
    has('speed') ? SpeedRound.find({ classId: cls._id, studentId: { $in: students } }, 'studentId day correct createdAt').lean() : [],
    Submission.find({ assignmentId: { $in: assignments.filter((a) => !isAutoKind(a.kind)).map((a) => a._id) }, studentId: { $in: students } }).lean(),
    autoIds.length ? HomeworkCompletion.find({ assignmentId: { $in: autoIds }, studentId: { $in: students } }, 'assignmentId studentId at').lean() : [],
  ])
  const keptAt = new Map(kept.map((k) => [key(k.assignmentId, k.studentId), k.at.getTime()]))
  const toKeep: { assignmentId: Types.ObjectId; studentId: Types.ObjectId; at: Date }[] = []
  const firstRight = new Map<string, Date>()
  const firstListen = new Map<string, Date>()
  for (const r of reviews) {
    firstRight.set(key(r._id.s, r._id.w), r.first)
    if (r.firstListen) firstListen.set(key(r._id.s, r._id.w), r.firstListen)
  }
  const firstSorted = new Map(sorts.map((r) => [key(r._id.s, r._id.w), r.first]))
  const roundsOf = new Map<string, { day: string; correct: number; at: Date }[]>()
  for (const r of rounds) roundsOf.set(String(r.studentId), [...(roundsOf.get(String(r.studentId)) ?? []), { day: r.day, correct: r.correct, at: r.createdAt }])
  for (const s of subs) {
    const m = submissions.get(String(s.assignmentId)) ?? new Map<string, SubmissionLean>()
    m.set(String(s.studentId), s as SubmissionLean)
    submissions.set(String(s.assignmentId), m)
  }

  const perStudent = (source: Map<string, Date>, student: string, ids: string[]) =>
    new Map(ids.filter((id) => source.has(key(student, id))).map((id) => [id, source.get(key(student, id))!]))

  for (const a of assignments) {
    const id = String(a._id)
    const row = new Map<string, HomeworkStatus>()
    const dayWords = byDate.get(a.date) ?? []
    // Words added after a student was done do not undo it (WordTimes in homeworkRules.ts).
    const when = { addedAt: new Map(dayWords.map((w) => [String(w._id), w.createdAt])), assignedAt: a.createdAt }
    for (const student of studentIds) {
      let status: HomeworkStatus
      if (a.kind === 'learnDay') {
        const ids = dayWords.map((w) => String(w._id))
        status = statusOf(a, { completion: allWordsCompletion(ids, perStudent(firstRight, student, ids), when) })
      } else if (a.kind === 'listenDay') {
        const ids = dayWords.filter((w) => isHearable(w.word)).map((w) => String(w._id))
        status = statusOf(a, { completion: allWordsCompletion(ids, perStudent(firstListen, student, ids), when) })
      } else if (a.kind === 'sortDay') {
        const ids = dayWords.filter((w) => isSortable(w.pos, boxes)).map((w) => String(w._id))
        status = statusOf(a, { completion: shareCompletion(ids, perStudent(firstSorted, student, ids), goalOf(a.kind, a.goal)!, when) })
      } else if (a.kind === 'speed') {
        status = statusOf(a, { completion: speedCompletion(roundsOf.get(student) ?? [], a.date, goalOf(a.kind, a.goal)!) })
      } else {
        status = statusOf(a, { submission: submissions.get(id)?.get(student) ?? null })
      }
      if (isAutoKind(a.kind)) {
        // Done once = done for good (HomeworkCompletion): edits made later cannot undo it.
        const k = keptAt.get(key(a._id, student))
        if (k !== undefined) status = { ...status, state: 'done', at: k, late: k > new Date(a.dueAt).getTime() }
        else if (status.state === 'done' && status.at !== null) toKeep.push({ assignmentId: a._id, studentId: new Types.ObjectId(student), at: new Date(status.at) })
      }
      row.set(student, status)
    }
    statuses.set(id, row)
  }
  if (toKeep.length) {
    // Parallel reads may both try: the unique index keeps one, the other is ignored.
    await HomeworkCompletion.insertMany(toKeep, { ordered: false }).catch((err: { code?: number; writeErrors?: unknown[] }) => {
      if (err?.code !== 11000 && !err?.writeErrors) throw err
    })
  }
  return { statuses, submissions, dayWordCount }
}

/** One assignment as the student sees it: a "bài nhiều phần" (several parts) or a lone piece. */
export interface HomeworkUnit {
  /** The set id, else the piece's id. */
  id: string
  isSet: boolean
  parts: AssignmentLean[]
  /** The set's name, else ''. */
  name: string
  date: string
  dueAt: Date
  /** When it was given (the earliest part). */
  createdAt: Date
}

/** `assignments` grouped as the student sees them (homeworkRules.ts homeworkUnits), order kept. */
export function unitsOf(assignments: readonly AssignmentLean[]): HomeworkUnit[] {
  const keyed = assignments.map((a) => ({ a, id: String(a._id), setId: a.setId ? String(a.setId) : null }))
  return homeworkUnits(keyed).map((u) => {
    // Parts in the order given (ids grow): the same first part whatever order the query had —
    // reminders are recorded on it.
    const parts = u.parts.map((p) => p.a).sort((x, y) => String(x._id).localeCompare(String(y._id)))
    const first = parts[0]
    return {
      id: u.id, isSet: u.isSet, parts,
      name: u.isSet ? setName(first.setTitle, first.date) : '',
      date: first.date,
      dueAt: first.dueAt,
      createdAt: new Date(Math.min(...parts.map((p) => new Date(p.createdAt).getTime()))),
    }
  })
}

/** A student's status on a whole unit (undefined when a part has none — not in the class). */
export function unitStatusOf(unit: HomeworkUnit, statuses: ClassProgress['statuses'], studentId: string): HomeworkStatus | undefined {
  const parts = []
  for (const a of unit.parts) {
    const status = statuses.get(String(a._id))?.get(studentId)
    if (!status) return undefined
    parts.push({ kind: a.kind, status })
  }
  return unitStatus(parts)
}
