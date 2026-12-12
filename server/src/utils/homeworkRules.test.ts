import { describe, expect, it } from 'vitest'
import {
  allWordsCompletion, bundleProblem, columnLabels, defaultDueAt, HOMEWORK_LIMITS, homeworkFollowUps, homeworkDayEarnedAt, homeworkStreakDays, dueChangeProblem, dueLabel, goalChangeProblem, goalProblem, handInProblem, isHandedIn, isHearable, onTimeBonusAt, photosDeleteAfter,
  reminderText, remindersDue, scoreProblem, setName, shareCompletion, speedCompletion, statusOf, homeworkUnits, unitStatus, urgencyOf, wordsNeeded,
  type HomeworkStatus,
} from './homeworkRules'

const at = (s: string) => new Date(s).getTime()
const DUE = '2026-12-10T14:00:00.000Z' // 21:00 in Vietnam

describe('automatic kinds', () => {
  it('learn the day: done when the LAST word gets its first right answer', () => {
    const first = new Map([['a', at('2026-12-09T10:00Z')], ['b', at('2026-12-09T09:00Z')]])
    expect(allWordsCompletion(['a', 'b', 'c'], first)).toEqual({ doneAt: null, done: 2, total: 3 })
    first.set('c', at('2026-12-09T11:00Z'))
    expect(allWordsCompletion(['a', 'b', 'c'], first).doneAt).toBe(at('2026-12-09T11:00Z'))
    expect(allWordsCompletion([], first)).toEqual({ doneAt: null, done: 0, total: 0 })
  })
  it('sort: needs goal % of the words (rounded up), done at the moment the last needed one was right', () => {
    expect(wordsNeeded(10, 80)).toBe(8)
    expect(wordsNeeded(3, 80)).toBe(3)
    expect(wordsNeeded(5, 50)).toBe(3)
    expect(wordsNeeded(1, 50)).toBe(1)
    const ids = ['a', 'b', 'c', 'd', 'e']
    const first = new Map([['a', 5], ['b', 1], ['c', 3], ['d', 9]])
    expect(shareCompletion(ids, first, 80)).toEqual({ doneAt: 9, done: 4, total: 5 })
    expect(shareCompletion(ids, first, 100).doneAt).toBeNull()
    expect(shareCompletion(ids, first, 50).doneAt).toBe(5) // 3 of 5 words: times 1, 3, 5
  })
  it('a word the teacher adds AFTER the student was done does not undo it (no ⭐ taken back)', () => {
    const first = new Map([['a', 10], ['b', 20]])
    const when = { addedAt: new Map([['a', 0], ['b', 0], ['c', 30]]), assignedAt: 5 }
    expect(allWordsCompletion(['a', 'b', 'c'], first, when)).toEqual({ doneAt: 20, done: 2, total: 3 })
    // added BEFORE the student got there: it has to be done too
    expect(allWordsCompletion(['a', 'b', 'c'], first, { ...when, addedAt: new Map([['a', 0], ['b', 0], ['c', 15]]) }).doneAt).toBeNull()
    // the student learnt 2 words in class, the teacher added a 3rd, THEN gave the homework: all 3
    expect(allWordsCompletion(['a', 'b', 'c'], first, { addedAt: new Map([['a', 0], ['b', 0], ['c', 25]]), assignedAt: 26 }).doneAt).toBeNull()
    // sorting: 80 % of the 4 words there were = all 4, done at 25; the 5th (added at 30) is not needed
    const sorted = new Map([['a', 10], ['b', 20], ['c', 22], ['d', 25]])
    expect(shareCompletion(['a', 'b', 'c', 'd', 'e'], sorted, 80, { addedAt: new Map([['e', 30]]), assignedAt: 0 }).doneAt).toBe(25)
  })
  it('speed: first round from the lesson day on with enough right answers; earlier rounds do not count', () => {
    const rounds = [
      { day: '2026-12-08', correct: 15, at: 1 },
      { day: '2026-12-09', correct: 7, at: 2 },
      { day: '2026-12-10', correct: 12, at: 3 },
      { day: '2026-12-11', correct: 10, at: 4 },
    ]
    expect(speedCompletion(rounds, '2026-12-09', 10)).toEqual({ doneAt: 3, done: 12, total: 10 })
    expect(speedCompletion(rounds, '2026-12-09', 13)).toEqual({ doneAt: null, done: 12, total: 13 })
  })
  it('listening needs letters', () => {
    expect(isHearable('apple')).toBe(true)
    expect(isHearable('123')).toBe(false)
  })
})

describe('status', () => {
  it('automatic: missing / done / late, with progress', () => {
    const a = { kind: 'learnDay' as const, dueAt: DUE }
    expect(statusOf(a, { completion: { doneAt: null, done: 1, total: 4 } })).toMatchObject({ state: 'missing', late: false, done: 1, total: 4 })
    expect(statusOf(a, { completion: { doneAt: at(DUE), done: 4, total: 4 } })).toMatchObject({ state: 'done', late: false })
    expect(statusOf(a, { completion: { doneAt: at(DUE) + 1, done: 4, total: 4 } })).toMatchObject({ state: 'done', late: true })
  })
  it('handed in: missing → waiting for the teacher → done with the score; late by the FIRST hand-in', () => {
    const a = { kind: 'photo' as const, dueAt: DUE }
    expect(statusOf(a, { submission: null })).toMatchObject({ state: 'missing', score: null })
    expect(statusOf(a, { submission: { submittedAt: null } }).state).toBe('missing') // a draft is not handed in
    expect(statusOf(a, { submission: { submittedAt: '2026-12-10T13:00Z' } })).toMatchObject({ state: 'waiting', late: false, score: null })
    expect(statusOf(a, { submission: { submittedAt: '2026-12-10T15:00Z', gradedAt: '2026-12-11T01:00Z', score: 8.5 } })).toMatchObject({ state: 'done', late: true, score: 8.5 })
    expect(isHandedIn({ state: 'waiting' })).toBe(true)
    expect(isHandedIn({ state: 'missing' })).toBe(false)
  })
  it('+20 ⭐ only on time; work done before it was assigned counts on the day it was assigned', () => {
    expect(onTimeBonusAt({ at: 100, late: false }, new Date(50))).toBe(100)
    expect(onTimeBonusAt({ at: 10, late: false }, new Date(50))).toBe(50)
    expect(onTimeBonusAt({ at: 100, late: true }, new Date(50))).toBeNull()
    expect(onTimeBonusAt({ at: null, late: false }, new Date(50))).toBeNull()
  })
})

describe('reminders', () => {
  const a = { dueAt: DUE, createdAt: '2026-12-08T01:00:00Z' }
  it('1 day before, then 2 hours before; nothing after the due time', () => {
    expect(remindersDue(a, at('2026-12-09T13:59Z'), new Set())).toEqual({ send: null, mark: [] })
    expect(remindersDue(a, at('2026-12-09T14:00Z'), new Set())).toEqual({ send: 'day', mark: ['day'] })
    expect(remindersDue(a, at('2026-12-10T12:30Z'), new Set(['day']))).toEqual({ send: 'hours', mark: ['hours'] })
    expect(remindersDue(a, at('2026-12-10T13:00Z'), new Set(['day', 'hours']))).toEqual({ send: null, mark: [] })
    expect(remindersDue(a, at('2026-12-10T14:00Z'), new Set())).toEqual({ send: null, mark: [] })
  })
  it('server asleep through both: only the latest is sent, both are recorded', () => {
    expect(remindersDue(a, at('2026-12-10T13:00Z'), new Set())).toEqual({ send: 'hours', mark: ['day', 'hours'] })
  })
  it('given 3 hours before it is due: no "1 day left"', () => {
    const late = { dueAt: DUE, createdAt: '2026-12-10T11:00Z' }
    expect(remindersDue(late, at('2026-12-10T11:30Z'), new Set())).toEqual({ send: null, mark: [] })
    expect(remindersDue(late, at('2026-12-10T12:00Z'), new Set())).toEqual({ send: 'hours', mark: ['hours'] })
  })
  it('the notification names no child and no homework', () => {
    const t = reminderText(2, DUE, at('2026-12-10T12:00Z'))
    expect(t).toEqual({ title: 'Sổ Từ', body: '📌 Em còn 2 bài sắp hết hạn (tối nay 21:00).' })
  })
})

describe('labels', () => {
  const now = at('2026-12-10T03:00Z') // 10:00 Thursday in Vietnam
  it('tonight / tomorrow / a weekday / overdue', () => {
    expect(dueLabel(DUE, now)).toBe('tối nay 21:00')
    expect(dueLabel('2026-12-10T06:30Z', now)).toBe('chiều nay 13:30')
    expect(dueLabel('2026-12-11T01:00Z', now)).toBe('sáng mai 08:00')
    expect(dueLabel('2026-12-12T14:00Z', now)).toBe('Thứ 7 12/12, 21:00')
    expect(dueLabel('2026-12-10T02:00Z', now)).toBe('đã quá hạn')
    expect(dueLabel('2026-12-07T14:00Z', now)).toBe('đã quá hạn 2 ngày')
  })
  it('urgency: overdue, within a day, later', () => {
    expect(urgencyOf(DUE, now)).toBe('soon')
    expect(urgencyOf('2026-12-12T14:00Z', now)).toBe('later')
    expect(urgencyOf('2026-12-10T02:00Z', now)).toBe('overdue')
  })
})

describe('defaults and checks', () => {
  it('changing the due time never takes ⭐ back', () => {
    const now = at('2026-12-11T03:00Z') // DUE (10/12 21:00) has passed
    expect(dueChangeProblem(DUE, '2026-12-12T14:00Z', now)).toBeNull() // later: fine
    expect(dueChangeProblem(DUE, '2026-12-11T02:00Z', now)).toBeNull() // past but later than the old one: more work on time
    expect(dueChangeProblem(DUE, '2026-12-09T14:00Z', now)).toMatch(/nộp muộn/) // past and earlier: on-time work would turn late
    expect(dueChangeProblem('2026-12-20T14:00Z', '2026-12-12T14:00Z', now)).toBeNull() // earlier but still ahead: nothing done so far turns late
    expect(dueChangeProblem(DUE, 'x', now)).toMatch(/không hợp lệ/)
  })
  it('the goal only gets easier once someone reached it', () => {
    expect(goalChangeProblem(80, 100, false)).toBeNull()
    expect(goalChangeProblem(80, 60, true)).toBeNull()
    expect(goalChangeProblem(80, 100, true)).toMatch(/chỉ hạ/)
  })
  it('due by default at 21:00 the day after the lesson, or tomorrow if that has passed', () => {
    expect(defaultDueAt('2026-12-09', at('2026-12-09T03:00Z'))).toBe('2026-12-10T14:00:00.000Z')
    expect(defaultDueAt('2026-12-01', at('2026-12-09T03:00Z'))).toBe('2026-12-10T14:00:00.000Z')
    // 23:30 on the 9th in Vietnam (16:30 UTC): 21:00 of the 9th has passed → 21:00 of the 10th.
    expect(defaultDueAt('2026-12-08', at('2026-12-09T16:30Z'))).toBe('2026-12-10T14:00:00.000Z')
    // 06:30 on the 10th in Vietnam (still the 9th in UTC): "tomorrow" is the 11th.
    expect(defaultDueAt('2026-12-01', at('2026-12-09T23:30Z'))).toBe('2026-12-11T14:00:00.000Z')
  })
  it('photos go 60 days after grading', () => {
    expect(photosDeleteAfter('2026-12-01T00:00:00Z')).toBe(at('2027-01-30T00:00:00Z'))
  })
  it('goal, score and hand-in checks', () => {
    expect(goalProblem('sortDay', 80)).toBeNull()
    expect(goalProblem('sortDay', 30)).toMatch(/50 đến 100/)
    expect(goalProblem('speed', 61)).toMatch(/1 đến 60/)
    expect(goalProblem('learnDay', 999)).toBeNull()
    expect(scoreProblem(7.5)).toBeNull()
    expect(scoreProblem(7.3)).toMatch(/0,5/)
    expect(scoreProblem(11)).not.toBeNull()
    expect(handInProblem('photo', 0, '')).toMatch(/ít nhất 1 ảnh/)
    expect(handInProblem('photo', 1, '')).toBeNull()
    expect(handInProblem('sentences', 0, '   ')).toMatch(/viết bài/)
    expect(handInProblem('sentences', 0, 'I like cats.')).toBeNull()
  })
})

describe('blind boxes for homework', () => {
  const done = (at: number, late = false) => ({ state: 'done' as const, late, at })
  const waiting = (at: number) => ({ state: 'waiting' as const, late: false, at })
  const missing = { state: 'missing' as const, late: false, at: null }
  const h = (n: number) => at('2026-12-09T10:00Z') + n * 3600_000
  it('a common box when every assignment of the day is done on time (hand-ins count when handed in)', () => {
    expect(homeworkDayEarnedAt([])).toBeNull()
    expect(homeworkDayEarnedAt([{ createdAt: new Date(h(0)), status: done(h(2)) }, { createdAt: new Date(h(0)), status: waiting(h(5)) }])).toBe(h(5))
    expect(homeworkDayEarnedAt([{ createdAt: new Date(h(0)), status: done(h(2)) }, { createdAt: new Date(h(0)), status: missing }])).toBeNull()
    expect(homeworkDayEarnedAt([{ createdAt: new Date(h(0)), status: done(h(2)) }, { createdAt: new Date(h(0)), status: done(h(30), true) }])).toBeNull()
  })
  it('work done before the homework was given: earned when it was given', () => {
    expect(homeworkDayEarnedAt([{ createdAt: new Date(h(3)), status: done(h(-20)) }])).toBe(h(3))
  })
  it('ALL the assignments of the day: one done early is not enough once the teacher gives more', () => {
    expect(homeworkDayEarnedAt([{ createdAt: new Date(h(0)), status: done(h(-5)) }, { createdAt: new Date(h(1)), status: missing }])).toBeNull()
    // (a box already given stays — the server never takes one back: homework.int.test.ts)
  })
  it('a rare box on every 3rd homework day in a row; days without homework do not break it', () => {
    const days = ['2026-12-01', '2026-12-03', '2026-12-05', '2026-12-08', '2026-12-10', '2026-12-12', '2026-12-15']
    expect(homeworkStreakDays(days, new Set(['2026-12-01', '2026-12-03', '2026-12-05']))).toEqual([{ date: '2026-12-05', run: 3 }])
    expect(homeworkStreakDays(days, new Set(days)).map((d) => d.date)).toEqual(['2026-12-05', '2026-12-12'])
    expect(homeworkStreakDays(days, new Set(['2026-12-01', '2026-12-03', '2026-12-08', '2026-12-10']))).toEqual([]) // 05/12 missed: the run starts again
  })
})

describe('who the teacher should follow up', () => {
  const H = 3600_000
  const now = Date.UTC(2026, 11, 10, 8)
  const a = (id: string, dueInHours: number) => ({ id, kind: 'photo' as const, date: '2026-12-08', dueAt: now + dueInHours * H })
  const students = [{ id: 'an', name: 'An' }, { id: 'binh', name: 'Bình' }, { id: 'chi', name: 'Chi' }, { id: 'dung', name: 'Dũng' }]
  const table: Record<string, Record<string, { state: 'missing' | 'waiting' | 'done'; late: boolean }>> = {
    h1: { an: { state: 'done', late: false }, binh: { state: 'missing', late: false }, chi: { state: 'done', late: true }, dung: { state: 'done', late: true } },
    h2: { an: { state: 'done', late: false }, binh: { state: 'missing', late: false }, chi: { state: 'missing', late: false }, dung: { state: 'waiting', late: true } },
    open: { an: { state: 'missing', late: false }, binh: { state: 'missing', late: false }, chi: { state: 'missing', late: false }, dung: { state: 'missing', late: false } },
  }
  const run = () => homeworkFollowUps({ assignments: [a('h1', -30), a('h2', -2), a('open', 5)], students, status: (x, s) => table[x][s], now })
  it('past due and nothing done; often late; homework still open is nobody\'s fault yet', () => {
    const r = run()
    expect(r.map((f) => f.name)).toEqual(['Bình', 'Chi', 'Dũng'])
    expect(r[0].overdue.map((x) => x.id)).toEqual(['h1', 'h2'])
    expect(r[1]).toMatchObject({ overdue: [{ id: 'h2' }], late: 1 })
    expect(r[2]).toMatchObject({ overdue: [], late: 2 })
  })
  it('late once with nothing overdue is not flagged; a student with no status counts as missing', () => {
    table.h1.dung = { state: 'done', late: false }
    expect(run().map((f) => f.name)).toEqual(['Bình', 'Chi'])
    expect(homeworkFollowUps({ assignments: [a('h1', -1)], students: [{ id: 'moi', name: 'Mới' }], status: () => undefined, now })[0].overdue.length).toBe(1)
  })
})

describe('giving several pieces at once', () => {
  const day = { given: [] as never[], dayWords: 6, sortableWords: 4 }
  const photo = (instructions = 'Bài 3 trang 12') => ({ kind: 'photo' as const, instructions })
  it('two workbook photos and every app kind can go to the same day', () => {
    expect(bundleProblem([photo(), photo('Bài 5 trang 14'), { kind: 'learnDay' }, { kind: 'sortDay', goal: 80 }, { kind: 'speed' }], day)).toBeNull()
  })
  it('an app kind only once per day: in the bundle or already given', () => {
    expect(bundleProblem([{ kind: 'learnDay' }, { kind: 'learnDay' }], day)).toMatch(/^Bài 2: .*chỉ giao 1 lần/)
    expect(bundleProblem([{ kind: 'speed' }], { ...day, given: ['speed'] })).toMatch(/đã có bài loại này/)
    // A photo already given does not stop another photo.
    expect(bundleProblem([photo()], { ...day, given: ['photo'] })).toBeNull()
  })
  it('names the piece that is wrong; nothing goes unless all are fine', () => {
    expect(bundleProblem([photo(), photo('  ')], day)).toBe('Bài 2: ghi đề bài để học sinh biết phải làm gì nhé.')
    expect(bundleProblem([{ kind: 'speed', goal: 99 }], day)).toMatch(/^Mục tiêu phải từ 1 đến 60/)
    expect(bundleProblem([{ kind: 'learnDay' }], { ...day, dayWords: 0 })).toMatch(/chưa có từ/)
    expect(bundleProblem([{ kind: 'sortDay' }], { ...day, sortableWords: 0 })).toMatch(/chưa xếp loại được/)
    expect(bundleProblem([{ ...photo(), title: 'x'.repeat(HOMEWORK_LIMITS.title + 1) }], day)).toMatch(/^Tên bài tối đa/)
  })
  it('limits: empty, per bundle, per day', () => {
    expect(bundleProblem([], day)).toMatch(/ít nhất 1 bài/)
    expect(bundleProblem(Array.from({ length: HOMEWORK_LIMITS.perBundle + 1 }, () => photo()), day)).toMatch(/tối đa/)
    const full = Array.from({ length: HOMEWORK_LIMITS.perDay - 1 }, () => 'photo' as const)
    expect(bundleProblem([photo()], { ...day, given: full })).toBeNull()
    expect(bundleProblem([photo(), photo()], { ...day, given: full })).toMatch(/Mỗi buổi tối đa/)
  })
  it('board headers: own name first, otherwise numbered when the kind repeats', () => {
    const short = (k: string) => ({ photo: 'Ảnh vở', speed: 'Ôn nhanh' } as Record<string, string>)[k]
    expect(columnLabels([{ kind: 'photo' }, { kind: 'speed' }, { kind: 'photo', title: '' }, { kind: 'photo', title: ' Bài 5 tr.14 ' }], short))
      .toEqual(['Ảnh vở 1', 'Ôn nhanh', 'Ảnh vở 2', 'Bài 5 tr.14'])
    expect(columnLabels([{ kind: 'photo' }, { kind: 'photo', title: 'Bài 3' }], short)).toEqual(['Ảnh vở', 'Bài 3'])
  })
})

describe('"bài nhiều phần" — several parts, one assignment', () => {
  const day = { given: [] as never[], dayWords: 6, sortableWords: 4 }
  const photo = { kind: 'photo' as const, instructions: 'Bài 3 trang 12' }
  const sentences = { kind: 'sentences' as const, instructions: 'Đặt 3 câu' }
  it('learn + listen + workbook photo is one set; messages say "Phần"', () => {
    expect(bundleProblem([{ kind: 'learnDay' }, { kind: 'listenDay' }, photo], day, { title: 'Bài tập buổi 11/12' })).toBeNull()
    expect(bundleProblem([{ kind: 'learnDay' }, { ...photo, instructions: '' }], day, {})).toBe('Phần 2: ghi đề bài để học sinh biết phải làm gì nhé.')
  })
  it('at least 2 parts, at most 1 handed-in part (one score), name length', () => {
    expect(bundleProblem([photo], day, {})).toMatch(/ít nhất 2 phần/)
    expect(bundleProblem([{ kind: 'learnDay' }, photo, sentences], day, {})).toMatch(/chỉ có 1 phần nộp bài/)
    expect(bundleProblem([photo, sentences], day)).toBeNull() // as two separate pieces: fine
    expect(bundleProblem([{ kind: 'learnDay' }, photo], day, { title: 'x'.repeat(HOMEWORK_LIMITS.title + 1) })).toMatch(/^Tên bài tối đa/)
  })
  it('an app kind still only once per day, set or not', () => {
    expect(bundleProblem([{ kind: 'speed' }, photo], { ...day, given: ['speed'] }, {})).toMatch(/^Phần 1: buổi này đã có bài loại này/)
  })
  it("name: the teacher's, else 'Bài tập buổi dd/mm'", () => {
    expect(setName('  Ôn tập Unit 3 ', '2026-12-11')).toBe('Ôn tập Unit 3')
    expect(setName('', '2026-12-11')).toBe('Bài tập buổi 11/12')
    expect(setName(null, '2027-01-05')).toBe('Bài tập buổi 05/01')
  })
  it('units: the parts of a set together, lone pieces alone, order of first appearance', () => {
    const units = homeworkUnits([{ id: 'a' }, { id: 'p1', setId: 'S' }, { id: 'b', setId: null }, { id: 'p2', setId: 'S' }, { id: 'q1', setId: 'T' }])
    expect(units.map((u) => [u.id, u.isSet, u.parts.map((p) => p.id)])).toEqual([
      ['a', false, ['a']], ['S', true, ['p1', 'p2']], ['b', false, ['b']], ['T', true, ['q1']],
    ])
  })
  describe('status of the whole set', () => {
    const missing: HomeworkStatus = { state: 'missing', late: false, at: null, score: null }
    const done = (t: string, late = false, score: number | null = null): HomeworkStatus => ({ state: 'done', late, at: at(t), score })
    const waiting = (t: string, late = false): HomeworkStatus => ({ state: 'waiting', late, at: at(t), score: null })
    it('a lone piece keeps its own status', () => {
      const s = { ...done('2026-12-10T10:00Z'), done: 4, total: 4 }
      expect(unitStatus([{ kind: 'learnDay', status: s }])).toBe(s)
    })
    it('missing until every part is done; progress counts parts', () => {
      expect(unitStatus([{ kind: 'learnDay', status: done('2026-12-10T10:00Z') }, { kind: 'listenDay', status: missing }, { kind: 'photo', status: missing }]))
        .toEqual({ state: 'missing', late: false, at: null, score: null, done: 1, total: 3 })
    })
    it('handed in but not graded = waiting; graded = done with the one score; at = the last part', () => {
      const parts = [{ kind: 'learnDay' as const, status: done('2026-12-10T12:00Z') }, { kind: 'photo' as const, status: waiting('2026-12-10T10:00Z') }]
      expect(unitStatus(parts)).toEqual({ state: 'waiting', late: false, at: at('2026-12-10T12:00Z'), score: null, done: 2, total: 2 })
      parts[1] = { kind: 'photo', status: done('2026-12-10T10:00Z', false, 8.5) }
      expect(unitStatus(parts)).toMatchObject({ state: 'done', late: false, score: 8.5 })
    })
    it('late when any part was late — then no +20 ⭐ for the set', () => {
      const s = unitStatus([{ kind: 'learnDay', status: done('2026-12-10T10:00Z') }, { kind: 'speed', status: done('2026-12-11T10:00Z', true) }])
      expect(s).toMatchObject({ state: 'done', late: true })
      expect(onTimeBonusAt(s, '2026-12-09T10:00Z')).toBeNull()
      const onTime = unitStatus([{ kind: 'learnDay', status: done('2026-12-10T10:00Z') }, { kind: 'speed', status: done('2026-12-10T11:00Z') }])
      expect(onTimeBonusAt(onTime, '2026-12-09T10:00Z')).toBe(at('2026-12-10T11:00Z'))
    })
  })
  it("the day's box is the same whether the parts are counted alone or as a set", () => {
    // homeworkDayEarnedAt takes the parts: every part on time ⇔ the set on time; t = the last part.
    const created = '2026-12-09T10:00Z'
    const items = [
      { createdAt: created, status: { state: 'done' as const, late: false, at: at('2026-12-10T10:00Z') } },
      { createdAt: created, status: { state: 'waiting' as const, late: false, at: at('2026-12-10T11:00Z') } },
    ]
    expect(homeworkDayEarnedAt(items)).toBe(at('2026-12-10T11:00Z'))
  })
})
