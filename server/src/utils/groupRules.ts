/**
 * "Nhóm từ của em" — groups a STUDENT makes and fills with words of any lesson day
 * (class words + own notebook). Not graded; the teacher can only look. Pure, unit
 * tested (groupRules.test.ts); shared with the client: no package imports.
 */
import type { VocabActor } from './vocabRules.js'

export const GROUP_LIMITS = { name: 40, perStudent: 30, words: 300, wordsPerRequest: 200 } as const
/** Icons a child picks from — a fixed list, no free text/images. */
export const GROUP_EMOJIS = ['📂', '⭐', '🐾', '🍎', '🏠', '⚽', '🎨', '🌈', '🚗', '🧸', '🌳', '🍔', '👕', '🎵', '🔤', '❤️'] as const
export type GroupEmoji = (typeof GROUP_EMOJIS)[number]

export const cleanGroupName = (name: string) => name.normalize('NFC').replace(/\s+/g, ' ').trim()
/** Two names that look the same to a child are the same group name. */
export const groupNameKey = (name: string) => cleanGroupName(name).toLocaleLowerCase('vi')

/** Why a group name cannot be used; null = fine. `others` = names of the student's OTHER groups. */
export function groupNameProblem(name: string, others: readonly string[]): string | null {
  const clean = cleanGroupName(name)
  if (!clean) return 'Em đặt tên cho nhóm nhé.'
  if (clean.length > GROUP_LIMITS.name) return `Tên nhóm dài quá (tối đa ${GROUP_LIMITS.name} chữ).`
  if (others.some((o) => groupNameKey(o) === groupNameKey(clean))) return 'Em đã có nhóm tên này rồi.'
  return null
}

/** Teacher of the class: any student's groups. Student: only their own, while in the class. */
export function canReadGroups(actor: VocabActor, owner: string): boolean {
  return actor.role === 'teacher' ? actor.teachesClass : actor.inClass && actor.userId === owner
}

/** Only the student who owns the groups, while in the class. The teacher only looks. */
export function canWriteGroups(actor: VocabActor, owner: string): boolean {
  return actor.role === 'student' && actor.inClass && actor.userId === owner
}

export interface AddWordsPlan {
  toAdd: string[]
  alreadyIn: number
  /** Not a word this student can see in this class (other class, another student's notebook, deleted). */
  notVisible: number
  /** Did not fit under GROUP_LIMITS.words. */
  overLimit: number
}

/** Which of `incoming` to add to a group that already holds `current`. */
export function planAddWords(current: readonly string[], incoming: readonly string[], visibleIds: ReadonlySet<string>): AddWordsPlan {
  const have = new Set(current)
  const plan: AddWordsPlan = { toAdd: [], alreadyIn: 0, notVisible: 0, overLimit: 0 }
  for (const id of new Set(incoming)) {
    if (have.has(id)) { plan.alreadyIn += 1; continue }
    if (!visibleIds.has(id)) { plan.notVisible += 1; continue }
    if (have.size + plan.toAdd.length >= GROUP_LIMITS.words) { plan.overLimit += 1; continue }
    plan.toAdd.push(id)
  }
  return plan
}
