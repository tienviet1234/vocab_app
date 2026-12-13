import { describe, expect, it } from 'vitest'
import {
  clockLabel, groupSessions, inCenterZone, isRecordPeriod, minutesByDay, periodDays, sessionTimeLabel, summarize, weekHourMap, type RecordEvent,
} from './recordRules.js'

// 19:00 in Vietnam = 12:00 UTC.
const vn = (s: string) => new Date(`${s}+07:00`).getTime()
const ans = (at: string, correct = true, extra: Partial<RecordEvent> = {}): RecordEvent => ({
  kind: 'study', at: vn(at), ms: 6000, answers: 1, correct: correct ? 1 : 0, wrong: correct ? [] : [{ word: 'apple', given: 'aple' }], lessonDate: '2026-12-10', ...extra,
})

describe('sessions', () => {
  it('answers close together are one session; a quiet gap over 10 minutes starts another', () => {
    const s = groupSessions([
      ans('2026-12-15T19:42:06'), ans('2026-12-15T19:42:12', false), ans('2026-12-15T19:48:00', false),
      ans('2026-12-15T20:10:00'), // 22 minutes later
    ])
    expect(s).toHaveLength(2)
    expect(s[0]).toMatchObject({ answers: 3, correct: 1, minutes: 0.3, lessonDates: ['2026-12-10'] })
    expect(sessionTimeLabel(s[0])).toBe('19:42–19:48')
    // The same word wrong twice is listed once, with how many times and the first answer given.
    expect(s[0].wrongWords).toEqual([{ word: 'apple', given: 'aple', times: 2 }])
  })
  it('exactly 10 minutes of quiet stays one session; the order the events come in does not matter', () => {
    const s = groupSessions([ans('2026-12-15T19:10:06'), ans('2026-12-15T19:00:00')])
    expect(s).toHaveLength(1)
  })
  it('a speed round counts as one round, its answers as answers', () => {
    const [s] = groupSessions([
      ans('2026-12-15T19:00:00'),
      { kind: 'speed', at: vn('2026-12-15T19:02:00'), ms: 60_000, answers: 12, correct: 10, wrong: [{ word: 'dog', given: 'con mèo' }, { word: 'Apple', given: 'quả lê' }] },
      { kind: 'sort', at: vn('2026-12-15T19:03:00'), ms: 3000, answers: 1, correct: 1, wrong: [] },
    ])
    expect(s.byKind).toEqual({ study: 1, sort: 1, speed: 1 })
    expect(s.answers).toBe(14)
    expect(s.minutes).toBe(1.2)
    expect(s.wrongWords.map((w) => w.word)).toEqual(['dog', 'Apple'])
  })
  it('nothing → no sessions', () => {
    expect(groupSessions([])).toEqual([])
  })
})

describe('days and hours in Vietnam time', () => {
  it('23:30 in Vietnam is still that day (16:30 UTC); 06:30 is the next day (still the day before in UTC)', () => {
    expect(inCenterZone(vn('2026-12-15T23:30:00'))).toMatchObject({ day: '2026-12-15', hour: 23, weekday: 1 })
    expect(inCenterZone(vn('2026-12-16T06:30:00'))).toMatchObject({ day: '2026-12-16', hour: 6, weekday: 2 })
    expect(clockLabel(vn('2026-12-16T00:05:00'))).toBe('00:05')
  })
  it('minutes per day: every day of the period, 0 when none', () => {
    const days = periodDays('2026-12-16', 3)
    expect(days).toEqual(['2026-12-14', '2026-12-15', '2026-12-16'])
    expect(minutesByDay([ans('2026-12-15T23:30:00', true, { ms: 90_000 }), ans('2026-12-16T06:30:00', true, { ms: 30_000 }), ans('2026-12-01T10:00:00')], days)).toEqual([
      { day: '2026-12-14', minutes: 0, answers: 0 },
      { day: '2026-12-15', minutes: 1.5, answers: 1 },
      { day: '2026-12-16', minutes: 0.5, answers: 1 },
    ])
  })
  it('periods cross months and years', () => {
    expect(periodDays('2027-01-02', 4)).toEqual(['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02'])
    expect(isRecordPeriod(180)).toBe(true)
    expect(isRecordPeriod(60)).toBe(false)
  })
  it('weekday × hour map: Monday first, hours in Vietnam time', () => {
    // 15/12/2026 is a Tuesday.
    const grid = weekHourMap([ans('2026-12-15T19:42:00', true, { ms: 120_000 }), ans('2026-12-20T07:05:00', true, { ms: 60_000 })])
    expect(grid).toHaveLength(7)
    expect(grid[1][19]).toBe(2)
    expect(grid[6][7]).toBe(1) // Sunday
    expect(grid.flat().reduce((a, b) => a + b, 0)).toBe(3)
  })
})

describe('summary', () => {
  it('days, sessions, minutes (study only = the monitoring screen), accuracy, longest, usual hour', () => {
    const events = [
      ans('2026-12-15T19:00:00', true, { ms: 120_000 }), ans('2026-12-15T19:01:00', false, { ms: 60_000 }),
      ans('2026-12-16T07:00:00', true, { ms: 30_000 }),
      { kind: 'speed' as const, at: vn('2026-12-16T19:30:00'), ms: 60_000, answers: 10, correct: 7, wrong: [] },
    ]
    const sessions = groupSessions(events)
    expect(summarize(events, sessions)).toEqual({
      studyDays: 2, sessions: 3, minutes: 4.5, studyMinutes: 3.5, answers: 13, correct: 9, accuracy: 9 / 13, longestSessionMinutes: 3, usualHour: 19,
    })
    expect(summarize([], [])).toMatchObject({ studyDays: 0, accuracy: null, usualHour: null, longestSessionMinutes: 0 })
  })
})
