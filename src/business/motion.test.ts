import { describe, expect, it } from 'vitest'
import { CLOCK_HURRY_MS, clockPlay, goalJustReached, iconPlayFor, resultCelebration } from './motion'
import { isHurry } from './testView'

describe('motion rules', () => {
  it('test clock: still with time to spare, shakes only in the last minute, still once time is up', () => {
    expect(clockPlay(10 * 60_000)).toBe('still')
    expect(clockPlay(60_001)).toBe('still')
    expect(clockPlay(60_000)).toBe('loop')
    expect(clockPlay(1)).toBe('loop')
    expect(clockPlay(0)).toBe('still')
    expect(clockPlay(-5000)).toBe('still')
  })

  it('the clock starts shaking exactly when the bar turns red', () => {
    for (const ms of [CLOCK_HURRY_MS + 1, CLOCK_HURRY_MS, 30_000, 1]) expect(clockPlay(ms) === 'loop').toBe(isHurry(ms))
  })

  it('only the main action loops', () => {
    expect(iconPlayFor(true)).toBe('loop')
    expect(iconPlayFor(false)).toBe('once')
  })

  it('result: trophy + confetti from 8/10, a star otherwise (no score yet = no confetti)', () => {
    expect(resultCelebration(8)).toEqual({ icon: 'trophy', confetti: true })
    expect(resultCelebration(10)).toEqual({ icon: 'trophy', confetti: true })
    expect(resultCelebration(7.5)).toEqual({ icon: 'star', confetti: false })
    expect(resultCelebration(null)).toEqual({ icon: 'star', confetti: false })
  })

  it('goal confetti only at the crossing, not when a page opens already reached', () => {
    expect(goalJustReached(null, 30, 20)).toBe(false)
    expect(goalJustReached(25, 30, 20)).toBe(false)
    expect(goalJustReached(15, 20, 20)).toBe(true)
    expect(goalJustReached(15, 18, 20)).toBe(false)
  })
})
