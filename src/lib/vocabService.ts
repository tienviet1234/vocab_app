import { api } from './api'
import type { DaySummary } from '@/business/lessonDays'
import type { StudentVocabKind, VocabKind } from '../../server/src/utils/vocabRules'
import type { DictEntry, PosCode } from '../../server/src/utils/dictionaryRules'

export type { StudentVocabKind, VocabKind }

export interface VocabWord {
  id: string
  date: string
  scope: 'class' | 'student'
  kind: VocabKind
  word: string
  meaning: string
  example: string
  /** Without slashes; '' = none. */
  ipaUS: string
  ipaUK: string
  /** Main part of speech first. */
  pos: PosCode[]
  /** Picture set by the class's teacher (phase 10): '' = none. `imageUrl` is a signed address under /api. */
  emoji: string
  imageUrl: string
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

/** Pronunciation / part of speech left out = the server fills them from its dictionary. */
export interface NewItem { word: string; meaning: string; example: string; ipaUS?: string; ipaUK?: string; pos?: PosCode[] }

export interface NewWords {
  classId: string
  date: string
  scope: 'class' | 'student'
  kind: VocabKind
  studentId?: string
  items: NewItem[]
}

const data = <T,>(p: Promise<{ data: { data: T } }>) => p.then((r) => r.data.data)

export const vocabService = {
  days: (classId: string) => data<DaySummary[]>(api.get(`/classes/${classId}/vocab-days`)),
  ofDay: (classId: string, date: string) => data<VocabWord[]>(api.get('/vocab-words', { params: { classId, date } })),
  /** Every word the reader can see in the class, newest day first (group word picker). */
  allDays: (classId: string) => data<VocabWord[]>(api.get('/vocab-words', { params: { classId } })),
  create: (body: NewWords) => data<SaveResult>(api.post('/vocab-words', body)),
  update: (id: string, body: { word?: string; meaning?: string; example?: string; kind?: VocabKind; ipaUS?: string; ipaUK?: string; pos?: PosCode[]; emoji?: string }) =>
    data<VocabWord>(api.put(`/vocab-words/${id}`, body)),
  remove: (id: string) => data<{ id: string }>(api.delete(`/vocab-words/${id}`)),
}

/** Pictures for words — the class's teacher only (the server checks). */
export const pictureService = {
  setEmoji: (id: string, emoji: string) => data<VocabWord>(api.put(`/vocab-words/${id}`, { emoji })),
  /** `base64` = the picture already shrunk on this device (lib/imageShrink.ts). */
  setImage: (id: string, base64: string) => data<VocabWord>(api.put(`/vocab-words/${id}/image`, { data: base64 })),
  removeImage: (id: string) => data<VocabWord>(api.delete(`/vocab-words/${id}/image`)),
  /** Give the suggested emoji to every word of the day that has none. */
  fillEmoji: (classId: string, date?: string) =>
    data<{ checked: number; filled: number }>(api.post(`/classes/${classId}/emoji-fills`, date ? { date } : {})),
}

/** Full address of a word picture (the server gives a path under /api). */
export const pictureSrc = (imageUrl: string) => (imageUrl ? `${import.meta.env.VITE_API_URL ?? ''}${imageUrl}` : '')

export const dictionaryService = {
  lookup: (words: string[]) => data<(DictEntry & { word: string })[]>(api.get('/dictionary-entries', { params: { words } })),
  /** Fill EMPTY pronunciation / part of speech of saved words (teacher: whole class; student: own words). */
  fill: (classId: string, date?: string) =>
    data<{ checked: number; filled: number; notFound: number }>(api.post(`/classes/${classId}/dictionary-fills`, date ? { date } : {})),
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
