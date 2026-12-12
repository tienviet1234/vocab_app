import { describe, expect, it } from 'vitest'
import { actionFor, boardLabels, cellView, pieceName, followUpBadge, followUpLine, dueCard, fromLocalInput, progressText, taskText, timeAndDay, toLocalInput } from './homeworkView'

const now = new Date('2026-12-10T03:00:00Z') // 10:00 in Vietnam
const tonight = '2026-12-10T14:00:00.000Z'

describe('board cells', () => {
  it('teacher view: done, late, waiting, missing with progress, overdue', () => {
    expect(cellView({ state: 'done', late: false, score: null, done: 4, total: 4 }, 'learnDay', false)).toEqual({ icon: '✅', text: '4/4 từ', tone: 'done' })
    expect(cellView({ state: 'done', late: true, score: 8.5 }, 'photo', true)).toEqual({ icon: '🕒', text: 'Muộn · 8,5 điểm', tone: 'late' })
    expect(cellView({ state: 'waiting', late: false, score: null }, 'photo', false)).toEqual({ icon: '✍️', text: 'Chờ chấm', tone: 'waiting' })
    expect(cellView({ state: 'missing', late: false, score: null, done: 1, total: 4 }, 'learnDay', false)).toEqual({ icon: '⬜', text: '1/4 từ', tone: 'missing' })
    expect(cellView({ state: 'missing', late: false, score: null }, 'photo', true)).toEqual({ icon: '⬜', text: 'Chưa nộp', tone: 'overdue' })
  })
  it('TV: only ✅ / ⬜ — late and waiting count as handed in, never a score', () => {
    for (const s of [{ state: 'done' as const, late: true, score: 3 }, { state: 'waiting' as const, late: false, score: null }]) {
      expect(cellView(s, 'photo', true, true)).toEqual({ icon: '✅', text: 'Đã xong', tone: 'done' })
    }
    expect(cellView({ state: 'missing', late: false, score: null, done: 3, total: 4 }, 'learnDay', true, true)).toEqual({ icon: '⬜', text: 'Chưa xong', tone: 'missing' })
  })
  it('progress text per kind', () => {
    expect(progressText('speed', { done: 7, total: 10 })).toBe('7/10 câu')
    expect(progressText('sortDay', { done: 3, total: 5 })).toBe('3/5 từ')
    expect(progressText('photo', {})).toBe('')
  })
})

describe('student side', () => {
  it('"📌 Còn 2 bài, hạn tối nay 21:00" — earliest first; colour by urgency; overdue named', () => {
    expect(dueCard([], now)).toBeNull()
    expect(dueCard([{ dueAt: '2026-12-12T14:00:00Z' }, { dueAt: tonight }], now)).toEqual({ text: '📌 Còn 2 bài, hạn tối nay 21:00', urgency: 'soon', count: 2 })
    expect(dueCard([{ dueAt: '2026-12-12T14:00:00Z' }], now)?.urgency).toBe('later')
    expect(dueCard([{ dueAt: tonight }, { dueAt: '2026-12-08T14:00:00Z' }], now)).toEqual({ text: '📌 Còn 1 bài, hạn tối nay 21:00 · 1 bài quá hạn', urgency: 'overdue', count: 2 })
    expect(dueCard([{ dueAt: '2026-12-08T14:00:00Z' }], now)?.text).toBe('📌 1 bài đã quá hạn — nộp muộn vẫn được')
  })
  it('each kind sends the student to the right place', () => {
    expect(actionFor('learnDay', 'c', '2026-12-09', 'a').to).toBe('/app/classes/c/study?date=2026-12-09')
    expect(actionFor('listenDay', 'c', '2026-12-09', 'a').to).toBe('/app/classes/c/study?date=2026-12-09&listen=1')
    expect(actionFor('sortDay', 'c', '2026-12-09', 'a').to).toBe('/app/classes/c/sort?date=2026-12-09')
    expect(actionFor('speed', 'c', '2026-12-09', 'a').to).toBe('/app/classes/c/speed')
    expect(actionFor('photo', 'c', '2026-12-09', 'a').to).toBe('/app/classes/c/homework/a')
    expect(taskText('sortDay', 80)).toBe('Xếp đúng ít nhất 80% từ của buổi')
  })
  it('due time input round trip (device time)', () => {
    const iso = new Date(2026, 11, 10, 21, 0).toISOString()
    expect(toLocalInput(iso)).toBe('2026-12-10T21:00')
    expect(fromLocalInput('2026-12-10T21:00')).toBe(iso)
    expect(fromLocalInput('')).toBe('')
    expect(fromLocalInput('10/12/2026')).toBe('')
    expect(timeAndDay(new Date(2026, 11, 9, 0, 33).toISOString())).toBe('00:33 · 09/12')
  })
})

describe('follow-ups for the teacher', () => {
  const a = (kind: 'photo' | 'learnDay' | 'speed', date: string) => ({ id: `${kind}${date}`, kind, date, dueAt: '2026-12-09T14:00:00Z' })
  it('names up to 3 overdue pieces with their day, then "và N bài khác"; late count after', () => {
    expect(followUpLine({ overdue: [a('photo', '2026-12-07'), a('learnDay', '2026-12-08')], late: 0 })).toBe('Chưa làm: 📷 Ảnh vở (T2 · 07/12), 📚 Học từ (T3 · 08/12)')
    expect(followUpLine({ overdue: [a('photo', '2026-12-07'), a('learnDay', '2026-12-08'), a('speed', '2026-12-08'), a('photo', '2026-12-09')], late: 2 }))
      .toBe('Chưa làm: 📷 Ảnh vở (T2 · 07/12), 📚 Học từ (T3 · 08/12), ⚡ Ôn nhanh (T3 · 08/12) và 1 bài khác · nộp muộn 2 lần')
    expect(followUpLine({ overdue: [], late: 3 })).toBe('Nộp muộn 3 lần')
  })
  it('badge only when someone needs following up', () => {
    expect(followUpBadge(0)).toBeNull()
    expect(followUpBadge(2)).toBe('🔔 2 em cần nhắc bài tập')
  })
})

describe('several pieces of the same kind (giỏ bài)', () => {
  it('a piece is called by its own name, else by its kind', () => {
    expect(pieceName({ kind: 'photo', title: ' Bài 3 tr.12 ' })).toBe('Bài 3 tr.12')
    expect(pieceName({ kind: 'photo', title: '' })).toBe('Chụp vở bài tập')
  })
  it('board headers tell two workbook photos apart', () => {
    expect(boardLabels([{ kind: 'learnDay' }, { kind: 'photo', title: '' }, { kind: 'photo', title: '' }])).toEqual(['Học từ', 'Ảnh vở 1', 'Ảnh vở 2'])
    expect(boardLabels([{ kind: 'photo', title: 'Bài 3 tr.12' }, { kind: 'photo', title: 'Bài 5 tr.14' }])).toEqual(['Bài 3 tr.12', 'Bài 5 tr.14'])
  })
})
