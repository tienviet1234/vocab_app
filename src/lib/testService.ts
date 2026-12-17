import { api, type SessionPayload } from './api'
import { deviceId } from './device'
import type { PictureId } from '../../server/src/utils/familyRules'
import type { LiveState, RoomState } from '../../server/src/utils/roomRules'
import type { AskAgain } from '../../server/src/utils/askAgainRules'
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
  /** "📺 Kiểm tra tại lớp": joined with the projected code, started by the teacher for everybody. */
  room: boolean
  roomStartedAt: string | null
}
export interface TeacherTest extends TestInfo { started: number; finished: number }
export interface StudentTest extends TestInfo { joined: boolean; status: AttemptStatus; attemptId: string | null; score: number | null; correct: number | null; total: number | null }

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
export interface Live { state: LiveState; since: number | null }
export type CheckResult = 'knows' | 'doesNot'
export interface ResultRow {
  student: { id: string; name: string; username: string; inClass: boolean }
  attempt: (TeacherAttempt & { check?: { result: CheckResult; at: string } | null }) | null
  joined?: 'code' | 'teacher' | null
  live?: Live
  askAgain?: (AskAgain & { awayTimes: number }) | null
}
export interface RoomBoard {
  test: TestInfo
  className: string
  state: RoomState
  serverNow: number
  code: string | null
  codeMsLeft: number
  students: { id: string; name: string; joined: 'code' | 'teacher' | null; live: Live; answered: number; total: number }[]
}
/** What a right code opens: the names to pick from. */
export interface RoomTicket {
  testId: string
  classId: string
  ticket: string
  title: string
  className: string
  joinCode: string
  students: { id: string; name: string; joined: boolean; hasPicture: boolean }[]
}
export interface TestResults {
  test: TestInfo
  className: string
  serverNow: number
  rows: ResultRow[]
}

export interface NewTest { title: string; dates: string[]; questionCount: number; kinds: TestKind[]; minutes: number; opensAt: string; closesAt: string; room?: boolean }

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
  start: (id: string) => data<Attempt>(api.post(`/tests/${id}/attempts`, { deviceId: deviceId() })),
  attempt: (attemptId: string) => data<Attempt>(api.get(`/test-attempts/${attemptId}`)),
  answer: (attemptId: string, index: number, given: string, msSpent: number) => data<Attempt>(api.put(`/test-attempts/${attemptId}/answers/${index}`, { given, msSpent, deviceId: deviceId() })),
  /** The child left the screen / came back (after `ms`) / is still there. */
  presence: (attemptId: string, state: 'away' | 'back' | 'here', index: number, ms?: number) =>
    data<{ saved: boolean }>(api.post(`/test-attempts/${attemptId}/presence`, { state, index, ms, deviceId: deviceId() })),
  /** After asking the child aloud ("Nên hỏi lại"). The score stays. */
  check: (id: string, studentId: string, result: CheckResult) => data<{ saved: true }>(api.put(`/tests/${id}/students/${studentId}/check`, { result })),
  // "📺 Kiểm tra tại lớp"
  room: (id: string) => data<RoomBoard>(api.get(`/tests/${id}/room`)),
  roomStart: (id: string) => data<TestInfo>(api.post(`/tests/${id}/room-start`)),
  letIn: (id: string, studentId: string) => data<{ joined: true }>(api.post(`/tests/${id}/room-entries`, { studentId })),
  openTicket: (code: string) => data<RoomTicket>(api.post('/room-codes', { code })),
  joinRoom: (ticket: string) => data<{ testId: string; classId: string }>(api.post('/room-entries', { ticket })),
  roomLogin: (ticket: string, studentId: string, picture: PictureId) =>
    data<SessionPayload & { testId: string; classId: string }>(api.post('/auth/room-sessions', { ticket, studentId, picture })),
  finish: (attemptId: string) => data<Attempt>(api.post(`/test-attempts/${attemptId}/finish`)),
}
