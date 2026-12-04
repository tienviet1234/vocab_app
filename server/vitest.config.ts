import { defineConfig } from 'vitest/config'

// Integration tests run a real (in-memory) MongoDB. On a busy 8 GB dev machine the
// default 5 s per test was too tight: a slow but correct test failed the pre-push
// gate (03/12). Assertions are unchanged — only the waiting time.
// 04/12: with ~750 MB free RAM, 8 test files each starting their own mongod at once
// all hit MongoMemoryServer's 10 s start limit. At most 3 files at a time.
export default defineConfig({
  test: { testTimeout: 20_000, hookTimeout: 120_000, maxWorkers: 3 },
})
