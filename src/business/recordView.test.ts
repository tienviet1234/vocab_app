import { describe, expect, it } from 'vitest'
import { dateTimeLabel, describeActivity, heatLevel, homeworkStateText, recordFileName, recordSheets, weekdayDay } from './recordView'
import type { AnswerRow, StudentRecord } from '@/lib/recordService'

const vn = (s: string) => new Date(`${s}+07:00`).getTime()

const record: StudentRecord = {
  student: { id: 's1', name: 'Lê Minh Đức', username: 'duc.le', inClass: true },
  className: 'Lớp 4A',
  period: { from: '2026-12-09', to: '2026-12-15', days: 7 },
  keepDays: 180,
  summary: { studyDays: 1, sessions: 1, minutes: 0.3, studyMinutes: 0.3, answers: 3, correct: 1, accuracy: 1 / 3, longestSessionMinutes: 0.3, usualHour: 19 },
  byDay: [],
  heat: [],
  sessions: [{
    start: vn('2026-12-15T19:42:00'), end: vn('2026-12-15T19:48:00'), minutes: 0.3, answers: 3, correct: 1,
    byKind: { study: 3, sort: 0, speed: 0 }, wrongWords: [{ word: 'apple', given: 'aple', times: 2 }], lessonDates: ['2026-12-10'],
  }],
  homework: [{
    id: 'a1', date: '2026-12-10', kind: 'sentences', name: 'Viết 2 câu', setName: null, dueAt: '2026-12-11T14:00:00.000Z', state: 'done', late: true, at: vn('2026-12-12T08:00:00'),
    done: null, total: null,
    submission: {
      submittedAt: '2026-12-12T01:00:00.000Z', text: 'I have a dog.', photos: 0, photosDeletedAt: null, score: 9, comment: 'Tốt', gradedAt: '2026-12-13T02:00:00.000Z',
      handIns: [{ text: 'I has a dog.', photoCount: 0, at: '2026-12-12T01:00:00.000Z' }, { text: 'I have a dog.', photoCount: 0, at: '2026-12-12T02:00:00.000Z' }],
      gradeHistory: [{ score: 7, comment: 'Sai has', gradedAt: '2026-12-12T03:00:00.000Z' }],
    },
  }],
  tests: [{
    id: 't1', classId: 'c1', title: 'Tuần 2', dates: ['2026-12-10'], questionCount: 2, kinds: ['typing'], minutes: 5,
    opensAt: '2026-12-14T12:00:00.000Z', closesAt: '2026-12-14T13:00:00.000Z', closedEarlyAt: null, room: false, roomStartedAt: null, state: 'closed',
    attempt: {
      id: 'x1', studentId: 's1', status: 'finished', startedAt: '2026-12-14T12:01:00.000Z', deadline: '2026-12-14T12:06:00.000Z', finishedAt: '2026-12-14T12:03:00.000Z',
      handedIn: true, total: 2, correct: 1, answered: 1, score: 5, seconds: 120,
      questions: [
        { kind: 'typing', word: 'apple', meaning: 'quả táo', options: [], given: 'aple', correct: false, right: 'apple', answeredAt: '2026-12-14T12:02:00.000Z', seconds: 60 },
        { kind: 'typing', word: 'kite', meaning: 'con diều', options: [], given: null, correct: false, right: 'kite', answeredAt: null, seconds: 0 },
      ],
    },
  }],
  notebook: [{ word: 'kite', meaning: 'con diều', kind: 'notMemorized', date: '2026-12-10', at: '2026-12-10T12:00:00.000Z' }],
  weeks: [],
  promise: { goals: [], streak: 0, kept: 0, settled: 0 },
  selfWorks: [],
  activity: [{ id: 'l1', at: '2026-12-13T02:00:00.000Z', action: 'submission.grade', label: 'Chấm bài', actorRole: 'teacher', actorName: 'Cô Lan', details: { title: 'Viết 2 câu', date: '2026-12-10', from: { score: 7, comment: 'Sai has' }, to: { score: 9, comment: 'Tốt' } } }],
}
const answers: AnswerRow[] = [
  { at: vn('2026-12-15T19:42:06'), kind: 'study', mode: 'typing', modeLabel: 'Gõ từ', word: 'apple', meaning: 'quả táo', given: 'aple', expected: '', correct: false, seconds: 6, lessonDate: '2026-12-10', exactTime: true },
  { at: vn('2026-12-15T19:43:00'), kind: 'sort', mode: 'sort', modeLabel: 'Xếp loại từ', word: 'run', meaning: '', given: 'Danh từ', expected: 'Động từ', correct: false, seconds: 3, lessonDate: '2026-12-10', exactTime: false },
]

describe('labels', () => {
  it('dates and times are Vietnam time', () => {
    expect(dateTimeLabel('2026-12-15T16:30:00Z')).toBe('15/12/2026 23:30')
    expect(dateTimeLabel(vn('2026-12-16T06:05:00'))).toBe('16/12/2026 06:05')
    expect(weekdayDay('2026-12-15')).toBe('T3 15/12')
    expect(weekdayDay('2026-12-20')).toBe('CN 20/12')
  })
  it('heat steps: 0 = nothing, 5 = the busiest', () => {
    expect(heatLevel(0, 10)).toBe(0)
    expect(heatLevel(0.1, 10)).toBe(1)
    expect(heatLevel(10, 10)).toBe(5)
    expect(heatLevel(5, 0)).toBe(0)
  })
  it('homework state in words', () => {
    const now = vn('2026-12-15T12:00:00')
    expect(homeworkStateText({ state: 'done', late: false, dueAt: '' }, now).text).toBe('Xong đúng hạn')
    expect(homeworkStateText({ state: 'done', late: true, dueAt: '' }, now).text).toBe('Xong, muộn')
    expect(homeworkStateText({ state: 'waiting', late: false, dueAt: '' }, now).text).toBe('Đã nộp, chờ chấm')
    expect(homeworkStateText({ state: 'missing', late: false, dueAt: '2026-12-16T14:00:00Z' }, now).text).toBe('Chưa làm (còn hạn)')
    expect(homeworkStateText({ state: 'missing', late: false, dueAt: '2026-12-14T14:00:00Z' }, now).text).toBe('Chưa làm, đã hết hạn')
  })
})

describe('the actions log in words', () => {
  it('grades, hand-ins, changes, deleted words, password', () => {
    expect(describeActivity(record.activity[0])).toBe('Viết 2 câu, buổi 10/12/2026: 7 → 9 điểm · “Tốt”')
    expect(describeActivity({ action: 'submission.grade', details: { from: null, to: { score: 8.5, comment: '' } } })).toBe('Bài: 8,5 điểm')
    expect(describeActivity({ action: 'submission.handIn', details: { title: '', date: '2026-12-10', again: true, photoCount: 2, late: true } })).toBe('Nộp lại buổi 10/12/2026 · 2 ảnh · MUỘN')
    expect(describeActivity({ action: 'assignment.update', details: { title: 'Bài 3', date: '2026-12-10', changes: { dueAt: { from: '2026-12-11T14:00:00.000Z', to: '2026-12-12T14:00:00.000Z' } } } }))
      .toBe('Bài 3, buổi 10/12/2026 · hạn nộp: 11/12/2026 21:00 → 12/12/2026 21:00')
    expect(describeActivity({ action: 'vocab.delete', details: { word: 'kite', meaning: 'con diều', date: '2026-12-10', scope: 'student' } })).toBe('"kite" (con diều) · buổi 10/12/2026 · sổ riêng của em')
    expect(describeActivity({ action: 'class.update', details: { changes: { leaderboardOn: { from: true, to: false } } } })).toBe('bảng thi đua: có → không')
    expect(describeActivity({ action: 'class.resetPassword', details: {} })).toBe('')
    expect(describeActivity({ action: 'family.signUp', details: { ownLogin: false } })).toBe('Thẻ đăng nhập (quét thẻ + chọn con vật)')
    expect(describeActivity({ action: 'family.signUp', details: { ownLogin: true } })).toMatch(/mật khẩu riêng/)
  })
})

describe('Excel file', () => {
  const sheets = recordSheets(record, answers, vn('2026-12-15T21:00:00'))
  const sheet = (name: string) => sheets.find((s) => s.name === name)!.rows
  it('ten sheets, names fit Excel (≤ 31 characters)', () => {
    expect(sheets.map((s) => s.name)).toEqual(['Tổng quan', 'Buổi học', 'Từng câu trả lời', 'Bài tập', 'Bài kiểm tra', 'Từ em tự soạn', 'Nhật ký', 'Từng tuần', 'Lời hứa của em', 'Bài tự nộp'])
    for (const s of sheets) expect(s.name.length).toBeLessThanOrEqual(31)
    for (const s of sheets) expect(s.widths.length).toBeGreaterThanOrEqual(Math.max(...s.rows.map((r) => r.length)))
  })
  it('overview has the same numbers as the page', () => {
    const rows = sheet('Tổng quan')
    expect(rows).toContainEqual(['Học sinh', 'Lê Minh Đức'])
    expect(rows).toContainEqual(['Tỉ lệ đúng', '33%'])
    expect(rows).toContainEqual(['Hay học lúc', '19–20 giờ'])
    expect(rows).toContainEqual(['Xuất lúc', '15/12/2026 21:00'])
  })
  it('one row per session and per answer, with what the student gave', () => {
    expect(sheet('Buổi học')[1]).toEqual(['15/12/2026', '19:42–19:48', 0.3, 3, 1, 2, '33%', '📖 3 câu', 'apple (aple) ×2'])
    expect(sheet('Từng câu trả lời').slice(1)).toEqual([
      ['15/12/2026', '19:42', 'Học & ôn', 'Gõ từ', 'apple', 'quả táo', 'aple', '', 'Sai', 6, '10/12/2026', 'Có'],
      ['15/12/2026', '19:43', 'Xếp loại từ', 'Xếp loại từ', 'run', '', 'Danh từ', 'Động từ', 'Sai', 3, '10/12/2026', 'Giờ máy chủ nhận'],
    ])
  })
  it('homework keeps every hand-in and the grade it replaced', () => {
    const row = sheet('Bài tập')[1]
    expect(row.slice(0, 7)).toEqual(['10/12/2026', 'Viết 2 câu', '', '11/12/2026 21:00', 'Xong, muộn', '12/12/2026 08:00', 2])
    expect(row[7]).toBe('12/12/2026 08:00: I has a dog. | 12/12/2026 09:00: I have a dog.')
    expect(row.slice(8)).toEqual([9, 'Tốt', '13/12/2026 09:00', '7 (12/12/2026 10:00) “Sai has”'])
  })
  it('notebook and log', () => {
    expect(sheet('Từ em tự soạn')[1]).toEqual(['10/12/2026 19:00', 'kite', 'con diều', '10/12/2026', 'Dò bài chưa thuộc'])
    expect(sheet('Nhật ký')[1]).toEqual(['13/12/2026 09:00', 'Cô Lan (cô)', 'Chấm bài', 'Viết 2 câu, buổi 10/12/2026: 7 → 9 điểm · “Tốt”'])
  })
  it('file name without accents', () => {
    expect(recordFileName(record)).toBe('Ho-so-Le-Minh-Duc-2026-12-09_2026-12-15.xlsx')
  })
})

describe('timed tests in the record file', () => {
  it('one line per test, then every answer (blank = bỏ trống)', () => {
    const rows = recordSheets(record, answers, vn('2026-12-15T21:00:00')).find((s) => s.name === 'Bài kiểm tra')!.rows
    expect(rows[1]).toEqual(['Tuần 2', '14/12/2026 19:00 → 14/12/2026 20:00', '2 câu · 5 phút', 'Đã nộp', 5, '1/2', '14/12/2026 19:01', '14/12/2026 19:03', 120])
    expect(rows[4]).toEqual(['Tuần 2', 1, 'Gõ từ theo nghĩa', 'quả táo', 'aple', 'apple', 'Sai', '14/12/2026 19:02', 60])
    expect(rows[5].slice(4, 7)).toEqual(['(bỏ trống)', 'kite', 'Bỏ trống'])
  })
})

describe('timed tests in the log', () => {
  it('says what happened in words', () => {
    expect(describeActivity({ action: 'test.finish', details: { title: 'Tuần 2', correct: 7, total: 10, score: 7 } })).toBe('"Tuần 2" · đúng 7/10 · 7/10')
    expect(describeActivity({ action: 'test.start', details: { title: 'Tuần 2', questions: 10, deadline: '2026-12-14T03:10:00.000Z' } })).toMatch(/^"Tuần 2" · 10 câu · hết giờ lúc \d\d\/12\/2026 \d\d:10$/)
    expect(describeActivity({ action: 'test.update', details: { title: 'Mới', changes: { title: { from: 'Cũ', to: 'Mới' }, dates: { from: [], to: ['2026-12-13'] } } } }))
      .toBe('"Mới" · tên bài: Cũ → Mới · buổi: tất cả từ của lớp → 13/12/2026')
  })
})
