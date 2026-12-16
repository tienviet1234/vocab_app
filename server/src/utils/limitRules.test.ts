import { describe, expect, it } from 'vitest'
import { AUTH_RATE_LIMIT, authRateLimit } from './limitRules.js'

describe('authRateLimit', () => {
  it('the real app always keeps 300', () => {
    expect(authRateLimit(undefined, true)).toBe(AUTH_RATE_LIMIT)
    expect(authRateLimit('100000', true)).toBe(300)
  })
  it('a test server may raise it, never lower it or take nonsense', () => {
    expect(authRateLimit('5000', false)).toBe(5000)
    expect(authRateLimit(undefined, false)).toBe(300)
    expect(authRateLimit('10', false)).toBe(300)
    expect(authRateLimit('abc', false)).toBe(300)
    expect(authRateLimit('1e9', false)).toBe(1_000_000_000)
    expect(authRateLimit('2.5', false)).toBe(300)
  })
})
