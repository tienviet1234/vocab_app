import { describe, expect, it } from 'vitest'
import {
  actionFor, boardColumns, boardLabels, cellView, columnCounts, pieceName, followUpBadge, followUpLine, dueCard, fromLocalInput, partsSummary, progressText, taskText, timeAndDay, toLocalInput,
  unitStatusFrom, unitsOfPieces,
} from './homeworkView'
import type { HomeworkKind, HomeworkStatus } from '../../server/src/utils/homeworkRules'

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

describe('"bài nhiều phần" — one assignment in several parts', () => {
  const DUE = '2026-12-12T14:00:00Z'
  const piece = (id: string, kind: HomeworkKind, setId: string | null = null, title = '', setTitle = '') =>
    ({ id, kind, title, date: '2026-12-11', dueAt: DUE, setId, setTitle })
  const pieces = [
    piece('p1', 'photo'),
    piece('s1', 'learnDay', 'S'), piece('s2', 'listenDay', 'S'), piece('s3', 'photo', 'S', 'Bài 3'),
    piece('p2', 'photo'),
    piece('t1', 'speed', 'T', '', 'Ôn Unit 3'), piece('t2', 'sentences', 'T'),
  ]
  const done: HomeworkStatus = { state: 'done', late: false, at: 1, score: null }
  const waiting: HomeworkStatus = { state: 'waiting', late: false, at: 2, score: null }
  const missing: HomeworkStatus = { state: 'missing', late: false, at: null, score: null }

  it('a set is one unit named by the set (default "Bài tập buổi dd/mm"); its handed-in part is known', () => {
    const units = unitsOfPieces(pieces)
    expect(units.map((u) => [u.id, u.name, u.parts.length, u.handIn?.id ?? null])).toEqual([
      ['p1', 'Chụp vở bài tập', 1, 'p1'], ['S', 'Bài tập buổi 11/12', 3, 's3'], ['p2', 'Chụp vở bài tập', 1, 'p2'], ['T', 'Ôn Unit 3', 2, 't2'],
    ])
  })
  it('board: one column per set (🎒, its name); lone photos still numbered among themselves', () => {
    expect(boardColumns(pieces).map((c) => `${c.emoji} ${c.label} [${c.kind}]`)).toEqual([
      '📷 Ảnh vở 1 [photo]', '🎒 Bài tập buổi 11/12 [set]', '📷 Ảnh vở 2 [photo]', '🎒 Ôn Unit 3 [set]',
    ])
  })
  it('class counts and cells of a set come from its parts', () => {
    const cells: Record<string, Record<string, HomeworkStatus>> = {
      s1: { an: done, binh: done }, s2: { an: done, binh: missing }, s3: { an: waiting, binh: done },
    }
    const set = boardColumns(pieces)[1]
    expect(columnCounts(set, ['an', 'binh'], (p, s) => cells[p]?.[s])).toEqual({ students: 2, handedIn: 1, waiting: 1, late: 0 })
    const binh = unitStatusFrom(set, (p) => cells[p.id]?.binh)!
    expect(cellView(binh, 'set', false)).toEqual({ icon: '⬜', text: '2/3 phần', tone: 'missing' })
    expect(cellView(binh, 'set', true, true)).toEqual({ icon: '⬜', text: 'Chưa xong', tone: 'missing' })
    expect(cellView({ ...done, score: 9, done: 3, total: 3 }, 'set', false)).toEqual({ icon: '✅', text: '9 điểm', tone: 'done' })
    expect(cellView({ ...done, done: 3, total: 3 }, 'set', false)).toEqual({ icon: '✅', text: 'Đúng hạn', tone: 'done' })
    expect(partsSummary(set.parts, set.parts.map((p) => cells[p.id]?.binh))).toBe('Học từ ✅ · Nghe ⬜ · Bài 3 ✅')
    expect(unitStatusFrom(set, (p) => cells[p.id]?.chi)).toBeUndefined()
  })
  it('progress and the "Cần nhắc" line count a set once, by its name', () => {
    expect(progressText('set', { done: 1, total: 3 })).toBe('1/3 phần')
    expect(followUpLine({ overdue: [{ id: 'S', kind: 'learnDay', date: '2026-12-11', dueAt: DUE, set: 'Ôn Unit 3' }], late: 0 })).toBe('Chưa làm: 🎒 Ôn Unit 3 (T6 · 11/12)')
  })
  it('the due card counts a set as one bài', () => {
    const units = unitsOfPieces(pieces)
    expect(dueCard(units, new Date('2026-12-11T10:00:00Z'))!.text).toMatch(/^📌 Còn 4 bài/)
  })
})
