/**
 * Pronunciation + part of speech in the add-words preview — pure, unit tested
 * (wordDetails.test.ts). Rows come from vocabImport; what the source did not say is
 * filled from the dictionary (GET /dictionary-entries) and marked as filled by the app,
 * so the teacher sees what to check. A row the teacher edited keeps the edit.
 */
import { fillEmptyDetails, lookupKey, type DictEntry, type PosCode, type WordDetails } from '../../server/src/utils/dictionaryRules'
import type { ParsedRow } from './vocabImport'

export interface DetailsRow extends ParsedRow {
  /** Which values the APP filled (not written by the teacher) — shown as "tự điền". */
  autoFilled?: { ipaUS?: boolean; ipaUK?: boolean; pos?: boolean }
}

export interface DetailsEdit { ipaUS: string; ipaUK: string; pos: PosCode[] }

/** Words to ask the dictionary about: valid rows that miss something, each once. */
export function wordsToLookUp(rows: ParsedRow[]): string[] {
  const keys = new Set<string>()
  const out: string[] = []
  for (const r of rows) {
    if (r.problem || (r.ipaUS !== undefined && r.ipaUK !== undefined && r.pos !== undefined)) continue
    const k = lookupKey(r.word)
    if (k && !keys.has(k)) { keys.add(k); out.push(r.word) }
  }
  return out
}

/**
 * Rows with the dictionary's values in the fields the source left out. A field the
 * dictionary does not know becomes '' / [] (so the server does not look it up again).
 * Rows whose words were not looked up yet stay as they are.
 */
export function applyLookups(rows: ParsedRow[], entries: Map<string, DictEntry>, edits: Map<number, DetailsEdit> = new Map()): DetailsRow[] {
  return rows.map((r) => {
    const edit = edits.get(r.line)
    if (edit) return { ...r, ...edit, autoFilled: {} }
    const e = entries.get(lookupKey(r.word))
    if (!e || r.problem) return r
    return {
      ...r,
      ipaUS: r.ipaUS ?? e.us,
      ipaUK: r.ipaUK ?? e.uk,
      pos: r.pos ?? e.pos,
      autoFilled: { ipaUS: r.ipaUS === undefined && !!e.us, ipaUK: r.ipaUK === undefined && !!e.uk, pos: r.pos === undefined && e.pos.length > 0 },
    }
  })
}

/** Toggle one part of speech; the first one picked is the main one. */
export function togglePos(list: readonly PosCode[], p: PosCode, max = 4): PosCode[] {
  if (list.includes(p)) return list.filter((x) => x !== p)
  return list.length >= max ? [...list] : [...list, p]
}

/** Saved words missing a pronunciation or part of speech (candidates for a fill). */
export const wordsMissingDetails = <T extends WordDetails>(words: T[]): T[] =>
  words.filter((w) => !w.ipaUS || !w.ipaUK || !w.pos?.length)

/**
 * Saved words the dictionary can still fill something for — the SAME rule the server's
 * fill uses (fillEmptyDetails), so the count on the button is what a click will fill.
 * A field the dictionary does not know (most rare words have no UK form) does not count,
 * otherwise the button would stay forever. Words not looked up yet are not counted.
 */
export function fillableWords<T extends WordDetails & { word: string }>(words: T[], entries: Map<string, DictEntry>): T[] {
  return words.filter((w) => {
    const e = entries.get(lookupKey(w.word))
    return !!e && Object.keys(fillEmptyDetails(w, e)).length > 0
  })
}
