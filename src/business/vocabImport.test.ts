import { describe, expect, it } from 'vitest'
import { itemsToSave, markDuplicates, parsePastedText, parseTableRows } from './vocabImport'
import { planVocabInsert } from '../../server/src/utils/vocabRules'

const words = (rows: { word: string; meaning: string; example: string }[]) => rows.map((r) => [r.word, r.meaning, r.example])

describe('parsePastedText', () => {
  it('reads the common separators teachers type', () => {
    const rows = parsePastedText([
      'apple - quả táo',
      'banana: quả chuối',
      'cherry = quả anh đào',
      'grape | quả nho | I like grapes.',
      'ice cream – kem',
    ].join('\n'))
    expect(words(rows)).toEqual([
      ['apple', 'quả táo', ''],
      ['banana', 'quả chuối', ''],
      ['cherry', 'quả anh đào', ''],
      ['grape', 'quả nho', 'I like grapes.'],
      ['ice cream', 'kem', ''],
    ])
  })

  it('keeps hyphenated words whole (only " - " with spaces separates)', () => {
    expect(words(parsePastedText('T-shirt - áo phông'))).toEqual([['T-shirt', 'áo phông', '']])
    expect(words(parsePastedText('well-known'))).toEqual([['well-known', '', '']])
  })

  it('drops numbering and bullets, IPA; keeps the word class in the meaning', () => {
    const rows = parsePastedText('1. apple /ˈæp.əl/ (n): quả táo\n2) run (v) - chạy\n• happy (adj) : vui')
    expect(words(rows)).toEqual([
      ['apple', '(n) quả táo', ''],
      ['run', '(v) chạy', ''],
      ['happy', '(adj) vui', ''],
    ])
  })

  it('a word alone on a line is fine (meaning can be added later)', () => {
    expect(words(parsePastedText('elephant\n\n  tiger  '))).toEqual([['elephant', '', ''], ['tiger', '', '']])
  })

  it('tab-separated paste (from Excel/Sheets) is read as a table, header skipped', () => {
    const rows = parsePastedText('STT\tTừ vựng\tNghĩa\tVí dụ\n1\tdog\tcon chó\tI have a dog.\n2\tcat\tcon mèo\t')
    expect(words(rows)).toEqual([['dog', 'con chó', 'I have a dog.'], ['cat', 'con mèo', '']])
    expect(rows.map((r) => r.line)).toEqual([2, 3])
  })

  it('line numbers point at the source line (blank lines counted)', () => {
    expect(parsePastedText('a1 - x\n\nb2 - y').map((r) => r.line)).toEqual([1, 3])
  })
})

describe('parseTableRows (Excel file)', () => {
  it('maps columns by header in any order', () => {
    const rows = parseTableRows([
      ['', '', ''],
      ['Meaning', 'Example', 'Word'],
      ['quả táo', 'An apple a day.', 'apple'],
    ])
    expect(words(rows)).toEqual([['apple', 'quả táo', 'An apple a day.']])
  })
  it('no header: takes filled cells in order, drops the STT number', () => {
    const rows = parseTableRows([[1, 'dog', 'con chó'], [2, 'cat', 'con mèo', 'Cats sleep.'], ['', '', '']])
    expect(words(rows)).toEqual([['dog', 'con chó', ''], ['cat', 'con mèo', 'Cats sleep.']])
  })
  it('numbers as words are kept when they are the only cell', () => {
    expect(words(parseTableRows([['100']]))).toEqual([['100', '', '']])
  })
})

describe('markDuplicates / itemsToSave', () => {
  it('flags words already in the list and repeats in the paste', () => {
    const rows = markDuplicates(parsePastedText('Apple - táo\nbanana - chuối\nBANANA - chuối 2\n' + 'x'.repeat(120)), ['apple'])
    expect(rows.map((r) => r.problem)).toEqual([
      'Đã có trong danh sách ngày này.',
      null,
      'Trùng với dòng 2.',
      'Từ dài quá 100 ký tự.',
    ])
    expect(itemsToSave(rows)).toEqual([{ word: 'banana', meaning: 'chuối', example: '' }])
  })

  it('preview agrees with what the server will insert', () => {
    const pasted = 'apple - táo\nApple  - táo 2\ncat\n' + 'y'.repeat(101) + '\ndog - chó'
    const existing = ['Dog']
    const preview = itemsToSave(markDuplicates(parsePastedText(pasted), existing)).map((i) => i.word)
    const server = planVocabInsert(existing, parsePastedText(pasted)).toInsert.map((i) => i.word)
    expect(preview).toEqual(server)
  })
})
