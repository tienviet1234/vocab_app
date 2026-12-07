import { describe, expect, it } from 'vitest'
import { answerSort, currentSortStep, isSortFinished, nextSort, sortProgress, sortSummary, startSort, type SortItem } from './posSortSession'
import type { PosCode } from '../../server/src/utils/dictionaryRules'

const NVA: PosCode[] = ['noun', 'verb', 'adjective']
const item = (id: string, word: string, pos: PosCode[]): SortItem => ({ id, word, pos, date: '2026-12-07', meaning: '', ipaUS: '', ipaUK: '' })
const cat = item('1', 'cat', ['noun'])
const run = item('2', 'run', ['verb'])
const water = item('3', 'water', ['noun', 'verb'])

/** Answer the current word and press "Tiếp". */
const step = (s: ReturnType<typeof startSort>, chosen: PosCode) => {
  const r = answerSort(s, chosen, NVA)
  return { ...r, state: nextSort(r.state) }
}

describe('a sorting round', () => {
  it('grades with the server rule; a two-part-of-speech word is right in either box', () => {
    let s = startSort([cat, water])
    const a = answerSort(s, 'noun', NVA)
    expect(a.state.last).toEqual({ chosen: 'noun', correct: true, expected: ['noun'] })
    expect(a.send).toBe(true)
    s = nextSort(a.state)
    expect(answerSort(s, 'verb', NVA).state.last?.correct).toBe(true)
  })
  it('a wrong word comes back ONCE at the end; the retry is not sent to the server', () => {
    let s = startSort([run, cat])
    let r = step(s, 'noun') // run wrong
    expect(r.send).toBe(true)
    s = step(r.state, 'noun').state // cat right
    expect(currentSortStep(s)).toEqual({ item: run, retry: true })
    r = step(s, 'adjective') // wrong again on the retry: not sent, not re-queued
    expect(r.send).toBe(false)
    expect(isSortFinished(r.state)).toBe(true)
    expect(r.state.steps).toHaveLength(3)
  })
  it('summary counts first tries only and lists what was picked', () => {
    let s = startSort([run, cat, water])
    s = step(s, 'noun').state // run ✗
    s = step(s, 'noun').state // cat ✓
    s = step(s, 'adjective').state // water ✗
    s = step(s, 'verb').state // run retry ✓
    s = step(s, 'noun').state // water retry ✓
    expect(isSortFinished(s)).toBe(true)
    expect(sortSummary(s)).toEqual({
      total: 3, rightFirstTime: 1,
      mistakes: [{ item: run, chosen: 'noun', expected: ['verb'] }, { item: water, chosen: 'adjective', expected: ['noun', 'verb'] }],
    })
  })
  it('boxes fill only with correctly placed words', () => {
    let s = startSort([cat, run])
    s = step(s, 'noun').state
    s = step(s, 'noun').state // run wrongly into noun: not placed
    expect(s.placed).toEqual({ noun: 1 })
  })
  it('a second tap during the feedback is ignored (no double answer)', () => {
    const first = answerSort(startSort([cat]), 'verb', NVA)
    const again = answerSort(first.state, 'noun', NVA)
    expect(again.send).toBe(false)
    expect(again.state).toBe(first.state)
  })
  it('progress and the empty round', () => {
    expect(sortProgress(startSort([]))).toBe(1)
    expect(isSortFinished(startSort([]))).toBe(true)
    const s = step(startSort([cat, run]), 'noun').state
    expect(sortProgress(s)).toBe(0.5)
  })
})
