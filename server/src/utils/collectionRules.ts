/**
 * Mascot sets: collect every mascot of a set → its avatar frame is unlocked. The
 * student chooses which unlocked frame to wear (or none); it shows around their
 * picture on the leaderboard. Shared by server (checks) and client (draws). Opened
 * boxes never go away, so a set once complete stays complete.
 * Never rename a set id: students' choices store it.
 */
import { MASCOT_BY_ID } from './mascots.js'

export interface MascotSet {
  id: string
  name: string
  emoji: string
  mascots: readonly string[]
}

export const MASCOT_SETS: readonly MascotSet[] = [
  { id: 'vuon-nho', name: 'Khu vườn nhỏ', emoji: '🌱', mascots: ['mam-xanh', 'be-nam', 'coc-com', 'keo-bong'] },
  { id: 'ban-thu', name: 'Bạn thú cưng', emoji: '🐾', mascots: ['meo-muop', 'tho-bong', 'banh-bao', 'rong-con'] },
  { id: 'bau-troi', name: 'Bầu trời', emoji: '☁️', mascots: ['may-bong', 'sao-bang', 'dj-am-thanh', 'ky-lan-sac-mau'] },
  { id: 'lau-dai-chu', name: 'Lâu đài chữ', emoji: '👑', mascots: ['cu-chu', 'but-chi-chip', 'vua-tu-vung', 'nhi-tiec-tung', 'rong-vang-tri-thuc'] },
]
export const MASCOT_SET_BY_ID = new Map(MASCOT_SETS.map((s) => [s.id, s]))

/** The set a mascot belongs to (every mascot is in exactly one). */
export const setOfMascot = (mascotId: string) => MASCOT_SETS.find((s) => s.mascots.includes(mascotId))

export interface SetProgress { id: string; have: number; total: number; complete: boolean }

export function setProgress(owned: Iterable<string>): SetProgress[] {
  const mine = new Set(owned)
  return MASCOT_SETS.map((s) => {
    const have = s.mascots.filter((m) => mine.has(m)).length
    return { id: s.id, have, total: s.mascots.length, complete: have === s.mascots.length }
  })
}

export const completedSets = (owned: Iterable<string>) => setProgress(owned).filter((p) => p.complete).map((p) => p.id)

/** Sets completed by adding `mascotId` to `before` (for the "full set!" moment). */
export function setsCompletedBy(before: Iterable<string>, mascotId: string): string[] {
  const had = new Set(before)
  if (had.has(mascotId)) return []
  const was = new Set(completedSets(had))
  return completedSets([...had, mascotId]).filter((id) => !was.has(id))
}

/** Why this frame cannot be worn (null = fine; `null` frame = take it off). */
export function frameProblem(frame: string | null, owned: Iterable<string>): string | null {
  if (frame === null) return null
  const set = MASCOT_SET_BY_ID.get(frame)
  if (!set) return 'Không có khung này.'
  if (!completedSets(owned).includes(frame)) return `Em cần gom đủ bộ ${set.name} để đeo khung này.`
  return null
}

/** The frame shown: the student's choice, while its set is complete. */
export const wornFrame = (chosen: string | null | undefined, owned: Iterable<string>): string | null =>
  chosen && frameProblem(chosen, owned) === null ? chosen : null

/** Every set id is unique and every mascot is in exactly one set — checked by the tests. */
export const allSetMascots = () => MASCOT_SETS.flatMap((s) => s.mascots).filter((m) => MASCOT_BY_ID.has(m))
