import { describe, expect, it } from 'vitest'
import { bubbleOffset, bubbleRoom, bubbleTurn, hash01, laneBottoms, laneScale, sproutIndex, tagShare, tagWidth, wanderShare, yardColumns, yardGeometry, yardLanes, yardLayout } from './yard'

const ids = (n: number) => Array.from({ length: n }, (_, i) => `6b20a1${String(i).padStart(18, '0')}`)

describe('yardLayout', () => {
  it('same ids → same spots (no jumping between refreshes)', () => {
    expect(yardLayout(ids(12), 4)).toEqual(yardLayout(ids(12), 4))
    expect(hash01('abc')).toBe(hash01('abc'))
  })
  it('rows stay even, back rows a little smaller', () => {
    const spots = yardLayout(ids(10), 4)
    expect(yardLanes(10, 4)).toBe(3)
    const perLane = [0, 1, 2].map((l) => spots.filter((s) => s.lane === l).length)
    expect(Math.max(...perLane) - Math.min(...perLane)).toBeLessThanOrEqual(1)
    expect(spots.find((s) => s.lane === 0)!.scale).toBeLessThan(spots.find((s) => s.lane === 2)!.scale)
    expect(laneScale(0, 1)).toBe(1)
  })
  it('two name tags of a row never touch and none leaves the yard, whatever the class size and screen', () => {
    for (const width of [358, 700, 1200, 1920]) {
      for (const n of [1, 2, 3, 7, 18, 40, 80]) {
        const g = yardGeometry(width, n, tagWidth('Thanh Trúc (em)', 13), 100)
        const { tag, cols, edge } = g
        expect(tag).toBeLessThanOrEqual(g.slot * tagShare(g.slot) + 0.001)
        // Everyone still walks a little.
        if (n > 1) expect(g.ampShare * g.slot).toBeGreaterThanOrEqual(5)
        const spots = yardLayout(ids(n), cols, edge, g.ampShare)
        const half = tag / 2 / width
        for (const s of spots) {
          expect(s.x - s.amp - half).toBeGreaterThanOrEqual(-0.001)
          expect(s.x + s.amp + half).toBeLessThanOrEqual(1.001)
        }
        const rows = new Map<number, typeof spots>()
        for (const s of spots) rows.set(s.lane, [...(rows.get(s.lane) ?? []), s])
        for (const row of rows.values()) {
          const sorted = [...row].sort((a, b) => a.x - b.x)
          // Neighbours walking towards each other at the same time still keep a gap.
          for (let i = 1; i < sorted.length; i++) expect((sorted[i].x - sorted[i].amp) - (sorted[i - 1].x + sorted[i - 1].amp)).toBeGreaterThan(tag / width)
        }
      }
    }
  })
  it('a row is tall enough that the row in front never covers a name', () => {
    const rowH = (scale: number) => Math.round(80 * scale) + 24
    const bottoms = laneBottoms(5, rowH, 12)
    expect(bottoms[4]).toBe(12)
    for (let l = 0; l < 4; l++) expect(bottoms[l] - bottoms[l + 1]).toBeGreaterThanOrEqual(rowH(laneScale(l + 1, 5)))
  })
  it('everyone starts at a different point of their walk; children without a mascot get different colours', () => {
    const spots = yardLayout(ids(20), 5)
    expect(new Set(spots.map((s) => s.delay.toFixed(3))).size).toBeGreaterThan(15)
    for (const s of spots) { expect(s.dur).toBeGreaterThanOrEqual(7); expect(s.dur).toBeLessThanOrEqual(12) }
    const colours = new Set(ids(20).map((id) => sproutIndex(id, 6)))
    expect(colours.size).toBeGreaterThanOrEqual(4)
    for (const c of colours) expect(c).toBeLessThan(6)
  })
  it('a narrow phone slot: a long name wraps, the child still takes a few steps', () => {
    expect(wanderShare(80, 90) * 80).toBeGreaterThanOrEqual(5)
    expect(wanderShare(0, 90)).toBe(0)
    expect(wanderShare(200, 80)).toBeGreaterThan(0.1)
  })
})

describe('yardColumns', () => {
  it('as many as fit, at least 2, never more than the class', () => {
    expect(yardColumns(358, 30, 108)).toBe(3)
    expect(yardColumns(200, 30, 108)).toBe(2)
    expect(yardColumns(1600, 5, 150)).toBe(5)
    expect(yardColumns(1600, 0, 150)).toBe(1)
  })
})

describe('bubbleTurn', () => {
  const kids = [
    { id: 'a', bubbles: ['A1', 'A2'] },
    { id: 'b', bubbles: [] },
    { id: 'c', bubbles: ['C1'] },
    { id: 'd', bubbles: ['D1'] },
    { id: 'e', bubbles: ['E1', 'E2', 'E3'] },
  ]
  it('never more than the room; a child without news never gets one', () => {
    for (let t = 0; t < 20; t++) {
      const on = bubbleTurn(kids, t, 2)
      expect(on.size).toBe(2)
      expect(on.has('b')).toBe(false)
    }
  })
  it('everyone with news gets a turn soon, and their bubbles take turns', () => {
    const seen = new Set<string>()
    for (let t = 0; t < 4; t++) for (const [, text] of bubbleTurn(kids, t, 2)) seen.add(text)
    expect([...seen].some((s) => s.startsWith('A'))).toBe(true)
    expect(seen.has('C1') && seen.has('D1')).toBe(true)
    expect([...seen].filter((s) => s.startsWith('E')).length).toBeGreaterThanOrEqual(1)
    const all = new Set<string>()
    for (let t = 0; t < 30; t++) for (const [, text] of bubbleTurn(kids, t, 2)) all.add(text)
    expect(all).toEqual(new Set(['A1', 'A2', 'C1', 'D1', 'E1', 'E2', 'E3']))
  })
  it('room for all → all on; the viewer is always on', () => {
    expect([...bubbleTurn(kids, 0, 10).keys()].sort()).toEqual(['a', 'c', 'd', 'e'])
    for (let t = 0; t < 10; t++) {
      const on = bubbleTurn(kids, t, 2, 'e')
      expect(on.get('e')).toBe(['E1', 'E2', 'E3'][t % 3])
      expect(on.size).toBe(2)
    }
    expect(bubbleTurn(kids, 0, 2, 'b').has('b')).toBe(false)
  })
  it('room by screen', () => {
    expect(bubbleRoom(390, false)).toBe(3)
    expect(bubbleRoom(1920, true)).toBe(6)
  })
})

describe('bubbleOffset', () => {
  it('centres the bubble over the head when there is room', () => {
    expect(bubbleOffset(180, 10, 120, 360).left).toBe(-60)
  })
  it('keeps the bubble inside the yard all along the walk, near either edge', () => {
    for (const center of [30, 60, 300, 330]) {
      const amp = 12, w = 200, yard = 360
      const { left } = bubbleOffset(center, amp, w, yard)
      for (const shift of [-amp, 0, amp]) {
        const l = center + shift + left
        expect(l).toBeGreaterThanOrEqual(6)
        expect(l + w).toBeLessThanOrEqual(yard - 6)
      }
    }
  })
  it('points the tail at the head, never off the bubble', () => {
    const near = bubbleOffset(40, 10, 200, 360)
    expect(40 + near.left + near.tail + 7).toBeCloseTo(40, -1)
    const far = bubbleOffset(5, 0, 200, 360)
    expect(far.tail).toBeGreaterThanOrEqual(8)
    expect(far.tail).toBeLessThanOrEqual(178)
  })
})
