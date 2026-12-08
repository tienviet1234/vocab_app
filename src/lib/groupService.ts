import { api } from './api'
import type { PosCode } from '../../server/src/utils/dictionaryRules'
import type { GroupEmoji } from '../../server/src/utils/groupRules'

export interface GroupWord { id: string; date: string; scope: 'class' | 'student'; word: string; meaning: string; ipaUS: string; ipaUK: string; pos: PosCode[]; emoji?: string; imageUrl?: string }
export interface WordGroup { id: string; name: string; emoji: GroupEmoji; words: GroupWord[]; createdAt: string; updatedAt: string }
export interface AddWordsResult { group: WordGroup; added: number; alreadyIn: number; notVisible: number; overLimit: number }

const data = <T,>(p: Promise<{ data: { data: T } }>) => p.then((r) => r.data.data)

/** A student's own word groups. Only the student changes them; the teacher passes studentId to look. */
export const groupService = {
  list: (classId: string, studentId?: string) =>
    data<WordGroup[]>(api.get('/word-groups', { params: studentId ? { classId, studentId } : { classId } })),
  create: (classId: string, name: string, emoji: GroupEmoji) => data<WordGroup>(api.post('/word-groups', { classId, name, emoji })),
  update: (id: string, body: { name?: string; emoji?: GroupEmoji }) => data<WordGroup>(api.put(`/word-groups/${id}`, body)),
  remove: (id: string) => data<{ id: string }>(api.delete(`/word-groups/${id}`)),
  addWords: (id: string, wordIds: string[]) => data<AddWordsResult>(api.post(`/word-groups/${id}/words`, { wordIds })),
  removeWord: (id: string, wordId: string) => data<WordGroup>(api.delete(`/word-groups/${id}/words/${wordId}`)),
}
