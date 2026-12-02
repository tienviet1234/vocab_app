/**
 * Turn what a teacher/student pastes (or a spreadsheet's rows) into word rows.
 * Pure functions, unit tested (vocabImport.test.ts). Validation and the duplicate
 * key come from the SERVER rules file, so the preview shows exactly what the
 * server will accept.
 *
 * Accepted shapes (one word per line):
 *   apple<TAB>quả táo<TAB>I eat an apple.      ← copied from Excel / Google Sheets
 *   apple - quả táo | apple: quả táo | apple = quả táo
 *   1. apple /ˈæp.əl/ (n): quả táo             ← numbering, IPA, word class
 */
import { itemProblem, vocabKey, VOCAB_LIMITS } from '../../server/src/utils/vocabRules'

export interface ParsedRow {
  /** 1-based line/row number in the source, shown in the preview. */
  line: number
  word: string
  meaning: string
  example: string
  /** Why this row will NOT be saved (null = will be saved). */
  problem: string | null
}

const BULLET = /^\s*(?:[-•*+–]\s+|\d{1,3}\s*[.)]\s*)/
// Order matters: the first separator found in a line wins.
const SEPARATORS = [' | ', '|', '\t', ' = ', ' – ', ' — ', ' - ', ':']
const IPA = /\s*[/[][^/\]]{1,40}[/\]]\s*/g
const WORD_CLASS = /\s*\((n|v|adj|adv|prep|pron|conj|phr|phr\.?\s?v|n\.|v\.|adj\.|adv\.)\)\s*/i

/** "apple /ˈæp.əl/ (n)" → word "apple", wordClass "(n)". */
function splitWordPart(raw: string): { word: string; wordClass: string } {
  let word = raw.replace(IPA, ' ')
  const m = word.match(WORD_CLASS)
  const wordClass = m ? `(${m[1].toLowerCase().replace(/\s+/g, ' ')})` : ''
  if (m) word = word.replace(WORD_CLASS, ' ')
  return { word: word.replace(/\s+/g, ' ').trim(), wordClass }
}

function rowFrom(line: number, cells: string[]): ParsedRow {
  const [rawWord = '', rawMeaning = '', ...rest] = cells.map((c) => c.trim())
  const { word, wordClass } = splitWordPart(rawWord)
  const meaning = [wordClass, rawMeaning].filter(Boolean).join(' ')
  const example = rest.filter(Boolean).join(' ').trim()
  return { line, word, meaning, example, problem: itemProblem({ word, meaning, example }) }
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
}

/** Column indexes if `cells` is a header row, else null. */
function headerColumns(cells: string[]): { word: number; meaning: number; example: number } | null {
  const norm = cells.map(plain)
  const find = (names: string[]) => norm.findIndex((c) => names.includes(c))
  const word = find(HEADERS.word)
  const meaning = find(HEADERS.meaning)
  return word >= 0 && meaning >= 0 ? { word, meaning, example: find(HEADERS.example) } : null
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
      out.push(rowFrom(i + 1, [cells[header.word] ?? '', cells[header.meaning] ?? '', header.example >= 0 ? cells[header.example] ?? '' : '']))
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

/** Items to send: rows without a problem. */
export function itemsToSave(rows: ParsedRow[]) {
  return rows.filter((r) => !r.problem).map(({ word, meaning, example }) => ({ word, meaning, example }))
}
