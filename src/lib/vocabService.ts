import { api } from './api'
import type { DaySummary } from '@/business/lessonDays'
import type { StudentVocabKind, VocabKind } from '../../server/src/utils/vocabRules'

export type { StudentVocabKind, VocabKind }

export interface VocabWord {
  id: string
  date: string
  scope: 'class' | 'student'
  kind: VocabKind
  word: string
  meaning: string
  example: string
  createdAt: string
  studentId?: string
  studentName?: string
  /** Notebook word the teacher added — read-only for the student. */
  addedByTeacher?: boolean
}

export interface SaveResult {
  added: VocabWord[]
  skipped: { word: string; reason: 'duplicate' | 'invalid' }[]
}

export interface NewWords {
  classId: string
  date: string
  scope: 'class' | 'student'
  kind: VocabKind
  studentId?: string
  items: { word: string; meaning: string; example: string }[]
}

const data = <T,>(p: Promise<{ data: { data: T } }>) => p.then((r) => r.data.data)

export const vocabService = {
  days: (classId: string) => data<DaySummary[]>(api.get(`/classes/${classId}/vocab-days`)),
  ofDay: (classId: string, date: string) => data<VocabWord[]>(api.get('/vocab-words', { params: { classId, date } })),
  create: (body: NewWords) => data<SaveResult>(api.post('/vocab-words', body)),
  update: (id: string, body: { word?: string; meaning?: string; example?: string; kind?: VocabKind }) =>
    data<VocabWord>(api.put(`/vocab-words/${id}`, body)),
  remove: (id: string) => data<{ id: string }>(api.delete(`/vocab-words/${id}`)),
}

export const KIND_INFO: Record<VocabKind, { emoji: string; label: string; studentLabel: string }> = {
  lesson: { emoji: '📚', label: 'Từ của buổi học', studentLabel: 'Từ của buổi học' },
  assigned: { emoji: '📝', label: 'Cô yêu cầu soạn', studentLabel: 'Cô yêu cầu soạn' },
  notMemorized: { emoji: '🔁', label: 'Dò bài chưa thuộc', studentLabel: 'Dò bài em chưa thuộc' },
  notUnderstood: { emoji: '❓', label: 'Chưa hiểu trong bài tập', studentLabel: 'Em chưa hiểu trong bài tập' },
}

export const STUDENT_KINDS: StudentVocabKind[] = ['assigned', 'notMemorized', 'notUnderstood']

/** One-line summary of a save, naming skipped words (nothing silently dropped). */
export function saveSummary(r: SaveResult): string {
  const parts = [`Đã lưu ${r.added.length} từ.`]
  const dup = r.skipped.filter((s) => s.reason === 'duplicate').map((s) => s.word)
  const bad = r.skipped.filter((s) => s.reason === 'invalid').map((s) => s.word)
  if (dup.length) parts.push(`Bỏ qua ${dup.length} từ đã có: ${dup.slice(0, 5).join(', ')}${dup.length > 5 ? '…' : ''}.`)
  if (bad.length) parts.push(`Bỏ qua ${bad.length} dòng không hợp lệ.`)
  return parts.join(' ')
}
