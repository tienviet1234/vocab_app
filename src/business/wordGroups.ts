/**
 * The "add words to a group" picker — pure, unit tested (wordGroups.test.ts).
 * Children often type without Vietnamese accents: "qua tao" finds "quả táo".
 */
import type { PosCode } from '../../server/src/utils/dictionaryRules'

export interface PickerWord { id: string; date: string; word: string; meaning: string; pos: readonly PosCode[] }

/** Lower case, no accents, single spaces — for matching only. */
export function searchKey(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/\s+/g, ' ').trim()
}

/**
 * Words that can still be added, grouped by lesson day (newest first, words in the
 * order given). `pos` = only words with that part of speech ('' = any).
 */
export function pickerDays<W extends PickerWord>(words: readonly W[], inGroup: ReadonlySet<string>, search: string, pos: PosCode | ''): { date: string; words: W[] }[] {
  const q = searchKey(search)
  const days = new Map<string, W[]>()
  for (const w of words) {
    if (inGroup.has(w.id)) continue
    if (pos && !w.pos.includes(pos)) continue
    if (q && !searchKey(w.word).includes(q) && !searchKey(w.meaning).includes(q)) continue
    days.set(w.date, [...(days.get(w.date) ?? []), w])
  }
  return [...days.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([date, list]) => ({ date, words: list }))
}

/** Tick / untick every word of a day: all ticked → untick all, else tick all. */
export function toggleDay(selected: ReadonlySet<string>, dayWordIds: readonly string[]): Set<string> {
  const next = new Set(selected)
  const allIn = dayWordIds.length > 0 && dayWordIds.every((id) => next.has(id))
  for (const id of dayWordIds) {
    if (allIn) next.delete(id)
    else next.add(id)
  }
  return next
}
