import { api, type SessionPayload } from './api'
import type { PosCode } from '../../server/src/utils/dictionaryRules'

export interface TeacherClass {
  id: string
  name: string
  joinCode: string
  archived: boolean
  studentCount: number
  createdAt: string
  /** Boxes of the "Xếp loại từ" exercise. */
  posBoxes: PosCode[]
  /** Class leaderboard shown to students (on unless the teacher turned it off). */
  leaderboardOn: boolean
}
export interface ClassStudent { id: string; name: string; username: string; joinedAt: string }
export interface TeacherClassDetail extends TeacherClass { students: ClassStudent[] }
export interface StudentClass { id: string; name: string; teacherName: string; archived: boolean; posBoxes: PosCode[]; leaderboardOn: boolean }

const data = <T,>(p: Promise<{ data: { data: T } }>) => p.then((r) => r.data.data)

export const authService = {
  login: (identifier: string, password: string) =>
    data<SessionPayload>(api.post('/auth/sessions', { identifier, password })),
  registerTeacher: (body: { name: string; email: string; password: string; inviteCode: string }) =>
    data<SessionPayload>(api.post('/auth/teachers', body)),
  registerStudent: (body: { name: string; username: string; password: string; joinCode: string }) =>
    data<SessionPayload & { joinedClass: { id: string; name: string } }>(api.post('/auth/students', body)),
}

export const classService = {
  listForTeacher: () => data<TeacherClass[]>(api.get('/classes')),
  listForStudent: () => data<StudentClass[]>(api.get('/classes')),
  get: (id: string) => data<TeacherClassDetail>(api.get(`/classes/${id}`)),
  getForStudent: (id: string) => data<StudentClass>(api.get(`/classes/${id}`)),
  create: (name: string) => data<TeacherClass>(api.post('/classes', { name })),
  update: (id: string, body: { name?: string; archived?: boolean; posBoxes?: PosCode[]; leaderboardOn?: boolean }) => data<TeacherClass>(api.put(`/classes/${id}`, body)),
  regenerateCode: (id: string) => data<TeacherClass>(api.post(`/classes/${id}/join-code`)),
  removeStudent: (id: string, studentId: string) => data<{ removed: string }>(api.delete(`/classes/${id}/students/${studentId}`)),
  resetPassword: (id: string, studentId: string, password: string) =>
    data<{ reset: true }>(api.put(`/classes/${id}/students/${studentId}/password`, { password })),
  previewCode: (code: string) =>
    data<{ className: string; teacherName: string }>(api.get(`/join-codes/${encodeURIComponent(code)}`)),
  join: (joinCode: string) =>
    data<{ id: string; name: string; alreadyMember: boolean }>(api.post('/class-memberships', { joinCode })),
}
