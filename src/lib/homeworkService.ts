import { api } from './api'
import type { FollowUpView } from '@/business/homeworkView'
import type { HomeworkKind, HomeworkStatus } from '../../server/src/utils/homeworkRules'
import type { Box } from './boxService'

export interface Assignment {
  id: string
  classId: string
  /** Lesson day (YYYY-MM-DD). */
  date: string
  kind: HomeworkKind
  goal: number | null
  /** Short name ("Bài 3 tr.12"); '' = the kind's label. */
  title: string
  instructions: string
  dueAt: string
  createdAt: string
  /** Part of a "bài nhiều phần": the parts share it (and the name, day and due time). */
  setId: string | null
  /** The set's own name; '' = "Bài tập buổi dd/mm" (setName). */
  setTitle: string
}
export interface AssignmentCounts { students: number; handedIn: number; waiting: number; late: number }
export interface SubmissionPhoto { id: string; url: string }
export interface Submission {
  id: string
  text: string
  /** null = a draft (photos added, not handed in yet). */
  submittedAt: string | null
  photos: SubmissionPhoto[]
  score: number | null
  comment: string
  gradedAt: string | null
  photosDeletedAt: string | null
}
export type TeacherAssignment = Assignment & { counts: AssignmentCounts }
export type StudentAssignment = Assignment & { status?: HomeworkStatus; submission: Submission | null }
export type MyHomework = Assignment & { className: string; status: HomeworkStatus }
export type BoardCell = HomeworkStatus & { submissionId: string | null }
export interface HomeworkBoard {
  date: string
  className: string
  dayWords: number | null
  assignments: TeacherAssignment[]
  students: { id: string; name: string }[]
  /** cells[assignmentId][studentId] */
  cells: Record<string, Record<string, BoardCell>>
}
export type GradingSubmission = Submission & { studentId: string; studentName: string; late: boolean }
export interface AssignmentDetail extends Assignment {
  className: string
  status?: HomeworkStatus
  submission?: Submission | null
  /** Student, part of a "bài nhiều phần": the whole set and every part's status. */
  set?: { id: string; name: string; status?: HomeworkStatus; parts: (Assignment & { status?: HomeworkStatus })[] } | null
}
export interface NewPiece { kind: HomeworkKind; goal?: number; title?: string; instructions?: string }
/** Several pieces for one lesson day, one due time ("giỏ bài"); with `set`: ONE "bài nhiều phần". */
export interface NewBundle { date: string; dueAt: string; items: NewPiece[]; set?: { title?: string } }

const data = <T,>(p: Promise<{ data: { data: T } }>) => p.then((r) => r.data.data)

export const homeworkService = {
  /** Teacher: with class counts. */
  forTeacher: (classId: string, date?: string) => data<TeacherAssignment[]>(api.get(`/classes/${classId}/assignments`, { params: date ? { date } : {} })),
  /** Student: with their own status and hand-in. */
  forStudent: (classId: string, date?: string) => data<StudentAssignment[]>(api.get(`/classes/${classId}/assignments`, { params: date ? { date } : {} })),
  mine: () => data<MyHomework[]>(api.get('/me/homework')),
  /** Teacher: who to follow up (past-due homework not done, often late), last `days` days. */
  followUps: (classId: string) => data<{ days: number; students: FollowUpView[] }>(api.get(`/classes/${classId}/homework-followups`)),
  board: (classId: string, date: string) => data<HomeworkBoard>(api.get(`/classes/${classId}/homework-board`, { params: { date } })),
  get: (id: string) => data<AssignmentDetail>(api.get(`/assignments/${id}`)),
  give: (classId: string, body: NewBundle) => data<Assignment[]>(api.post(`/classes/${classId}/assignments`, body)),
  /** `dueAt` / `setTitle` of a part of a set change the whole set. */
  update: (id: string, body: { title?: string; dueAt?: string; instructions?: string; goal?: number; setTitle?: string }) => data<Assignment>(api.put(`/assignments/${id}`, body)),
  /** A part of a set deletes the whole set (`ids`). */
  remove: (id: string) => data<{ id: string; ids: string[] }>(api.delete(`/assignments/${id}`)),
  submissions: (id: string) => data<{ assignment: Assignment; submissions: GradingSubmission[] }>(api.get(`/assignments/${id}/submissions`)),
  grade: (submissionId: string, score: number, comment: string) => data<Submission>(api.put(`/submissions/${submissionId}/grade`, { score, comment })),
  /**
   * `base64` = the photo already shrunk on this device (lib/imageShrink.ts, PHOTO_SHRINK);
   * `evidence` = its small copy (EVIDENCE_SHRINK), kept after the full photo goes.
   */
  addPhoto: (id: string, base64: string, evidence?: string) =>
    data<Submission>(api.post(`/assignments/${id}/submission-photos`, { data: base64, ...(evidence ? { evidence } : {}) })),
  removePhoto: (photoId: string) => data<Submission>(api.delete(`/submission-photos/${photoId}`)),
  /** `earnedBoxes`: blind boxes this hand-in completed (the whole day done on time). */
  handIn: (id: string, text: string) => data<Submission & { earnedBoxes: Box[] }>(api.put(`/assignments/${id}/submission`, { text })),
}

export const pushService = {
  key: () => data<{ publicKey: string | null }>(api.get('/push-key')),
  subscribe: (sub: { endpoint: string; keys: { p256dh: string; auth: string } }) => data<{ on: boolean }>(api.post('/push-subscriptions', sub)),
  unsubscribe: (endpoint: string) => data<{ on: boolean }>(api.delete('/push-subscriptions', { params: { endpoint } })),
}
