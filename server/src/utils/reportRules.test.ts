import { describe, expect, it } from 'vitest'
import {
  DEFAULT_SECTIONS, REPORT_LIMITS, childName, homeworkCounts, isReportToken, linkState, parentStateOf, parentTestStateOf, pickSections, reportRequestProblem, type FullReport,
} from './reportRules'

const full: FullReport = {
  child: { name: 'An', mascotId: 'meo-muop', frame: 'ban-thu' },
  className: 'Lớp 4B',
  teacherName: 'Cô Lan',
  period: { from: '2026-12-06', to: '2026-12-12', days: 7 },
  stars: { inPeriod: 120, total: 900, activeDays: 4, byDay: [{ day: '2026-12-12', points: 30 }] },
  words: { total: 40, mastered: 22, learning: 18, studyDays: 4, minutes: 55, accuracy: 0.86 },
  homework: { counts: { onTime: 2, late: 1, waiting: 0, missing: 1, open: 0 }, items: [{ date: '2026-12-10', kind: 'photo', name: 'Bài 3 tr.12', dueAt: '2026-12-11T14:00:00Z', state: 'late' }] },
  grades: { items: [{ date: '2026-12-10', name: 'Bài 3 tr.12', score: 9, comment: 'Chữ đẹp!' }] },
  collection: { mascots: 6, ofTotal: 17, sets: [{ id: 'ban-thu', name: 'Bạn thú cưng', emoji: '🐾', have: 4, total: 4, complete: true }] },
}

describe('what the parent gets', () => {
  it('only the chosen parts are in the data at all — not just hidden', () => {
    const r = pickSections(full, ['stars', 'homework'], '  Con chăm lắm ạ.  ')
    expect(Object.keys(r).sort()).toEqual(['child', 'className', 'homework', 'note', 'period', 'stars', 'teacherName'])
    expect(JSON.stringify(r)).not.toMatch(/Chữ đẹp|mastered|meo-muop".*ban-thu/)
    expect(r.note).toBe('Con chăm lắm ạ.')
  })
  it('the frame comes from the collection: without it, a plain picture', () => {
    expect(pickSections(full, DEFAULT_SECTIONS, '').child.frame).toBeNull()
    expect(pickSections(full, ['collection'], '').child.frame).toBe('ban-thu')
  })
  it('a copy: changing the sent page never changes the source', () => {
    const r = pickSections(full, ['grades'], '')
    r.grades!.items[0].score = 1
    expect(full.grades.items[0].score).toBe(9)
  })
  it('no family name: the name the class calls the child by', () => {
    expect(childName('  Lê Minh   An ')).toBe('Minh An')
    expect(childName('Trần Bình')).toBe('Trần Bình')
    expect(childName('Bin')).toBe('Bin')
  })
})

describe('how a piece of homework reads for a parent', () => {
  const due = '2026-12-11T14:00:00Z'
  const before = new Date('2026-12-11T10:00:00Z'); const after = new Date('2026-12-12T10:00:00Z')
  it('not done: "still open" before the due time, "not done" after', () => {
    expect(parentStateOf({ state: 'missing', late: false }, due, before)).toBe('open')
    expect(parentStateOf({ state: 'missing', late: false }, due, after)).toBe('missing')
  })
  it('handed in: waiting for the teacher, or late; done on time', () => {
    expect(parentStateOf({ state: 'waiting', late: false }, due, after)).toBe('waiting')
    expect(parentStateOf({ state: 'waiting', late: true }, due, after)).toBe('late')
    expect(parentStateOf({ state: 'done', late: false }, due, after)).toBe('onTime')
    expect(parentStateOf({ state: 'done', late: true }, due, after)).toBe('late')
  })
  it('counts', () => {
    expect(homeworkCounts([{ state: 'late' }, { state: 'late' }, { state: 'open' }])).toEqual({ onTime: 0, late: 2, waiting: 0, missing: 0, open: 1 })
  })
})

describe('making and using the link', () => {
  const ok = { sections: ['stars'], note: '', studentIds: ['a', 'b'] }
  it('checks the request', () => {
    expect(reportRequestProblem(ok)).toBeNull()
    expect(reportRequestProblem({ ...ok, studentIds: [] })).toMatch(/ít nhất 1 em/)
    expect(reportRequestProblem({ ...ok, studentIds: ['a', 'a'] })).toMatch(/trùng/)
    expect(reportRequestProblem({ ...ok, studentIds: Array.from({ length: REPORT_LIMITS.studentsPerRequest + 1 }, (_, i) => `s${i}`) })).toMatch(/tối đa/)
    expect(reportRequestProblem({ ...ok, sections: [] })).toMatch(/ít nhất 1 mục/)
    expect(reportRequestProblem({ ...ok, sections: [], note: 'Con ngoan.' })).toBeNull()
    expect(reportRequestProblem({ ...ok, sections: ['ranking'] })).toMatch(/không hợp lệ/)
    expect(reportRequestProblem({ ...ok, note: 'x'.repeat(REPORT_LIMITS.note + 1) })).toMatch(/Lời nhắn tối đa/)
  })
  it('works until it expires; taken back = off at once', () => {
    const now = new Date('2026-12-12T00:00:00Z')
    expect(linkState({ expiresAt: '2026-12-19T00:00:00Z' }, now)).toBe('active')
    expect(linkState({ expiresAt: '2026-12-11T00:00:00Z' }, now)).toBe('expired')
    expect(linkState({ expiresAt: '2026-12-19T00:00:00Z', revokedAt: now }, now)).toBe('revoked')
  })
  it('tokens look like random base64url, nothing else', () => {
    expect(isReportToken('aB3_-xYz0123456789AbCdEf')).toBe(true)
    expect(isReportToken('short')).toBe(false)
    expect(isReportToken('../../etc/passwd/aaaaaaaaaaaaaa')).toBe(false)
  })
})

describe('timed tests on the parent page', () => {
  it('done / timed out / doing it now / still open / missed', () => {
    const closes = 10_000
    expect(parentTestStateOf({ finishedAt: 5_000, deadline: 8_000, handedIn: true }, closes, 6_000)).toBe('done')
    expect(parentTestStateOf({ finishedAt: 8_000, deadline: 8_000, handedIn: false }, closes, 9_000)).toBe('timedOut')
    // Not closed in the database yet but past the deadline: timed out all the same.
    expect(parentTestStateOf({ finishedAt: null, deadline: 8_000, handedIn: false }, closes, 9_000)).toBe('timedOut')
    expect(parentTestStateOf({ finishedAt: null, deadline: 8_000, handedIn: false }, closes, 7_000)).toBe('running')
    expect(parentTestStateOf(null, closes, 9_999)).toBe('open')
    expect(parentTestStateOf(null, closes, 10_000)).toBe('missed')
  })
})
