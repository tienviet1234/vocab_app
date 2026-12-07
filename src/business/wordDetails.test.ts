import { describe, expect, it } from 'vitest'
import { applyLookups, fillableWords, togglePos, wordsMissingDetails, wordsToLookUp, type DetailsEdit } from './wordDetails'
import { markDuplicates, parsePastedText } from './vocabImport'
import type { DictEntry } from '../../server/src/utils/dictionaryRules'

const entries = new Map<string, DictEntry>([
  ['apple', { us: 'ˈæpəl', uk: 'ˈæpəl', pos: ['noun'] }],
  ['run', { us: 'rʌn', uk: 'rʌn', pos: ['verb'] }],
  ['ngọc lan', { us: '', uk: '', pos: [] }],
])

describe('wordsToLookUp', () => {
  it('asks once per word, only for valid rows that miss something', () => {
    const rows = markDuplicates(parsePastedText('apple - táo\nApple - táo 2\nrun /rʌn/ (v) - chạy\nhappy (adj) - vui\n' + 'x'.repeat(120)), [])
    // run has both IPA (given for both accents) and pos → nothing to ask; happy misses IPA
    expect(wordsToLookUp(rows)).toEqual(['apple', 'happy'])
  })
})

describe('applyLookups', () => {
  it('fills what the source left out and marks it as filled by the app', () => {
    const [row] = applyLookups(parsePastedText('apple - táo'), entries)
    expect(row).toMatchObject({ ipaUS: 'ˈæpəl', ipaUK: 'ˈæpəl', pos: ['noun'], autoFilled: { ipaUS: true, ipaUK: true, pos: true } })
  })
  it('keeps what the teacher wrote (not marked as filled)', () => {
    const [row] = applyLookups(parsePastedText('apple /ˈæp.əl/ - táo'), entries)
    expect(row).toMatchObject({ ipaUS: 'ˈæp.əl', ipaUK: 'ˈæp.əl', pos: ['noun'], autoFilled: { ipaUS: false, ipaUK: false, pos: true } })
  })
  it('unknown to the dictionary → empty values (saved as empty, not looked up again)', () => {
    const [row] = applyLookups(parsePastedText('Ngọc Lan - tên'), entries)
    expect(row).toMatchObject({ ipaUS: '', ipaUK: '', pos: [], autoFilled: { ipaUS: false, ipaUK: false, pos: false } })
  })
  it('not looked up yet → unchanged', () => {
    const [row] = applyLookups(parsePastedText('zebra - ngựa vằn'), entries)
    expect(row.ipaUS).toBeUndefined()
    expect(row.autoFilled).toBeUndefined()
  })
  it('a row the teacher edited in the preview keeps the edit', () => {
    const edits = new Map<number, DetailsEdit>([[1, { ipaUS: 'æpl', ipaUK: '', pos: ['noun', 'adjective'] }]])
    const [row] = applyLookups(parsePastedText('apple - táo'), entries, edits)
    expect(row).toMatchObject({ ipaUS: 'æpl', ipaUK: '', pos: ['noun', 'adjective'], autoFilled: {} })
  })
})

describe('togglePos', () => {
  it('adds in click order (first = main), removes when clicked again, at most 4', () => {
    expect(togglePos([], 'verb')).toEqual(['verb'])
    expect(togglePos(['verb'], 'noun')).toEqual(['verb', 'noun'])
    expect(togglePos(['verb', 'noun'], 'verb')).toEqual(['noun'])
    expect(togglePos(['noun', 'verb', 'adjective', 'adverb'], 'pronoun')).toEqual(['noun', 'verb', 'adjective', 'adverb'])
  })
})

describe('fillableWords (count on the "Điền phiên âm" button)', () => {
  const entries = new Map<string, DictEntry>([
    ['tomato', { us: 'təˈmeɪtoʊ', uk: 'təˈmɑːtəʊ', pos: ['noun'] }],
    ['zxqv', { us: '', uk: '', pos: [] }],
    ['vases', { us: 'ˈveɪsəz', uk: '', pos: ['noun'] }],
    ['run', { us: 'rʌn', uk: 'rʌn', pos: ['verb'] }],
  ])
  const w = (word: string, ipaUS = '', ipaUK = '', pos: string[] = []) => ({ word, ipaUS, ipaUK, pos })

  it('counts a word with an empty field the dictionary knows', () => {
    expect(fillableWords([w('tomato')], entries).map((x) => x.word)).toEqual(['tomato'])
    expect(fillableWords([w('Tomato ', 'x', 'y')], entries)).toHaveLength(1) // pos still fillable; key ignores case/space
  })
  it('does NOT count a word whose only gaps the dictionary cannot fill', () => {
    expect(fillableWords([w('zxqv', 'ˈzɪk.svi', '', ['noun'])], entries)).toEqual([]) // unknown word, teacher filled US
    expect(fillableWords([w('vases', 'ˈveɪsəz', '', ['noun'])], entries)).toEqual([]) // no UK form in the dictionary
  })
  it('never counts a filled word (a teacher value is never replaced)', () => {
    expect(fillableWords([w('run', 'rʌn', 'rʌn', ['verb', 'noun'])], entries)).toEqual([])
  })
  it('a word not looked up yet is not counted', () => {
    expect(fillableWords([w('banana')], entries)).toEqual([])
  })
  it('wordsMissingDetails = any of the 3 fields empty', () => {
    expect(wordsMissingDetails([w('a', 'x', 'y', ['noun']), w('b', 'x', '', ['noun']), w('c', 'x', 'y')]).map((x) => x.word)).toEqual(['b', 'c'])
  })
})
