/**
 * The app's motion rules (design direction A, 14/12) as plain functions, so screens cannot drift:
 *  1. Only the main call-to-action keeps moving; other icons play once when they appear
 *     (tap replays them), then stay still.
 *  2. During a test only the clock moves, and only in the last minute.
 *  3. Celebrations (test result, daily goal reached) burst once (~1 s), never loop.
 *  4. prefers-reduced-motion → everything still (CSS); the TV board shows no animated icons.
 */
export type IconPlay = 'loop' | 'once' | 'still'

/** The last-minute window in which the test clock shakes (same as the red "hurry" bar). */
export const CLOCK_HURRY_MS = 60_000

/** Rule 2: the test clock is still until the last minute, then shakes until time is up. */
export function clockPlay(msLeft: number): IconPlay {
  return msLeft > 0 && msLeft <= CLOCK_HURRY_MS ? 'loop' : 'still'
}

/** Rule 1: the one call-to-action of a screen moves on a loop; every other icon plays once. */
export const iconPlayFor = (isMainAction: boolean): IconPlay => (isMainAction ? 'loop' : 'once')

/** Rule 3: a score worth a trophy (8/10 and up) gets the trophy + confetti; others a star, no confetti. */
export function resultCelebration(score: number | null | undefined): { icon: 'trophy' | 'star'; confetti: boolean } {
  return (score ?? 0) >= 8 ? { icon: 'trophy', confetti: true } : { icon: 'star', confetti: false }
}

/**
 * Rule 3 for the daily goal: confetti only at the moment it is reached in this sitting
 * (was below the goal, now at or above it) — not every time a page that shows it opens.
 */
export const goalJustReached = (before: number | null, now: number, goal: number): boolean =>
  before !== null && before < goal && now >= goal
