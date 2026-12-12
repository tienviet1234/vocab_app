/**
 * Background work of homework: reminders before the due time (Web Push) and deleting
 * hand-in photos 60 days after grading. Runs inside the server every few minutes; the
 * free server sleeps at night (keep-awake runs 06:00–22:00), so a reminder whose time
 * came while asleep is sent when it wakes — never after the due time (homeworkRules.ts).
 */
import { Types } from 'mongoose'
import { ClassModel } from '../models/Class.js'
import { Assignment, PushSubscriptionModel, ReminderLog, Submission, SubmissionPhoto } from '../models/Homework.js'
import { classProgress, unitStatusOf, unitsOf } from './homeworkProgress.js'
import { webPushSender, type PushSender } from './push.js'
import { PHOTO_KEEP_DAYS_AFTER_GRADING, reminderText, remindersDue } from '../utils/homeworkRules.js'

const DAY = 24 * 60 * 60 * 1000

/** Send the reminders that are due now. Returns how many notifications went out. */
export async function sendDueReminders(now = new Date(), sender: PushSender | null = webPushSender()): Promise<{ students: number; sent: number }> {
  const assignments = await Assignment.find({ dueAt: { $gt: now, $lte: new Date(now.getTime() + DAY) } }).lean()
  if (!assignments.length) return { students: 0, sent: 0 }
  const logs = await ReminderLog.find({ assignmentId: { $in: assignments.map((a) => a._id) } }, 'assignmentId studentId key').lean()
  const handled = new Map<string, Set<string>>()
  for (const l of logs) {
    const k = `${String(l.assignmentId)}|${String(l.studentId)}`
    handled.set(k, (handled.get(k) ?? new Set()).add(l.key))
  }
  const toRemind = new Map<string, { count: number; earliest: Date }>()
  const byClass = new Map<string, typeof assignments>()
  for (const a of assignments) byClass.set(String(a.classId), [...(byClass.get(String(a.classId)) ?? []), a])

  for (const [classId, list] of byClass) {
    // A closed class (archived) only stops new students joining: its students are still reminded.
    const cls = await ClassModel.findById(classId, 'studentIds posBoxes').lean()
    if (!cls) continue
    const students = cls.studentIds.map(String)
    const { statuses } = await classProgress(cls, list, students)
    // A "bài nhiều phần" is reminded as ONE assignment (its parts share the due time) while any
    // part is left; recorded on its first part.
    for (const unit of unitsOf(list)) {
      const a = { ...unit.parts[0], createdAt: unit.createdAt }
      for (const student of students) {
        if (unitStatusOf(unit, statuses, student)?.state !== 'missing') continue
        const { send, mark } = remindersDue(a, now, handled.get(`${String(a._id)}|${student}`) ?? new Set())
        if (!mark.length) continue
        // Recorded BEFORE sending: two servers (or two runs) can never both send it.
        let won = false
        for (const key of mark) {
          try {
            await ReminderLog.create({ assignmentId: a._id, studentId: student, key })
            if (key === send) won = true
          } catch (err) {
            if ((err as { code?: number }).code !== 11000) throw err
          }
        }
        if (!won) continue
        const cur = toRemind.get(student)
        toRemind.set(student, { count: (cur?.count ?? 0) + 1, earliest: cur && cur.earliest < a.dueAt ? cur.earliest : a.dueAt })
      }
    }
  }

  let sent = 0
  if (!sender) return { students: toRemind.size, sent }
  for (const [student, r] of toRemind) {
    const subs = await PushSubscriptionModel.find({ userId: new Types.ObjectId(student) }).lean()
    const payload = JSON.stringify({ ...reminderText(r.count, r.earliest, now), url: '/app' })
    for (const s of subs) {
      const result = await sender(s, payload)
      if (result === 'ok') sent++
      if (result === 'gone') await PushSubscriptionModel.deleteOne({ _id: s._id })
    }
  }
  return { students: toRemind.size, sent }
}

/** Delete hand-in photos 60 days after grading; the score, comment and text stay. */
export async function deleteOldPhotos(now = new Date()): Promise<number> {
  const before = new Date(now.getTime() - PHOTO_KEEP_DAYS_AFTER_GRADING * DAY)
  const subs = await Submission.find({ gradedAt: { $ne: null, $lte: before }, 'photoIds.0': { $exists: true } }, 'photoIds').lean()
  let deleted = 0
  for (const s of subs) {
    // Only if it was not graded again meanwhile (a new grade starts the 60 days again).
    const cleared = await Submission.findOneAndUpdate(
      { _id: s._id, gradedAt: { $lte: before } },
      { $set: { photoIds: [], photosDeletedAt: now } },
    )
    if (!cleared) continue
    deleted += (await SubmissionPhoto.deleteMany({ _id: { $in: s.photoIds } })).deletedCount
  }
  return deleted
}

const EVERY = 5 * 60 * 1000
/** Started by server.ts (not by the tests, which call the functions directly). */
export function startHomeworkJobs(): void {
  let lastCleanup = 0
  const run = async () => {
    try {
      await sendDueReminders()
      if (Date.now() - lastCleanup > 60 * 60 * 1000) {
        lastCleanup = Date.now()
        await deleteOldPhotos()
      }
    } catch (err) {
      console.error('[homework jobs]', err)
    }
  }
  setTimeout(() => void run(), 30_000).unref()
  setInterval(() => void run(), EVERY).unref()
}
