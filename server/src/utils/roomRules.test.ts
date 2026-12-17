import { describe, expect, it } from 'vitest'
import {
  OFFLINE_AFTER_MS, ROOM_CODE_MS, STUCK_AFTER_MS, acceptedSteps, cleanRoomCode, codeFromDigest, codeFromHash, isRoomCode, liveState, roomCodeMsLeft,
  roomCodeText, roomStartProblem, roomState, roomStep, roomUrl, type LiveInput,
} from './roomRules.js'

describe('the code on the board', () => {
  it('typed with a space or a dash is the same code; anything else is refused', () => {
    expect(cleanRoomCode(' 482 913 ')).toBe('482913')
    expect(cleanRoomCode('482-913')).toBe('482913')
    for (const bad of ['48291', '4829134', 'abcdef', '', '48 29 1x']) expect(cleanRoomCode(bad)).toBeNull()
    expect(isRoomCode(482913)).toBe(false)
    expect(roomCodeText('482913')).toBe('482 913')
  })
  it('always 6 digits, zeros in front kept', () => {
    expect(codeFromDigest('000000000007ffff')).toBe('000007')
    expect(codeFromDigest('ffffffffffff0000')).toMatch(/^\d{6}$/)
  })
  it('the QR address carries it after # and gives it back', () => {
    const u = roomUrl('https://so-tu.vn/', '000123')
    expect(u).toBe('https://so-tu.vn/thi#000123')
    expect(codeFromHash(new URL(u).hash)).toBe('000123')
    expect(codeFromHash('#abc')).toBeNull()
  })
  it('changes every 30 s; the one before still works, the one before that does not', () => {
    const t = 1_000 * ROOM_CODE_MS + 12_000
    expect(roomCodeMsLeft(t)).toBe(18_000)
    expect(roomStep(t + 18_000)).toBe(roomStep(t) + 1)
    expect(acceptedSteps(t)).toEqual([1000, 999])
    // A photo taken the moment a code appears dies within a minute.
    expect(acceptedSteps(1_000 * ROOM_CODE_MS + 59_999)).toContain(1000)
    expect(acceptedSteps(1_000 * ROOM_CODE_MS + 60_000)).not.toContain(1000)
  })
})

describe('starting', () => {
  it('waiting → running when the teacher starts → closed', () => {
    expect(roomState({ closesAt: 100, roomStartedAt: null }, 50)).toBe('waiting')
    expect(roomState({ closesAt: 100, roomStartedAt: 40 }, 50)).toBe('running')
    expect(roomState({ closesAt: 100, roomStartedAt: 40 }, 100)).toBe('closed')
    expect(roomState({ closesAt: 100, roomStartedAt: null }, 100)).toBe('closed')
  })
  it('only who came in by the code, only after the teacher started', () => {
    expect(roomStartProblem({ joined: false, state: 'running' })?.code).toBe('ROOM_NOT_JOINED')
    expect(roomStartProblem({ joined: true, state: 'waiting' })?.code).toBe('ROOM_WAITING')
    expect(roomStartProblem({ joined: true, state: 'closed' })?.code).toBe('TEST_CLOSED')
    expect(roomStartProblem({ joined: true, state: 'running' })).toBeNull()
  })
})

describe('what the teacher sees right now', () => {
  const NOW = 10_000_000
  const a = (over: Partial<NonNullable<LiveInput['attempt']>> = {}): LiveInput => ({
    room: true, joined: true, attempt: { finished: false, startedAt: NOW - 20_000, lastSeenAt: NOW - 1000, lastAnswerAt: null, awaySince: null, ...over },
  })
  it('not in yet / waiting / a home test not started', () => {
    expect(liveState({ room: true, joined: false, attempt: null }, NOW).state).toBe('absent')
    expect(liveState({ room: true, joined: true, attempt: null }, NOW).state).toBe('waiting')
    // Let in by hand, the paper not opened yet although the class has started.
    expect(liveState({ room: true, joined: true, started: true, attempt: null }, NOW).state).toBe('notStarted')
    expect(liveState({ room: false, joined: false, attempt: null }, NOW).state).toBe('notStarted')
  })
  it('working, away, offline, stuck, done — with how long', () => {
    expect(liveState(a(), NOW).state).toBe('working')
    expect(liveState(a({ awaySince: NOW - 25_000 }), NOW)).toEqual({ state: 'away', since: NOW - 25_000 })
    expect(liveState(a({ lastSeenAt: NOW - OFFLINE_AFTER_MS - 1 }), NOW).state).toBe('offline')
    expect(liveState(a({ startedAt: NOW - STUCK_AFTER_MS - 1 }), NOW).state).toBe('stuck')
    expect(liveState(a({ startedAt: NOW - STUCK_AFTER_MS - 1, lastAnswerAt: NOW - 5000 }), NOW).state).toBe('working')
    expect(liveState(a({ finished: true, awaySince: NOW - 1 }), NOW).state).toBe('done')
  })
})
