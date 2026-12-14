import { describe, expect, it } from 'vitest'
import {
  countdownText, datesText, defaultWindow, durationText, fromLocalInput, isHurry, kindsText, nextUnanswered, resultSummary, scoreText,
  testFileName, testResultSheets, toLocalInput, msLeftOf, studentTestCard, sortStudentTests, handInWarning,
} from './testView'
import type { TeacherAttempt, TestResults } from '@/lib/testService'

describe('countdown', () => {
  it('mm:ss, h:mm:ss past an hour, never negative, rounds up', () => {
    expect(countdownText(9 * 60_000 + 5_000)).toBe('09:05')
    expect(countdownText(3_723_000)).toBe('1:02:03')
    expect(countdownText(-5000)).toBe('00:00')
    expect(countdownText(400)).toBe('00:01')
  })
  it('the last minute is a hurry', () => {
    expect(isHurry(60_000)).toBe(true)
    expect(isHurry(61_000)).toBe(false)
  })
})

describe('opening hours', () => {
  it('datetime-local round trip (device time)', () => {
    const ms = new Date(2026, 11, 14, 19, 5).getTime()
    expect(toLocalInput(ms)).toBe('2026-12-14T19:05')
    expect(fromLocalInput('2026-12-14T19:05')).toBe(ms)
    expect(fromLocalInput('')).toBeNaN()
  })
  it('in class: open now, at least 1 hour; at home: until 21:00 tomorrow', () => {
    const now = new Date(2026, 11, 14, 19, 5, 42).getTime()
    const open = new Date(2026, 11, 14, 19, 5).getTime()
    expect(defaultWindow(now, 'inClass', 10)).toEqual({ opensAt: open, closesAt: open + 60 * 60_000 })
    expect(defaultWindow(now, 'inClass', 60).closesAt).toBe(open + 70 * 60_000)
    expect(defaultWindow(now, 'atHome', 10)).toEqual({ opensAt: open, closesAt: new Date(2026, 11, 15, 21, 0).getTime() })
  })
})

describe('texts', () => {
  it('days, kinds, scores with a comma, time used', () => {
    expect(datesText(['2026-12-13', '2026-12-14'])).toBe('Từ buổi 13/12/2026, 14/12/2026')
    expect(datesText([])).toBe('Tất cả từ của lớp')
    expect(kindsText(['typing', 'wordToMeaning'])).toBe('Gõ từ theo nghĩa · Chọn nghĩa của từ')
    expect(scoreText(6.7)).toBe('6,7')
    expect(scoreText(null)).toBe('—')
    expect(durationText(365)).toBe('6 phút 05 giây')
    expect(durationText(42)).toBe('42 giây')
  })
  it('where coming back continues', () => {
    expect(nextUnanswered([{ answered: true }, { answered: false }, { answered: false }])).toBe(1)
    expect(nextUnanswered([{ answered: true }])).toBe(-1)
  })
})

const attempt = (over: Partial<TeacherAttempt>): TeacherAttempt => ({
  id: 'a', studentId: 's', status: 'finished', startedAt: '2026-12-14T12:00:00.000Z', deadline: '2026-12-14T12:10:00.000Z', finishedAt: '2026-12-14T12:06:05.000Z',
  handedIn: true, total: 3, correct: 2, answered: 3, score: 6.7, seconds: 365,
  questions: [
    { kind: 'wordToMeaning', word: 'cat', meaning: 'con mèo', options: ['con mèo', 'con chó', 'chạy', 'vui'], given: 'con mèo', correct: true, right: 'con mèo', answeredAt: '2026-12-14T12:01:00.000Z', seconds: 4 },
    { kind: 'typing', word: 'dog', meaning: 'con chó', options: [], given: 'dok', correct: false, right: 'dog', answeredAt: '2026-12-14T12:02:00.000Z', seconds: 9 },
    { kind: 'meaningToWord', word: 'run', meaning: 'chạy', options: ['run', 'cat', 'dog', 'sun'], given: null, correct: false, right: 'run', answeredAt: null, seconds: 0 },
  ],
  ...over,
})
const RESULTS: TestResults = {
  test: { id: 't', classId: 'c', title: 'Kiểm tra tuần 1', dates: ['2026-12-14'], questionCount: 3, kinds: ['wordToMeaning', 'typing'], minutes: 10, opensAt: '2026-12-14T11:55:00.000Z', closesAt: '2026-12-14T13:00:00.000Z', closedEarlyAt: null, state: 'closed' },
  className: 'Lớp 3A',
  serverNow: 0,
  rows: [
    { student: { id: '1', name: 'Lê An', username: 'an', inClass: true }, attempt: attempt({}) },
    { student: { id: '2', name: 'Trần Bình', username: 'binh', inClass: true }, attempt: attempt({ status: 'timedOut', score: 3.3, correct: 1, handedIn: false }) },
    { student: { id: '3', name: 'Võ Chi', username: 'chi', inClass: true }, attempt: attempt({ status: 'running', score: null }) },
    { student: { id: '4', name: 'Lý Dũng', username: 'dung', inClass: true }, attempt: null },
    { student: { id: '5', name: 'Hà Em', username: 'em', inClass: false }, attempt: attempt({ score: 10 }) },
  ],
}

describe('results', () => {
  it('summary over students still in the class who finished', () => {
    expect(resultSummary(RESULTS.rows)).toEqual({ students: 4, done: 2, running: 1, notStarted: 1, average: 5, highest: 6.7, lowest: 3.3 })
  })
  it('Excel: overview with one line per student, then every answer (blank ones named)', () => {
    const [overview, answers] = testResultSheets(RESULTS, Date.parse('2026-12-14T14:00:00Z'))
    expect(overview.name).toBe('Kết quả')
    const header = overview.rows.findIndex((r) => r[0] === 'Học sinh')
    expect(overview.rows.slice(header + 1).map((r) => [r[0], r[2], r[3]])).toEqual([
      ['Lê An', 'Đã nộp', 6.7], ['Trần Bình', 'Hết giờ (tự nộp)', 3.3], ['Võ Chi', 'Đang làm', ''], ['Lý Dũng', 'Chưa làm', ''], ['Hà Em (đã rời lớp)', 'Đã nộp', 10],
    ])
    expect(overview.rows.find((r) => r[0] === 'Điểm trung bình')?.[1]).toBe('5')
    expect(answers.rows[0]).toEqual(['Học sinh', 'Câu', 'Kiểu câu', 'Câu hỏi', 'Em trả lời', 'Đáp án đúng', 'Kết quả', 'Giờ trả lời', 'Giây'])
    expect(answers.rows[2]).toEqual(['Lê An', 2, 'Gõ từ theo nghĩa', 'con chó', 'dok', 'dog', 'Sai', '14/12/2026 19:02', 9])
    expect(answers.rows[3]).toEqual(['Lê An', 3, 'Chọn từ theo nghĩa', 'chạy', '(chưa trả lời)', 'run', 'Bỏ trống', '', 0])
    expect(answers.rows).toHaveLength(1 + 4 * 3)
  })
  it('file name without accents', () => {
    expect(testFileName(RESULTS)).toBe('Kiem-tra-Kiem-tra-tuan-1.xlsx')
  })
})

describe('student side', () => {
  it('the countdown follows the server clock, not the device clock', () => {
    // Device 10 minutes fast: received at device 1_600_000 when the server said 1_000_000.
    const deadline = 1_000_000 + 5 * 60_000
    expect(msLeftOf(deadline, 1_000_000, 1_600_000, 1_600_000)).toBe(5 * 60_000)
    expect(msLeftOf(deadline, 1_000_000, 1_600_000, 1_660_000)).toBe(4 * 60_000)
  })
  it('card: resume, result, coming, missed, to do', () => {
    const base = { opensAt: '2026-12-14T12:00:00.000Z', score: null }
    expect(studentTestCard({ ...base, state: 'open', status: 'running' }).kind).toBe('resume')
    expect(studentTestCard({ ...base, state: 'closed', status: 'timedOut', score: 6.7 }).label).toBe('6,7/10 · hết giờ')
    expect(studentTestCard({ ...base, state: 'open', status: 'finished', score: 10 }).label).toBe('10/10')
    expect(studentTestCard({ ...base, state: 'notOpen', status: 'notStarted' }).kind).toBe('soon')
    expect(studentTestCard({ ...base, state: 'closed', status: 'notStarted' }).kind).toBe('missed')
    expect(studentTestCard({ ...base, state: 'open', status: 'notStarted' }).kind).toBe('start')
  })
  it('to do first, then coming, done, missed; same kind by closing time', () => {
    const t = (id: string, state: 'open' | 'closed' | 'notOpen', status: 'notStarted' | 'finished', closesAt: string) => ({ id, state, status, score: null, opensAt: closesAt, closesAt })
    const order = sortStudentTests([
      t('missed', 'closed', 'notStarted', '2026-12-01'), t('done', 'closed', 'finished', '2026-12-02'), t('later', 'open', 'notStarted', '2026-12-20'),
      t('soon', 'notOpen', 'notStarted', '2026-12-18'), t('first', 'open', 'notStarted', '2026-12-15'),
    ]).map((x) => x.id)
    expect(order).toEqual(['first', 'later', 'soon', 'done', 'missed'])
  })
  it('hand-in warning names the unanswered count', () => {
    expect(handInWarning(2)).toContain('còn 2 câu')
    expect(handInWarning(0)).toContain('trả lời hết')
  })
})
