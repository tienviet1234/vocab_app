import { api } from './api'
import type { PoolWord, StudyItem } from '@/business/quiz'
import type { ProgressSummary, WordStatus } from '../../server/src/utils/srsRules'

export type { WordStatus }

export interface StudySet {
  today: string; mode: 'day' | 'group' | 'review'; items: StudyItem[]; pool: PoolWord[]
  group?: { id: string; name: string; emoji: string }
}
export interface MyProgress {
  today: string
  summary: ProgressSummary
  byDate: { date: string; total: number; mastered: number; learning: number }[]
  words: { wordId: string; status: WordStatus; box: number; dueDate: string }[]
}

const data = <T,>(p: Promise<{ data: { data: T } }>) => p.then((r) => r.data.data)

export const studyService = {
  /** One lesson day, one of the student's groups, or (neither) today's review. */
  items: (classId: string, opts: { date?: string; groupId?: string } = {}) =>
    data<StudySet>(api.get(`/classes/${classId}/study-items`, { params: opts.groupId ? { groupId: opts.groupId } : opts.date ? { date: opts.date } : {} })),
  myProgress: (classId: string) => data<MyProgress>(api.get(`/classes/${classId}/my-progress`)),
}

export const STATUS_INFO: Record<WordStatus, { label: string; dot: string }> = {
  new: { label: 'Mới', dot: '⚪' },
  learning: { label: 'Đang học', dot: '🟡' },
  mastered: { label: 'Đã thuộc', dot: '🟢' },
}
