/**
 * Background work of homework: reminders before the due time (Web Push) and the hand-in
 * photos' retention (evidenceRules.ts photoStage). Runs inside the server every few minutes; the
 * free server sleeps at night (keep-awake runs 06:00–22:00), so a reminder whose time
 * came while asleep is sent when it wakes — never after the due time (homeworkRules.ts).
 */
import { Types } from 'mongoose'
import { ClassModel } from '../models/Class.js'
import { Assignment, PushSubscriptionModel, ReminderLog, Submission, SubmissionPhoto } from '../models/Homework.js'
import { classProgress, unitStatusOf, unitsOf } from './homeworkProgress.js'
import { webPushSender, type PushSender } from './push.js'
import { reminderText, remindersDue } from '../utils/homeworkRules.js'
import { PHOTO_FULL_KEEP_DAYS, photoStage } from '../utils/evidenceRules.js'
import { SelfWork } from '../models/SelfStudy.js'
import { selfPhotoStage } from '../utils/promiseRules.js'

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

/**
 * Hand-in photos after grading (evidenceRules.ts photoStage): 60 days after grading the full
 * photo is replaced by its small evidence copy; once 180 days after handing in have passed too,
 * the photos go (score, comment and text stay). Grading again starts the 60 days again.
 * Work students handed in on their own follows the same rule (promiseRules.ts selfPhotoStage).
 */
export async function applyPhotoRetention(now = new Date()): Promise<{ shrunk: number; deleted: number }> {
  const graded = new Date(now.getTime() - PHOTO_FULL_KEEP_DAYS * DAY)
  const subs = await Submission.find({ gradedAt: { $ne: null, $lte: graded }, 'photoIds.0': { $exists: true } }, 'photoIds submittedAt gradedAt').lean()
  let shrunk = 0
  let deleted = 0
  for (const s of subs) {
    const stage = photoStage(s, now)
    if (stage === 'delete') {
      // Only if it was not graded again meanwhile.
      const cleared = await Submission.findOneAndUpdate({ _id: s._id, gradedAt: s.gradedAt }, { $set: { photoIds: [], photosDeletedAt: now } })
      if (!cleared) continue
      deleted += (await SubmissionPhoto.deleteMany({ _id: { $in: s.photoIds } })).deletedCount
    } else if (stage === 'shrink') {
      shrunk += await shrinkPhotos(s.photoIds, now)
    }
  }
  const works = await SelfWork.find({ submittedAt: { $lte: graded }, 'photoIds.0': { $exists: true } }, 'photoIds submittedAt reviewedAt').lean()
  for (const w of works) {
    const stage = selfPhotoStage(w, now)
    if (stage === 'delete') {
      // Only if it was not reviewed (again) meanwhile.
      const cleared = await SelfWork.findOneAndUpdate({ _id: w._id, reviewedAt: w.reviewedAt ?? null }, { $set: { photoIds: [], photosDeletedAt: now } })
      if (cleared) deleted += (await SubmissionPhoto.deleteMany({ _id: { $in: w.photoIds } })).deletedCount
    } else if (stage === 'shrink') shrunk += await shrinkPhotos(w.photoIds, now)
  }
  return { shrunk, deleted }
}

/** Full photos → their small evidence copies. Returns how many changed. */
async function shrinkPhotos(photoIds: readonly Types.ObjectId[], now: Date): Promise<number> {
  let shrunk = 0
  const photos = await SubmissionPhoto.find({ _id: { $in: photoIds }, shrunkAt: null, 'evidence.size': { $gt: 0 } }, 'evidence').lean()
  for (const p of photos) {
    const e = p.evidence!
    const done = await SubmissionPhoto.updateOne(
      { _id: p._id, shrunkAt: null },
      { $set: { data: e.data, mime: e.mime, size: e.size, evidence: null, shrunkAt: now } },
    )
    shrunk += done.modifiedCount
  }
  return shrunk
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
        await applyPhotoRetention()
      }
    } catch (err) {
      console.error('[homework jobs]', err)
    }
  }
  setTimeout(() => void run(), 30_000).unref()
  setInterval(() => void run(), EVERY).unref()
}
