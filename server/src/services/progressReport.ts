/**
 * Gathers everything a "Phiếu tiến độ" CAN show for some children of one class over the
 * last `days` days (utils/reportRules.ts → FullReport). The teacher then picks the parts;
 * nothing here is sent as is. Numbers come from the same code as the teacher's own screens
 * (⭐ = pointsController.pointDays, words = the monitoring, homework = classProgress),
 * so a report never disagrees with the app.
 */
import { Types } from 'mongoose'
import { User } from '../models/User.js'
import { Box } from '../models/Box.js'
import { Assignment } from '../models/Homework.js'
import { pointDays } from '../controllers/pointsController.js'
import { loadMonitoring } from '../controllers/monitoringController.js'
import { classProgress, unitStatusOf, unitsOf } from './homeworkProgress.js'
import { addDays, dayInZone } from '../utils/srsRules.js'
import { MASCOTS } from '../utils/mascots.js'
import { MASCOT_SETS, setProgress, wornFrame } from '../utils/collectionRules.js'
import { avatarMascot } from '../utils/pointsRules.js'
import { TEST_RAN, Test, TestAttempt } from '../models/Test.js'
import { testScore } from '../utils/testRules.js'
import { STUDY_LOG_MAX, childName, parentTestStateOf, type ReportTestItem, homeworkCounts, isGradedKind, parentStateOf, type FullReport, type ReportHomeworkItem } from '../utils/reportRules.js'
import { groupSessions, inCenterZone, periodDays } from '../utils/recordRules.js'
import { loadRecordEvents } from './studentRecord.js'
import type { PosCode } from '../utils/dictionaryRules.js'

export const KIND_NAME: Record<string, string> = {
  learnDay: 'Học hết từ của buổi', sortDay: 'Xếp loại từ của buổi', speed: 'Ôn nhanh 60 giây',
  listenDay: 'Nghe & gõ từ của buổi', photo: 'Chụp vở bài tập', sentences: 'Viết câu trong app',
}

export async function buildFullReports(
  cls: { _id: Types.ObjectId; name: string; teacherId: Types.ObjectId; studentIds: Types.ObjectId[]; posBoxes?: PosCode[] | null },
  studentIds: string[],
  days: number,
  now = new Date(),
): Promise<Map<string, FullReport>> {
  const today = dayInZone(now)
  const from = addDays(today, -(days - 1))
  const ids = studentIds.map((s) => new Types.ObjectId(s))
  const [students, teacher, points, monitoring, assignments, boxes] = await Promise.all([
    User.find({ _id: { $in: ids } }, 'name avatarFrame').lean(),
    User.findById(cls.teacherId, 'name').lean(),
    pointDays(ids),
    loadMonitoring(cls, days),
    Assignment.find({ classId: cls._id, date: { $gte: from, $lte: today } }).sort({ date: 1, createdAt: 1 }).lean(),
    Box.find({ studentId: { $in: ids }, openedAt: { $ne: null }, mascotId: { $ne: null } }, 'studentId mascotId openedAt').lean(),
  ])
  // Timed tests open at some point in the period (same as the teacher's record).
  const tests = await Test.find({ ...TEST_RAN, classId: cls._id, opensAt: { $lte: now }, closesAt: { $gte: new Date(`${from}T00:00:00+07:00`) } }, 'title closesAt questionCount').sort({ opensAt: 1 }).limit(200).lean()
  const testAttempts = await TestAttempt.find({ testId: { $in: tests.map((t) => t._id) }, studentId: { $in: ids } }, 'testId studentId finishedAt deadline handedIn correct total score').lean()
  const attemptBy = new Map(testAttempts.map((a) => [`${String(a.testId)}:${String(a.studentId)}`, a]))
  const progress = await classProgress(cls, assignments, studentIds)
  // "🕒 Nhật ký học": the same sessions as the teacher's "Hồ sơ học tập" (recordRules.ts).
  const dayList = new Set(periodDays(today, days))
  const windowFrom = Date.parse(`${from}T00:00:00Z`) - 86400_000
  const logs = new Map(await Promise.all(studentIds.map(async (sid) => {
    const events = (await loadRecordEvents(String(cls._id), sid, windowFrom, now.getTime() + 60_000)).filter((e) => dayList.has(inCenterZone(e.at).day))
    return [sid, { events, sessions: groupSessions(events) }] as const
  })))
  const units = unitsOf(assignments)
  const rows = new Map(monitoring.students.map((r) => [r.id, r]))
  const opened = new Map<string, { mascotId?: string; openedAt?: Date }[]>()
  for (const b of boxes) opened.set(String(b.studentId), [...(opened.get(String(b.studentId)) ?? []), b])

  const out = new Map<string, FullReport>()
  for (const s of students) {
    const id = String(s._id)
    const byDayAll = points.get(id) ?? new Map<string, number>()
    const byDay: { day: string; points: number }[] = []
    for (let d = from; d <= today; d = addDays(d, 1)) byDay.push({ day: d, points: byDayAll.get(d) ?? 0 })
    let total = 0
    for (const p of byDayAll.values()) total += p
    const row = rows.get(id)

    const items: ReportHomeworkItem[] = []
    const grades: FullReport['grades']['items'] = []
    // A "bài nhiều phần" is one line (done when every part is) and one score (its handed-in part).
    for (const unit of units) {
      const status = unitStatusOf(unit, progress.statuses, id)
      if (!status) continue
      const first = unit.parts[0]
      const name = unit.isSet ? `${unit.name} (${unit.parts.length} phần)` : first.title?.trim() || KIND_NAME[first.kind]
      items.push({ date: unit.date, kind: first.kind, name, dueAt: new Date(unit.dueAt).toISOString(), state: parentStateOf(status, unit.dueAt, now) })
      for (const a of unit.parts) {
        const sub = progress.submissions.get(String(a._id))?.get(id)
        if (isGradedKind(a.kind) && sub?.gradedAt && sub.score != null) grades.push({ date: a.date, name: unit.isSet ? unit.name : name, score: sub.score, comment: sub.comment ?? '' })
      }
    }

    const mine = opened.get(id) ?? []
    const owned = new Set(mine.map((b) => b.mascotId!))
    const sets = setProgress(owned)
    out.set(id, {
      child: { name: childName(s.name), mascotId: avatarMascot(mine), frame: wornFrame(s.avatarFrame, owned) },
      className: cls.name,
      teacherName: teacher?.name ?? '',
      period: { from, to: today, days },
      stars: { inPeriod: byDay.reduce((n, d) => n + d.points, 0), total, activeDays: byDay.filter((d) => d.points > 0).length, byDay },
      words: {
        total: row?.totalWords ?? 0, mastered: row?.mastered ?? 0, learning: row?.learning ?? 0,
        studyDays: row?.studyDaysInRange ?? 0, minutes: row?.minutesInRange ?? 0, accuracy: row?.accuracyInRange ?? null,
      },
      studyLog: (() => {
        const log = logs.get(id)!
        return {
          studyDays: new Set(log.events.map((e) => inCenterZone(e.at).day)).size,
          sessions: log.sessions.length,
          minutes: Math.round(log.sessions.reduce((n, x) => n + x.minutes, 0)),
          items: [...log.sessions].reverse().slice(0, STUDY_LOG_MAX).map((x) => ({ start: x.start, end: x.end, minutes: x.minutes, answers: x.answers, correct: x.correct })),
        }
      })(),
      homework: { counts: homeworkCounts(items), items },
      tests: {
        items: tests.map((t): ReportTestItem => {
          const a = attemptBy.get(`${String(t._id)}:${id}`)
          const state = parentTestStateOf(a ? { finishedAt: a.finishedAt ? a.finishedAt.getTime() : null, deadline: a.deadline.getTime(), handedIn: a.handedIn } : null, t.closesAt.getTime(), now.getTime())
          const ended = state === 'done' || state === 'timedOut'
          return {
            title: t.title, closesAt: t.closesAt.toISOString(), questionCount: t.questionCount, state,
            score: a && ended ? (a.score ?? testScore(a.correct, a.total)) : null, correct: a && ended ? a.correct : null, total: a ? a.total : null,
          }
        }),
      },
      grades: { items: grades },
      collection: {
        mascots: owned.size, ofTotal: MASCOTS.length,
        sets: MASCOT_SETS.map((set) => {
          const p = sets.find((x) => x.id === set.id)!
          return { id: set.id, name: set.name, emoji: set.emoji, have: p.have, total: p.total, complete: p.complete }
        }),
      },
    })
  }
  return out
}
