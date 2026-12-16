/**
 * "Sân lớp" layout + bubble turns — pure, tested (yard.test.ts). The yard is drawn in rows
 * ("lanes") from the back (a bit smaller) to the front. Every child has a slot in a lane and
 * wanders inside it only, never far enough for two name tags to touch, however many there
 * are; a row is tall enough that the row in front never covers a name.
 */

export interface YardSpot {
  id: string
  /** 0 = back row. */
  lane: number
  /** Centre across the yard, 0..1. */
  x: number
  /** Size against the front row (1). */
  scale: number
  /** How far the child wanders each way, as a share of the yard width. */
  amp: number
  /** Seconds for one walk across the slot, and a start offset so no two move together. */
  dur: number
  delay: number
}

/** 0..1 from a string, the same every time (spots stay put between refreshes). */
export function hash01(s: string, salt = 0): number {
  let h = 2166136261 ^ salt
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) }
  return ((h >>> 0) % 10_000) / 10_000
}

/** Rough width of a name tag in px (bold Nunito ≈ 0.6 em a letter, plus padding and border). */
export const tagWidth = (name: string, font: number) => Math.ceil(name.length * font * 0.6 + 20)

/** Children per row: as many slots of `minSlot` px as fit, at least 2, never more than the class. */
export function yardColumns(width: number, count: number, minSlot: number): number {
  if (count <= 0) return 1
  return Math.max(1, Math.min(count, Math.max(2, Math.floor(width / minSlot))))
}

/**
 * A name tag is never wider than this share of its slot (a longer name wraps onto 2 lines):
 * what is left after the jitter once every child keeps ~6 px of wandering each way.
 */
export const tagShare = (slotPx: number) => 1 - 2 * JITTER - 0.02 - 2 * Math.min(0.08, Math.max(0.03, 6 / Math.max(1, slotPx)))

export const yardLanes = (count: number, cols: number) => Math.max(1, Math.ceil(count / Math.max(1, cols)))
/** Back rows a little smaller (depth), the front row full size. */
export const laneScale = (lane: number, lanes: number) => (lanes === 1 ? 1 : 0.78 + 0.22 * (lane / (lanes - 1)))

/** How far each child sits off the middle of their slot (share of the slot, each way). */
export const JITTER = 0.1

/**
 * Wandering that never lets two name tags of a row touch: neighbours are at least
 * (1 − 2·JITTER) slots apart, so each may walk half of what is left after a tag.
 */
export function wanderShare(slotPx: number, tagPx: number): number {
  if (slotPx <= 0) return 0
  tagPx = Math.min(tagPx, slotPx * tagShare(slotPx))
  return Math.max(0, Math.min(0.2, (1 - 2 * JITTER - tagPx / slotPx) / 2 - 0.01))
}

/**
 * The yard's geometry for `count` children on `width` px, the widest name tag being `tagPx`
 * wide unwrapped: columns, the tag width (capped to its slot — a longer name wraps), the edge
 * kept free on each side (half a tag) and how far children may wander. One place for the
 * screen and the tests.
 */
export function yardGeometry(width: number, count: number, tagPx: number, minSlot: number) {
  const cols = yardColumns(width * 0.9, count, minSlot)
  const lanes = yardLanes(count, cols)
  const perRow = Math.ceil(Math.max(1, count) / lanes)
  const roughSlot = (width * 0.88) / perRow
  let tag = Math.min(tagPx, roughSlot * tagShare(roughSlot))
  const edge = Math.min(0.3, (tag / 2 + 4) / Math.max(1, width))
  const slot = (width * (1 - 2 * edge)) / perRow
  tag = Math.min(tag, slot * tagShare(slot))
  return { cols, lanes, perRow, tag, edge, slot, ampShare: wanderShare(slot, tag) }
}

/**
 * `edge` = share of the width kept free on each side (half the widest name tag), `ampShare`
 * = wandering as a share of a slot (wanderShare).
 */
export function yardLayout(ids: readonly string[], cols: number, edge = 0.06, ampShare = 0.15): YardSpot[] {
  const lanes = yardLanes(ids.length, cols)
  // Children take turns across lanes (0, 1, 2, 0, 1, 2…) so rows stay even.
  const perLane = Array.from({ length: lanes }, (_, l) => Math.ceil((ids.length - l) / lanes))
  return ids.map((id, i) => {
    const lane = i % lanes
    const pos = Math.floor(i / lanes)
    const count = perLane[lane]
    const slot = (1 - 2 * edge) / count
    const x = edge + slot * (pos + 0.5 + (hash01(id, 1) - 0.5) * 2 * JITTER)
    const dur = 7 + hash01(id, 2) * 5
    return { id, lane, x, scale: laneScale(lane, lanes), amp: slot * ampShare, dur, delay: -hash01(id, 3) * dur }
  })
}

/**
 * Height of each row's feet above the bottom of the grass (px), front row lowest. A row is
 * as tall as its child + name tag (`rowH(scale)`), so the row in front never covers a tag.
 */
export function laneBottoms(lanes: number, rowH: (scale: number) => number, pad: number): number[] {
  const out: number[] = Array.from({ length: lanes }, () => 0)
  let y = pad
  for (let l = lanes - 1; l >= 0; l--) { out[l] = y; y += rowH(laneScale(l, lanes)) }
  return out
}

/** Index into the sprout colours for a child without a mascot yet: each child their own colour. */
export const sproutIndex = (id: string, count: number) => Math.floor(hash01(id, 4) * count) % Math.max(1, count)

/**
 * Whose bubble is on screen at turn `tick` (a new turn every few seconds): at most
 * `maxVisible` at once, everyone with good news gets a turn in order, each child's bubbles
 * take turns too. `pinned` (the student looking at it) is always on.
 */
export function bubbleTurn(kids: readonly { id: string; bubbles: readonly string[] }[], tick: number, maxVisible: number, pinned: string | null = null): Map<string, string> {
  const out = new Map<string, string>()
  const withNews = kids.filter((k) => k.bubbles.length > 0)
  const mine = pinned ? withNews.find((k) => k.id === pinned) : undefined
  if (mine) out.set(mine.id, mine.bubbles[tick % mine.bubbles.length])
  const others = withNews.filter((k) => k !== mine)
  const room = Math.max(0, maxVisible - out.size)
  if (!others.length || !room) return out
  if (others.length <= room) {
    for (const k of others) out.set(k.id, k.bubbles[tick % k.bubbles.length])
    return out
  }
  const start = (tick * room) % others.length
  const round = Math.floor((tick * room) / others.length)
  for (let j = 0; j < room; j++) {
    const k = others[(start + j) % others.length]
    out.set(k.id, k.bubbles[round % k.bubbles.length])
  }
  return out
}

/** Bubbles on screen at once: a few on a phone, more on a big screen. */
export const bubbleRoom = (width: number, tv: boolean) => (tv ? Math.max(4, Math.floor(width / 320)) : width < 640 ? 3 : 5)

/**
 * Where a bubble `bubbleW` wide sits, as an offset of its left edge from its child's centre
 * (`center`, px from the yard's left). The child walks ±`amp` px, so the bubble stays inside
 * the yard (`yardW`, keeping `margin`) all along the walk; centred over the head when it can be.
 * `tail` is where its little point sits, from the bubble's left edge, aimed at the head.
 */
export function bubbleOffset(center: number, amp: number, bubbleW: number, yardW: number, margin = 6): { left: number; tail: number } {
  const lo = margin + amp - center
  const hi = yardW - margin - amp - center - bubbleW
  const left = lo > hi ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, -bubbleW / 2))
  const tail = Math.min(bubbleW - 22, Math.max(8, -left - 7))
  return { left: Math.round(left), tail: Math.round(tail) }
}
