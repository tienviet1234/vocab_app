/**
 * Loads one student's evidence in one class (đợt 13 bước 2): answers (ReviewLog), sorting
 * answers (PosSortLog) and speed rounds, as `RecordEvent`s for utils/recordRules.ts, and as
 * one row per answer for the teacher's detail view and the Excel file.
 *
 * Time of an answer = when the student gave it (`answeredAt`, device clock checked by
 * evidenceRules.clientAnsweredAt) or, without it, when the server got it. The server gets an
 * answer at most ANSWERED_AT_MAX_PAST_DAYS after it was given, so a period is read by
 * `createdAt` from its start up to that many days after its end, then filtered by real time.
 */
import { Types } from 'mongoose'
import { ReviewLog } from '../models/Study.js'
import { PosSortLog } from '../models/PosSort.js'
import { SpeedRound } from '../models/SpeedRound.js'
import { VocabWord } from '../models/VocabWord.js'
import { ANSWERED_AT_MAX_PAST_DAYS } from '../utils/evidenceRules.js'
import { MODE_LABEL, type ActivityKind, type RecordEvent } from '../utils/recordRules.js'
import { POS_INFO, type PosCode } from '../utils/dictionaryRules.js'

const DAY = 86400_000

/** One answer, as shown to the teacher (and in the Excel file). */
export interface AnswerRow {
  at: number
  kind: ActivityKind
  mode: string
  modeLabel: string
  word: string
  meaning: string
  /** What the student typed / picked ('' = not kept: "Em không nhớ", self-grade, or before 13/12). */
  given: string
  /** Sorting: the right boxes; otherwise ''. */
  expected: string
  correct: boolean
  seconds: number
  lessonDate: string
  /** False when the time is the server's receive time (sent before 13/12 or a wrong device clock). */
  exactTime: boolean
}

const posLabel = (code: string) => POS_INFO[code as PosCode]?.label ?? code

type Raw = Awaited<ReturnType<typeof loadRaw>>

async function loadRaw(classId: string, studentId: string, fromMs: number, toMs: number) {
  const cid = new Types.ObjectId(classId)
  const sid = new Types.ObjectId(studentId)
  const received = { $gte: new Date(fromMs), $lt: new Date(toMs + ANSWERED_AT_MAX_PAST_DAYS * DAY) }
  const [reviews, sorts, rounds] = await Promise.all([
    ReviewLog.find({ classId: cid, studentId: sid, createdAt: received }, 'wordId word meaning given mode correct msSpent lessonDate answeredAt createdAt').lean(),
    PosSortLog.find({ classId: cid, studentId: sid, createdAt: received }, 'word chosen expected correct msSpent lessonDate answeredAt createdAt').lean(),
    SpeedRound.find({ classId: cid, studentId: sid, createdAt: received }, 'items answered correct msPlayed playedAt createdAt').lean(),
  ])
  // Answers saved before 13/12 have no copy of the word: the word as it is now (if still there).
  const missing = [...new Set(reviews.filter((r) => !r.word).map((r) => String(r.wordId)))]
  const current = new Map(missing.length ? (await VocabWord.find({ _id: { $in: missing } }, 'word meaning').lean()).map((w) => [String(w._id), w]) : [])
  const inPeriod = (at: number) => at >= fromMs && at < toMs
  return { reviews, sorts, rounds, current, inPeriod }
}

const secs = (ms: number | undefined) => Math.round((ms ?? 0) / 100) / 10
const roundEnd = (g: Raw['rounds'][number]) => (g.playedAt ? g.playedAt.getTime() + (g.msPlayed ?? 0) : g.createdAt.getTime())

function reviewRow(r: Raw['reviews'][number], current: Raw['current']): AnswerRow {
  const cur = r.word ? null : current.get(String(r.wordId))
  return {
    at: (r.answeredAt ?? r.createdAt).getTime(), kind: 'study', mode: r.mode, modeLabel: MODE_LABEL[r.mode] ?? r.mode,
    word: r.word || cur?.word || '(từ đã xóa)', meaning: r.word ? r.meaning ?? '' : cur?.meaning ?? '',
    given: r.given ?? '', expected: '', correct: r.correct, seconds: secs(r.msSpent), lessonDate: r.lessonDate, exactTime: !!r.answeredAt,
  }
}
function sortRow(s: Raw['sorts'][number]): AnswerRow {
  return {
    at: (s.answeredAt ?? s.createdAt).getTime(), kind: 'sort', mode: 'sort', modeLabel: MODE_LABEL.sort,
    word: s.word, meaning: '', given: posLabel(s.chosen), expected: (s.expected ?? []).map(posLabel).join(' / '),
    correct: s.correct, seconds: secs(s.msSpent), lessonDate: s.lessonDate, exactTime: !!s.answeredAt,
  }
}
function roundRows(g: Raw['rounds'][number]): AnswerRow[] {
  const end = roundEnd(g)
  const items = g.items ?? []
  const base = { kind: 'speed' as const, mode: 'speed', modeLabel: MODE_LABEL.speed, expected: '', lessonDate: '', exactTime: !!g.playedAt }
  // Rounds saved before 13/12 kept only the totals: one row says so.
  if (!items.length) {
    return [{ ...base, at: end, word: `(${g.correct}/${g.answered} câu đúng — chi tiết từng câu chỉ có từ 13/12)`, meaning: '', given: '', correct: g.answered > 0 && g.correct === g.answered, seconds: secs(g.msPlayed) }]
  }
  const step = (g.msPlayed ?? 0) / items.length
  return items.map((it, i) => ({ ...base, at: Math.round(end - (items.length - 1 - i) * step), word: it.word, meaning: it.meaning, given: it.picked, correct: it.correct, seconds: secs(step) }))
}

/** Every answer of the student in the class with a time in [fromMs, toMs), oldest first. */
export async function loadAnswerRows(classId: string, studentId: string, fromMs: number, toMs: number): Promise<AnswerRow[]> {
  const raw = await loadRaw(classId, studentId, fromMs, toMs)
  const rows = [...raw.reviews.map((r) => reviewRow(r, raw.current)), ...raw.sorts.map(sortRow), ...raw.rounds.flatMap(roundRows)]
  return rows.filter((r) => raw.inPeriod(r.at)).sort((a, b) => a.at - b.at)
}

/** The same answers as events for recordRules.ts: one per answer, one per speed round. */
export async function loadRecordEvents(classId: string, studentId: string, fromMs: number, toMs: number): Promise<RecordEvent[]> {
  const raw = await loadRaw(classId, studentId, fromMs, toMs)
  const one = (r: AnswerRow): RecordEvent => ({
    kind: r.kind, at: r.at, ms: r.seconds * 1000, answers: 1, correct: r.correct ? 1 : 0,
    wrong: r.correct ? [] : [{ word: r.word, given: r.given }], lessonDate: r.lessonDate || undefined,
  })
  const events: RecordEvent[] = [...raw.reviews.map((r) => one(reviewRow(r, raw.current))), ...raw.sorts.map((s) => one(sortRow(s)))]
  for (const g of raw.rounds) {
    events.push({
      kind: 'speed', at: roundEnd(g), ms: g.msPlayed ?? 0, answers: g.answered, correct: g.correct,
      wrong: (g.items ?? []).filter((i) => !i.correct).map((i) => ({ word: i.word, given: i.picked })),
    })
  }
  return events.filter((e) => raw.inPeriod(e.at)).sort((a, b) => a.at - b.at)
}
