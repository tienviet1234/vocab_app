/**
 * Turn what a teacher/student pastes (or a spreadsheet's rows) into word rows.
 * Pure functions, unit tested (vocabImport.test.ts). Validation and the duplicate
 * key come from the SERVER rules file, so the preview shows exactly what the
 * server will accept.
 *
 * Accepted shapes (one word per line):
 *   apple<TAB>quả táo<TAB>I eat an apple.      ← copied from Excel / Google Sheets
 *   apple - quả táo | apple: quả táo | apple = quả táo
 *   1. apple /ˈæp.əl/ (n): quả táo             ← numbering, IPA, part of speech
 * Pronunciation and part of speech written in the source are KEPT (as the teacher's own
 * values); the ones not written stay undefined and are filled from the dictionary later.
 * One IPA without saying US/UK is used for both.
 */
import { itemProblem, vocabKey, VOCAB_LIMITS } from '../../server/src/utils/vocabRules'
import { cleanIpa, parsePosList, type PosCode } from '../../server/src/utils/dictionaryRules'

export interface ParsedRow {
  /** 1-based line/row number in the source, shown in the preview. */
  line: number
  word: string
  meaning: string
  example: string
  /** undefined = not written in the source (filled from the dictionary before saving). */
  ipaUS?: string
  ipaUK?: string
  pos?: PosCode[]
  /** Why this row will NOT be saved (null = will be saved). */
  problem: string | null
}

const BULLET = /^\s*(?:[-•*+–]\s+|\d{1,3}\s*[.)]\s*)/
// Order matters: the first separator found in a line wins.
const SEPARATORS = [' | ', '|', '\t', ' = ', ' – ', ' — ', ' - ', ':']
const IPA = /\s*([/[])([^/\]]{1,60})[/\]]\s*/g
const IPA_CELL = /^\s*[/[][^/\]]{1,100}[/\]]\s*$/
const POS_CELL = /^\s*\(?\s*(n|v|adj|adv|prep|pron|conj|det|interj|num|noun|verb|adjective|adverb)\.?\s*\)?\s*$/i
const WORD_CLASS = /\s*\((n|v|adj|adv|prep|pron|conj|phr|phr\.?\s?v|n\.|v\.|adj\.|adv\.)\)\s*/i

/**
 * "apple /ˈæp.əl/ (n)" → word "apple", ipa "ˈæp.əl", pos [noun]. A word class that is
 * not a part of speech ("(phr)") stays in front of the meaning, as before.
 */
function splitWordPart(raw: string): { word: string; ipa?: string; pos?: PosCode[]; wordClass: string } {
  const ipaMatch = [...raw.matchAll(IPA)][0]
  let word = raw.replace(IPA, ' ')
  const m = word.match(WORD_CLASS)
  if (m) word = word.replace(WORD_CLASS, ' ')
  const pos = m ? parsePosList(m[1]) : []
  return {
    word: word.replace(/\s+/g, ' ').trim(),
    ...(ipaMatch ? { ipa: cleanIpa(ipaMatch[2]) } : {}),
    ...(pos.length ? { pos } : {}),
    wordClass: m && !pos.length ? `(${m[1].toLowerCase().replace(/\s+/g, ' ')})` : '',
  }
}

/** Optional values given by column (header) or found in the cells. */
interface Given { ipa?: string; ipaUS?: string; ipaUK?: string; pos?: string }

function rowFrom(line: number, cells: string[], given: Given = {}): ParsedRow {
  const trimmed = cells.map((c) => c.trim())
  // Without a header, a cell that is ONLY an IPA ("/ˈæp.əl/") or ONLY a part of speech ("(n)") is that.
  const found: Given = { ...given }
  const kept = trimmed.filter((c, i) => {
    if (i === 0) return true
    if (found.ipa === undefined && IPA_CELL.test(c)) { found.ipa = c; return false }
    if (found.pos === undefined && POS_CELL.test(c)) { found.pos = c; return false }
    return true
  })
  const [rawWord = '', rawMeaning = '', ...rest] = kept
  const part = splitWordPart(rawWord)
  const meaning = [part.wordClass, rawMeaning].filter(Boolean).join(' ')
  const example = rest.filter(Boolean).join(' ').trim()
  const both = found.ipa !== undefined && found.ipa.trim() ? cleanIpa(found.ipa) : part.ipa
  const us = found.ipaUS?.trim() ? cleanIpa(found.ipaUS) : both
  const uk = found.ipaUK?.trim() ? cleanIpa(found.ipaUK) : both
  const posList = found.pos?.trim() ? parsePosList(found.pos) : part.pos
  const details = {
    ...(us !== undefined ? { ipaUS: us } : {}),
    ...(uk !== undefined ? { ipaUK: uk } : {}),
    ...(posList?.length ? { pos: posList } : {}),
  }
  return { line, word: part.word, meaning, example, ...details, problem: itemProblem({ word: part.word, meaning, example, ...details }) }
}

function splitLine(text: string): string[] {
  const body = text.replace(BULLET, '')
  for (const sep of SEPARATORS) {
    const at = body.indexOf(sep)
    if (at > 0) return [body.slice(0, at), ...body.slice(at + sep.length).split(sep)]
  }
  return [body]
}

const plain = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').toLowerCase().trim()
const HEADERS = {
  word: ['tu', 'tu vung', 'tu moi', 'word', 'words', 'new word', 'new words', 'vocabulary', 'vocab', 'english', 'tieng anh'],
  meaning: ['nghia', 'nghia tieng viet', 'dich nghia', 'meaning', 'tieng viet', 'vietnamese', 'translation'],
  example: ['vi du', 'cau vi du', 'example', 'examples', 'example sentence', 'sentence'],
  ipa: ['phien am', 'ipa', 'pronunciation', 'phat am', 'transcription'],
  ipaUS: ['phien am my', 'phien am anh my', 'anh my', 'ipa us', 'us', 'us ipa', 'american'],
  ipaUK: ['phien am anh', 'phien am anh anh', 'anh anh', 'ipa uk', 'uk', 'uk ipa', 'british'],
  pos: ['loai tu', 'tu loai', 'pos', 'word class', 'part of speech', 'type'],
}

interface Columns { word: number; meaning: number; example: number; ipa: number; ipaUS: number; ipaUK: number; pos: number }

/** Column indexes if `cells` is a header row, else null. */
function headerColumns(cells: string[]): Columns | null {
  const norm = cells.map(plain)
  const find = (names: string[]) => norm.findIndex((c) => names.includes(c))
  const word = find(HEADERS.word)
  const meaning = find(HEADERS.meaning)
  return word >= 0 && meaning >= 0
    ? { word, meaning, example: find(HEADERS.example), ipa: find(HEADERS.ipa), ipaUS: find(HEADERS.ipaUS), ipaUK: find(HEADERS.ipaUK), pos: find(HEADERS.pos) }
    : null
}

const isNumberCell = (s: string) => /^\d{1,4}[.)]?$/.test(s.trim())

/** Rows of a table (spreadsheet or tab-separated paste). Header row optional. */
export function parseTableRows(rows: unknown[][]): ParsedRow[] {
  const cellsOf = (r: unknown[]) => r.map((c) => (c == null ? '' : String(c)))
  const firstIndex = rows.findIndex((r) => cellsOf(r).some((c) => c.trim()))
  if (firstIndex < 0) return []
  const header = headerColumns(cellsOf(rows[firstIndex]))
  const out: ParsedRow[] = []
  rows.forEach((r, i) => {
    if (header && i <= firstIndex) return
    const cells = cellsOf(r)
    if (!cells.some((c) => c.trim())) return
    if (header) {
      const at = (col: number) => (col >= 0 ? cells[col] ?? '' : undefined)
      out.push(rowFrom(i + 1, [cells[header.word] ?? '', cells[header.meaning] ?? '', at(header.example) ?? ''], {
        ipa: at(header.ipa), ipaUS: at(header.ipaUS), ipaUK: at(header.ipaUK), pos: at(header.pos),
      }))
      return
    }
    // No header: non-empty cells in order, dropping a leading "STT" number column.
    const filled = cells.filter((c) => c.trim())
    if (filled.length > 1 && isNumberCell(filled[0])) filled.shift()
    out.push(rowFrom(i + 1, filled))
  })
  return out
}

/** What was pasted into the box. Tab-separated (from Excel/Sheets) is read as a table. */
export function parsePastedText(text: string): ParsedRow[] {
  const lines = text.replace(/\r\n?/g, '\n').split('\n')
  if (lines.some((l) => l.includes('\t'))) return parseTableRows(lines.map((l) => l.split('\t')))
  const out: ParsedRow[] = []
  lines.forEach((l, i) => {
    if (!l.trim()) return
    out.push(rowFrom(i + 1, splitLine(l)))
  })
  return out
}

/**
 * Mark rows the server would skip: already in the target list, or repeated
 * earlier in the same paste. Invalid rows keep their own problem.
 */
export function markDuplicates(rows: ParsedRow[], existingWords: string[]): ParsedRow[] {
  const existing = new Set(existingWords.map(vocabKey))
  const seen = new Map<string, number>()
  return rows.map((r) => {
    if (r.problem) return r
    const key = vocabKey(r.word)
    if (existing.has(key)) return { ...r, problem: 'Đã có trong danh sách ngày này.' }
    const first = seen.get(key)
    if (first !== undefined) return { ...r, problem: `Trùng với dòng ${first}.` }
    seen.set(key, r.line)
    return r
  })
}

export const MAX_ITEMS_PER_SAVE = VOCAB_LIMITS.perRequest

/** Items to send: rows without a problem. Pronunciation / part of speech only when known. */
export function itemsToSave(rows: ParsedRow[]) {
  return rows.filter((r) => !r.problem).map(({ word, meaning, example, ipaUS, ipaUK, pos }) => ({
    word, meaning, example,
    ...(ipaUS !== undefined ? { ipaUS } : {}),
    ...(ipaUK !== undefined ? { ipaUK } : {}),
    ...(pos !== undefined ? { pos } : {}),
  }))
}
