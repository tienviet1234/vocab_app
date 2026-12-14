import { api } from './api'
import type { AttemptStatus, TestKind, TestWindowState } from '../../server/src/utils/testRules'

/** A timed test as the teacher / student lists show it (server/src/controllers/testController.ts). */
export interface TestInfo {
  id: string
  classId: string
  title: string
  /** Lesson days asked ([] = every class word). */
  dates: string[]
  questionCount: number
  kinds: TestKind[]
  minutes: number
  opensAt: string
  closesAt: string
  closedEarlyAt: string | null
  state: TestWindowState
}
export interface TeacherTest extends TestInfo { started: number; finished: number }
export interface StudentTest extends TestInfo { status: AttemptStatus; attemptId: string | null; score: number | null; correct: number | null; total: number | null }

export interface AttemptQuestion {
  kind: TestKind
  prompt: string
  options: string[]
  answered: boolean
  /** Only once the test has closed. */
  given?: string | null
  correct?: boolean
  right?: string
}
/** The student's own attempt: no right answers before the test closes. */
export interface Attempt {
  id: string
  testId: string
  classId: string
  title: string
  minutes: number
  closesAt: string
  startedAt: string
  deadline: string
  /** Server clock when this was sent (the countdown follows the server, not the device). */
  serverNow: number
  status: AttemptStatus
  finished: boolean
  total: number
  answered: number
  correct: number | null
  score: number | null
  resultsVisible: boolean
  questions: AttemptQuestion[]
}

export interface TeacherAttempt {
  id: string
  studentId: string
  status: AttemptStatus
  startedAt: string
  deadline: string
  finishedAt: string | null
  handedIn: boolean
  total: number
  correct: number
  answered: number
  score: number | null
  seconds: number
  questions: { kind: TestKind; word: string; meaning: string; options: string[]; given: string | null; correct: boolean; right: string; answeredAt: string | null; seconds: number }[]
}
export interface TestResults {
  test: TestInfo
  className: string
  serverNow: number
  rows: { student: { id: string; name: string; username: string; inClass: boolean }; attempt: TeacherAttempt | null }[]
}

export interface NewTest { title: string; dates: string[]; questionCount: number; kinds: TestKind[]; minutes: number; opensAt: string; closesAt: string }

const data = <T,>(p: Promise<{ data: { data: T } }>) => p.then((r) => r.data.data)

export const testService = {
  forTeacher: (classId: string) => data<{ students: number; items: TeacherTest[] }>(api.get(`/classes/${classId}/tests`)),
  forStudent: (classId: string) => data<{ items: StudentTest[] }>(api.get(`/classes/${classId}/tests`)),
  create: (classId: string, body: NewTest) => data<TestInfo>(api.post(`/classes/${classId}/tests`, body)),
  update: (id: string, body: Partial<NewTest>) => data<TestInfo>(api.patch(`/tests/${id}`, body)),
  close: (id: string) => data<TestInfo>(api.patch(`/tests/${id}`, { close: true })),
  remove: (id: string) => data<{ deleted: true }>(api.delete(`/tests/${id}`)),
  results: (id: string) => data<TestResults>(api.get(`/tests/${id}/results`)),
  /** Start, or come back to, the one attempt. */
  start: (id: string) => data<Attempt>(api.post(`/tests/${id}/attempts`)),
  attempt: (attemptId: string) => data<Attempt>(api.get(`/test-attempts/${attemptId}`)),
  answer: (attemptId: string, index: number, given: string, msSpent: number) => data<Attempt>(api.put(`/test-attempts/${attemptId}/answers/${index}`, { given, msSpent })),
  finish: (attemptId: string) => data<Attempt>(api.post(`/test-attempts/${attemptId}/finish`)),
}
