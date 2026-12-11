// Runs scripts/live/smoke.mjs (the owner's check of the REAL app) against this run's
// throw-away stack, so that script is tested before anyone runs it for real.
process.env.LIVE_TEST_LOCAL = '1'
await import('../live/smoke.mjs')
