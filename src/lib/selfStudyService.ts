import { api } from './api'
import type { SubmissionPhoto } from './homeworkService'
import type { GoalRule, GoalState, NewGoal, PromiseSummary } from '../../server/src/utils/promiseRules'

/** A goal the student set, with every day worked out by the server (promiseRules.ts). */
export interface Goal extends GoalRule, GoalState {
  id: string
  /** "Mỗi ngày ôn 20 từ" */
  name: string
  /** "15/12 đến 21/12" */
  when: string
  createdAt: string
}
export interface StudentGoals extends PromiseSummary { goals: Goal[] }
export interface MyGoals extends StudentGoals {
  today: string
  /** Words the student can study in this class. */
  words: number
}
export interface ClassGoals { today: string; students: (StudentGoals & { studentId: string; name: string })[] }

export interface SelfWork {
  id: string
  title: string
  text: string
  submittedAt: string
  photos: SubmissionPhoto[]
  photosDeletedAt: string | null
  score: number | null
  comment: string
  /** The teacher looked at it, with or without a score. */
  reviewedAt: string | null
}
export type ClassSelfWork = SelfWork & { studentId: string; studentName: string }
export interface SelfWorkPhoto { data: string; evidence?: string }

const data = <T,>(p: Promise<{ data: { data: T } }>) => p.then((r) => r.data.data)

/** "Em tự học": the student's own goals, and work handed in without being asked. */
export const selfStudyService = {
  myGoals: (classId: string) => data<MyGoals>(api.get(`/classes/${classId}/goals`)),
  classGoals: (classId: string) => data<ClassGoals>(api.get(`/classes/${classId}/goals`)),
  setGoal: (classId: string, body: NewGoal & { clientId: string }) => data<MyGoals>(api.post(`/classes/${classId}/goals`, body)),
  stopGoal: (id: string) => data<MyGoals>(api.patch(`/goals/${id}`, { stopped: true })),
  myWorks: (classId: string) => data<{ items: SelfWork[] }>(api.get(`/classes/${classId}/self-works`)).then((r) => r.items),
  classWorks: (classId: string) => data<{ items: ClassSelfWork[] }>(api.get(`/classes/${classId}/self-works`)).then((r) => r.items),
  /** One request with everything: a hand-in is either all there or not at all. */
  handIn: (classId: string, body: { clientId: string; title: string; text: string; photos: SelfWorkPhoto[] }) =>
    data<SelfWork>(api.post(`/classes/${classId}/self-works`, body)),
  review: (id: string, score: number | null, comment: string) => data<SelfWork>(api.put(`/self-works/${id}/review`, { score, comment })),
}
