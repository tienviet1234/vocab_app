import { describe, it, expect } from 'vitest'
import {
  REFRESH_GRACE_MS, refreshTokenUsable,
  JOIN_CODE_ALPHABET, generateJoinCode, isJoinCodeShape, loginAttemptKey, loginLookup, normalizeJoinCode,
  normalizeUsername, passwordProblem, usernameProblem,
} from './accountRules.js'

describe('loginAttemptKey', () => {
  it('counts the same account together however it is typed', () => {
    expect(loginAttemptKey(' BaoAnh ')).toBe(loginAttemptKey('baoanh'))
    expect(loginAttemptKey('Co.Lan@Gmail.com')).toBe(loginAttemptKey(' co.lan@gmail.com'))
  })
  it('keeps different accounts apart, and email apart from username', () => {
    expect(loginAttemptKey('baoanh')).not.toBe(loginAttemptKey('baoanh2'))
    expect(loginAttemptKey('lan@a.vn')).not.toBe(loginAttemptKey('lan'))
  })
  it('missing or non-text identifiers share one bucket, never throw', () => {
    for (const bad of [undefined, null, 42, {}, '', '   ']) expect(loginAttemptKey(bad)).toBe('login:invalid')
  })
})

describe('join codes', () => {
  it('never contains look-alike characters', () => {
    for (const ch of '01IOL') expect(JOIN_CODE_ALPHABET).not.toContain(ch)
  })
  it('generates 6 chars from the alphabet', () => {
    let i = 0
    const code = generateJoinCode((n) => (i++ * 7) % n)
    expect(code).toHaveLength(6)
    expect(isJoinCodeShape(code)).toBe(true)
  })
  it('normalizes what children type', () => {
    expect(normalizeJoinCode(' abc-23x ')).toBe('ABC23X')
    expect(normalizeJoinCode('ab c2 3x')).toBe('ABC23X')
  })
  it('rejects wrong shapes', () => {
    expect(isJoinCodeShape('ABC23')).toBe(false)
    expect(isJoinCodeShape('ABC230')).toBe(false) // 0 is not in the alphabet
  })
})

describe('usernames', () => {
  it('lowercases and trims', () => expect(normalizeUsername('  Bao.Anh ')).toBe('bao.anh'))
  it('accepts simple names, rejects accents/spaces', () => {
    expect(usernameProblem('bao.anh2016')).toBeNull()
    expect(usernameProblem('ba')).toMatch(/ít nhất 3/)
    expect(usernameProblem('bảo anh')).toMatch(/không dấu/)
    expect(usernameProblem('.bao')).toMatch(/không dấu/)
  })
})

describe('passwords', () => {
  it('students need 6, teachers 8', () => {
    expect(passwordProblem('123456', 'student')).toBeNull()
    expect(passwordProblem('12345', 'student')).toMatch(/6/)
    expect(passwordProblem('1234567', 'teacher')).toMatch(/8/)
  })
})

describe('loginLookup', () => {
  it('email for teachers, username for students', () => {
    expect(loginLookup(' Co.Lan@Gmail.com ')).toEqual({ email: 'co.lan@gmail.com' })
    expect(loginLookup('Bao.Anh')).toEqual({ username: 'bao.anh' })
  })
})

describe('refresh token grace (a lost reply must not sign the child out)', () => {
  const now = Date.UTC(2026, 11, 11, 8)
  const later = new Date(now + 3600_000)
  it('unused: usable; rotated: usable until graceUntil; revoked without grace (sign-out, reset): not; expired: never', () => {
    expect(refreshTokenUsable({ expiresAt: later }, now)).toBe(true)
    expect(refreshTokenUsable({ expiresAt: later, revokedAt: new Date(now - 1000), graceUntil: new Date(now + REFRESH_GRACE_MS - 1000) }, now)).toBe(true)
    expect(refreshTokenUsable({ expiresAt: later, revokedAt: new Date(now - REFRESH_GRACE_MS - 1), graceUntil: new Date(now - 1) }, now)).toBe(false)
    expect(refreshTokenUsable({ expiresAt: later, revokedAt: new Date(now - 1000) }, now)).toBe(false)
    expect(refreshTokenUsable({ expiresAt: new Date(now - 1) }, now)).toBe(false)
    expect(refreshTokenUsable({ expiresAt: new Date(now), revokedAt: new Date(now - 10), graceUntil: later }, now)).toBe(false)
  })
})
