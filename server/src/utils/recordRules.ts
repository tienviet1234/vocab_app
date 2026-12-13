/**
 * "Hồ sơ học tập" of one student (đợt 13 bước 2, owner 13/12): every answer, round and hand-in
 * turned into study sessions, minutes per day, and a weekday × hour map of when the student
 * studies. Pure, shared with the app (no package imports): the teacher's page, the Excel file
 * and the parents' "🕒 Nhật ký học" all use these functions, so they never disagree.
 */
import { CENTER_TIME_ZONE } from './srsRules.js'

/** A quiet gap longer than this starts a new session. */
export const SESSION_GAP_MINUTES = 10
/** Periods the teacher can pick (days, ending today) — 180 = everything kept (evidenceRules). */
export const RECORD_PERIODS = [7, 14, 30, 90, 180] as const
export type RecordPeriod = (typeof RECORD_PERIODS)[number]
export const isRecordPeriod = (n: unknown): n is RecordPeriod => RECORD_PERIODS.some((p) => p === n)

export type ActivityKind = 'study' | 'sort' | 'speed'
export const ACTIVITY_INFO: Record<ActivityKind, { emoji: string; label: string }> = {
  study: { emoji: '📖', label: 'Học & ôn' },
  sort: { emoji: '🧩', label: 'Xếp loại từ' },
  speed: { emoji: '⚡', label: 'Ôn nhanh 60 giây' },
}

/** How each question was asked, for the teacher (and the Excel file). */
export const MODE_LABEL: Record<string, string> = {
  meaningToWord: 'Nhìn nghĩa chọn từ',
  wordToMeaning: 'Chọn nghĩa của từ',
  typing: 'Gõ từ',
  selfGrade: 'Tự chấm (nhớ / chưa nhớ)',
  listenChoose: 'Nghe chọn nghĩa',
  listenType: 'Nghe & gõ',
  pictureChoose: 'Nhìn hình chọn từ',
  sort: 'Xếp loại từ',
  speed: 'Ôn nhanh 60 giây',
}

/**
 * One thing the student did: an answer (study / sort) or a whole speed round.
 * `at` = when it was given (device time when trusted, else when the server got it).
 */
export interface RecordEvent {
  kind: ActivityKind
  at: number
  /** Time spent on it (a round: its playing time). */
  ms: number
  /** Answers in it (1 for an answer; a round: its answers). */
  answers: number
  correct: number
  /** Words answered wrong in it (a round may have several). */
  wrong: { word: string; given: string }[]
  lessonDate?: string
}

export interface StudySession {
  start: number
  end: number
  /** Sum of the time spent on each answer / round (same sum as the monitoring screen). */
  minutes: number
  answers: number
  correct: number
  byKind: Record<ActivityKind, number>
  /** Words answered wrong, each once, with what the student gave the first time. */
  wrongWords: { word: string; given: string; times: number }[]
  lessonDates: string[]
}

const r1 = (n: number) => Math.round(n * 10) / 10

/** Events in time order → sessions (a quiet gap > SESSION_GAP_MINUTES starts a new one). */
export function groupSessions(events: readonly RecordEvent[], gapMinutes = SESSION_GAP_MINUTES): StudySession[] {
  const sorted = [...events].sort((a, b) => a.at - b.at)
  const out: StudySession[] = []
  let cur: (StudySession & { ms: number; wrongMap: Map<string, { word: string; given: string; times: number }>; dates: Set<string> }) | null = null
  for (const e of sorted) {
    const start = e.at - Math.max(0, e.ms)
    if (!cur || start - cur.end > gapMinutes * 60_000) {
      if (cur) out.push(finish(cur))
      cur = { start, end: e.at, minutes: 0, ms: 0, answers: 0, correct: 0, byKind: { study: 0, sort: 0, speed: 0 }, wrongWords: [], lessonDates: [], wrongMap: new Map(), dates: new Set() }
    }
    cur.start = Math.min(cur.start, start)
    cur.end = Math.max(cur.end, e.at)
    cur.ms += Math.max(0, e.ms)
    cur.answers += e.answers
    cur.correct += e.correct
    cur.byKind[e.kind] += e.kind === 'speed' ? 1 : e.answers
    if (e.lessonDate) cur.dates.add(e.lessonDate)
    for (const w of e.wrong) {
      const key = w.word.trim().toLowerCase()
      const seen = cur.wrongMap.get(key)
      if (seen) seen.times += 1
      else cur.wrongMap.set(key, { word: w.word, given: w.given, times: 1 })
    }
  }
  if (cur) out.push(finish(cur))
  return out
  function finish(s: NonNullable<typeof cur>): StudySession {
    return {
      start: s.start, end: s.end, minutes: r1(s.ms / 60_000), answers: s.answers, correct: s.correct, byKind: s.byKind,
      wrongWords: [...s.wrongMap.values()], lessonDates: [...s.dates].sort(),
    }
  }
}

const zoneParts = (() => {
  let fmt: Intl.DateTimeFormat | null = null
  return (ms: number) => {
    fmt ??= new Intl.DateTimeFormat('en-US', { timeZone: CENTER_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short', hourCycle: 'h23' })
    const p = Object.fromEntries(fmt.formatToParts(new Date(ms)).map((x) => [x.type, x.value]))
    return { day: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) % 24, minute: Number(p.minute), weekday: WEEKDAYS_EN.indexOf(p.weekday) }
  }
})()
const WEEKDAYS_EN = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
/** Monday first, as Vietnamese calendars. */
export const WEEKDAY_LABELS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN']

/** Day (YYYY-MM-DD), hour, minute and weekday (0 = Monday) in the center's time zone. */
export function inCenterZone(ms: number) {
  return zoneParts(ms)
}

/** "19:42" in the center's time zone. */
export function clockLabel(ms: number): string {
  const { hour, minute } = zoneParts(ms)
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
}

/** Minutes and answers per day (center time), every day of the period present (0 when none). */
export function minutesByDay(events: readonly RecordEvent[], days: readonly string[]): { day: string; minutes: number; answers: number }[] {
  const map = new Map(days.map((d) => [d, { ms: 0, answers: 0 }]))
  for (const e of events) {
    const v = map.get(zoneParts(e.at).day)
    if (!v) continue
    v.ms += Math.max(0, e.ms)
    v.answers += e.answers
  }
  return days.map((day) => ({ day, minutes: r1(map.get(day)!.ms / 60_000), answers: map.get(day)!.answers }))
}

/** Minutes studied in each weekday × hour cell (7 rows Monday→Sunday, 24 columns). */
export function weekHourMap(events: readonly RecordEvent[]): number[][] {
  const grid = Array.from({ length: 7 }, () => Array<number>(24).fill(0))
  for (const e of events) {
    const { weekday, hour } = zoneParts(e.at)
    if (weekday < 0) continue
    grid[weekday][hour] += Math.max(0, e.ms) / 60_000
  }
  return grid.map((row) => row.map(r1))
}

export interface RecordSummary {
  studyDays: number
  sessions: number
  minutes: number
  /** Minutes of "Học & ôn" only — the same number as the monitoring screen's "Phút". */
  studyMinutes: number
  answers: number
  correct: number
  accuracy: number | null
  longestSessionMinutes: number
  /** Hour of the day (0–23) with the most minutes; null when nothing. */
  usualHour: number | null
}

export function summarize(events: readonly RecordEvent[], sessions: readonly StudySession[]): RecordSummary {
  const days = new Set(events.map((e) => zoneParts(e.at).day))
  const answers = events.reduce((n, e) => n + e.answers, 0)
  const correct = events.reduce((n, e) => n + e.correct, 0)
  const byHour = Array<number>(24).fill(0)
  for (const e of events) byHour[zoneParts(e.at).hour] += Math.max(0, e.ms)
  const top = Math.max(...byHour)
  return {
    studyDays: days.size,
    sessions: sessions.length,
    minutes: r1(events.reduce((n, e) => n + Math.max(0, e.ms), 0) / 60_000),
    studyMinutes: r1(events.filter((e) => e.kind === 'study').reduce((n, e) => n + Math.max(0, e.ms), 0) / 60_000),
    answers,
    correct,
    accuracy: answers ? correct / answers : null,
    longestSessionMinutes: sessions.reduce((m, s) => Math.max(m, s.minutes), 0),
    usualHour: top > 0 ? byHour.indexOf(top) : null,
  }
}

/** The days of a period ending `today` (oldest first). */
export function periodDays(today: string, days: number): string[] {
  const [y, m, d] = today.split('-').map(Number)
  return Array.from({ length: days }, (_, i) => new Date(Date.UTC(y, m - 1, d - (days - 1 - i))).toISOString().slice(0, 10))
}

/** "19:42–19:48" — one session's time on its day. */
export const sessionTimeLabel = (s: Pick<StudySession, 'start' | 'end'>) => `${clockLabel(s.start)}–${clockLabel(s.end)}`
