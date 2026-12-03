import { defineConfig } from 'vitest/config'

// Integration tests run a real (in-memory) MongoDB. On a busy 8 GB dev machine the
// default 5 s per test was too tight: a slow but correct test failed the pre-push
// gate (03/12). Assertions are unchanged — only the waiting time.
export default defineConfig({
  test: { testTimeout: 20_000, hookTimeout: 120_000 },
})
