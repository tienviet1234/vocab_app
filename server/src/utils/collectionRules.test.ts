import { describe, expect, it } from 'vitest'
import { MASCOTS } from './mascots.js'
import {
  MASCOT_SETS, allSetMascots, completedSets, frameProblem, setOfMascot, setProgress, setsCompletedBy, wornFrame,
} from './collectionRules.js'

const all = (id: string) => MASCOT_SETS.find((s) => s.id === id)!.mascots

describe('mascot sets', () => {
  it('every mascot is in exactly one set, and every set member exists', () => {
    const members = MASCOT_SETS.flatMap((s) => s.mascots)
    expect(new Set(members).size).toBe(members.length)
    expect(allSetMascots().length).toBe(members.length)
    expect([...members].sort()).toEqual(MASCOTS.map((m) => m.id).sort())
    expect(new Set(MASCOT_SETS.map((s) => s.id)).size).toBe(MASCOT_SETS.length)
    for (const m of MASCOTS) expect(setOfMascot(m.id)).toBeDefined()
  })
  it('progress counts distinct mascots of each set', () => {
    const p = setProgress(['mam-xanh', 'be-nam', 'mam-xanh', 'meo-muop'])
    expect(p.find((x) => x.id === 'vuon-nho')).toEqual({ id: 'vuon-nho', have: 2, total: 4, complete: false })
    expect(p.find((x) => x.id === 'ban-thu')!.have).toBe(1)
    expect(completedSets(all('vuon-nho'))).toEqual(['vuon-nho'])
  })
  it('the "full set!" moment happens once: on the last missing mascot, not on a duplicate', () => {
    const three = all('vuon-nho').slice(0, 3)
    expect(setsCompletedBy(three, all('vuon-nho')[3])).toEqual(['vuon-nho'])
    expect(setsCompletedBy(all('vuon-nho'), all('vuon-nho')[0])).toEqual([])
    expect(setsCompletedBy(three, 'meo-muop')).toEqual([])
  })
  it('a frame can be worn only once its set is complete; none is always fine', () => {
    expect(frameProblem(null, [])).toBeNull()
    expect(frameProblem('khong-co', all('vuon-nho'))).toMatch(/Không có khung/)
    expect(frameProblem('vuon-nho', all('vuon-nho').slice(1))).toMatch(/gom đủ bộ Khu vườn nhỏ/)
    expect(frameProblem('vuon-nho', all('vuon-nho'))).toBeNull()
    expect(wornFrame('vuon-nho', all('vuon-nho'))).toBe('vuon-nho')
    expect(wornFrame('ban-thu', all('vuon-nho'))).toBeNull()
    expect(wornFrame(undefined, all('vuon-nho'))).toBeNull()
  })
})
