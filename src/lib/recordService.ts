import type { TeacherAttempt, TestInfo } from './testService'
import { api } from './api'
import type { RecordPeriod, RecordSummary, StudySession } from '../../server/src/utils/recordRules'
import type { HomeworkKind, HomeworkState } from '../../server/src/utils/homeworkRules'
import type { RecordWeek } from '@/business/weeklyView'
import type { RecordSelfWork } from '@/business/selfStudyView'
import type { StudentGoals } from './selfStudyService'

export interface ActivityLine {
  id: string
  at: string
  action: string
  label: string
  actorRole: 'teacher' | 'student'
  actorName: string
  studentId?: string | null
  studentName?: string | null
  details: Record<string, unknown>
}

export interface RecordHomework {
  id: string
  date: string
  kind: HomeworkKind
  name: string
  setName: string | null
  dueAt: string
  state: HomeworkState
  late: boolean
  at: number | null
  done: number | null
  total: number | null
  submission: {
    submittedAt: string | null
    text: string
    photos: number
    photosDeletedAt: string | null
    score: number | null
    comment: string
    gradedAt: string | null
    handIns: { text: string; photoCount: number; at: string }[]
    gradeHistory: { score: number | null; comment: string; gradedAt: string }[]
  } | null
}

export interface StudentRecord {
  student: { id: string; name: string; username: string; inClass: boolean }
  className: string
  period: { from: string; to: string; days: number }
  keepDays: number
  summary: RecordSummary
  byDay: { day: string; minutes: number; answers: number }[]
  heat: number[][]
  sessions: StudySession[]
  homework: RecordHomework[]
  /** Timed tests open during the period, with this student's attempt (null = did not do it). */
  tests: (TestInfo & { attempt: TeacherAttempt | null })[]
  notebook: { word: string; meaning: string; kind: string; date: string; at: string }[]
  activity: ActivityLine[]
  /** Weekly checks of the student in this class, newest first (weeklyRules.ts). */
  weeks: RecordWeek[]
  /** "Em tự học" (promiseRules.ts): goals running or ended in the period, work handed in without being asked. */
  promise: StudentGoals
  selfWorks: RecordSelfWork[]
}

/** One answer (server/src/services/studentRecord.ts AnswerRow). */
export interface AnswerRow {
  at: number
  kind: 'study' | 'sort' | 'speed'
  mode: string
  modeLabel: string
  word: string
  meaning: string
  given: string
  expected: string
  correct: boolean
  seconds: number
  lessonDate: string
  exactTime: boolean
}

export const recordService = {
  get: (classId: string, studentId: string, days: RecordPeriod) =>
    api.get<{ data: StudentRecord }>(`/classes/${classId}/students/${studentId}/record`, { params: { days } }).then((r) => r.data.data),
  /** Every answer in [from, to) (ms) — pages of 5,000 until `more` is false. */
  answers: async (classId: string, studentId: string, from: number, to: number): Promise<AnswerRow[]> => {
    const out: AnswerRow[] = []
    let start = from
    for (;;) {
      const page = await api.get<{ data: { items: AnswerRow[]; more: boolean } }>(`/classes/${classId}/students/${studentId}/answers`, { params: { from: start, to } }).then((r) => r.data.data)
      out.push(...page.items)
      if (!page.more || !page.items.length) return out
      start = page.items[page.items.length - 1].at + 1
    }
  },
  activity: (classId: string, params: { studentId?: string; before?: string; limit?: number } = {}) =>
    api.get<{ data: { items: ActivityLine[]; more: boolean; keepDays: number } }>(`/classes/${classId}/activity-logs`, { params }).then((r) => r.data.data),
}
