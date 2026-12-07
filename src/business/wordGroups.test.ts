import { describe, expect, it } from 'vitest'
import { pickerDays, searchKey, toggleDay, type PickerWord } from './wordGroups'

const w = (id: string, date: string, word: string, meaning: string, pos: PickerWord['pos'] = ['noun']): PickerWord => ({ id, date, word, meaning, pos })
const words = [
  w('1', '2026-12-01', 'apple', 'quả táo'),
  w('2', '2026-12-07', 'run', 'chạy', ['verb']),
  w('3', '2026-12-07', 'Dragon fruit', 'quả thanh long'),
  w('4', '2026-12-05', 'happy', 'vui vẻ', ['adjective']),
  w('5', '2026-12-05', 'đi', 'go', ['verb']),
]

describe('searchKey', () => {
  it('ignores case, accents (đ too) and extra spaces', () => {
    expect(searchKey('  Quả   TÁO ')).toBe('qua tao')
    expect(searchKey('Đi học')).toBe('di hoc')
    expect(searchKey('quả táo'.normalize('NFD'))).toBe('qua tao')
  })
})

describe('pickerDays', () => {
  it('newest day first, words already in the group left out', () => {
    expect(pickerDays(words, new Set(['3']), '', '')).toEqual([
      { date: '2026-12-07', words: [words[1]] },
      { date: '2026-12-05', words: [words[3], words[4]] },
      { date: '2026-12-01', words: [words[0]] },
    ])
  })
  it('search in the word or the meaning, typed without accents', () => {
    expect(pickerDays(words, new Set(), 'qua', '').flatMap((d) => d.words.map((x) => x.id))).toEqual(['3', '1'])
    expect(pickerDays(words, new Set(), 'FRUIT', '').flatMap((d) => d.words.map((x) => x.id))).toEqual(['3'])
    expect(pickerDays(words, new Set(), 'di', '').flatMap((d) => d.words.map((x) => x.id))).toEqual(['5'])
  })
  it('only one part of speech', () => {
    expect(pickerDays(words, new Set(), '', 'verb').flatMap((d) => d.words.map((x) => x.id))).toEqual(['2', '5'])
  })
  it('nothing matches → no days', () => {
    expect(pickerDays(words, new Set(), 'zzz', '')).toEqual([])
  })
})

describe('toggleDay', () => {
  it('ticks the whole day, or unticks it when all are ticked; other ticks kept', () => {
    const a = toggleDay(new Set(['x', '4']), ['4', '5'])
    expect([...a].sort()).toEqual(['4', '5', 'x'])
    expect([...toggleDay(a, ['4', '5'])]).toEqual(['x'])
    expect([...toggleDay(new Set(), [])]).toEqual([])
  })
})
