/**
 * Weekly check (server/src/utils/weeklyRules.ts) as the teacher reads it: the badge, each number
 * beside last week's, the week picker and the record's "Từng tuần" sheet. Tested (weeklyView.test.ts).
 */
import { rightText, type SlipReason, type WeekStats } from '../../server/src/utils/weeklyRules'
import { percent } from './monitoringView'

export interface WeeklyRow {
  studentId: string
  name: string
  inClass: boolean
  stats: WeekStats
  prev: WeekStats | null
  reasons: SlipReason[]
  takenAt: string
}
export interface WeeklyChecks {
  week: string
  label: string
  weeks: { week: string; label: string; slipping: number }[]
  rows: WeeklyRow[]
}
/** One week of the student's record. */
export interface RecordWeek { week: string; label: string; stats: WeekStats; prev: WeekStats | null; reasons: SlipReason[]; takenAt: string }

/** "📉 2 em đang tụt" on the class card; nothing when nobody. */
export const slippingBadge = (n: number) => (n > 0 ? `📉 ${n} em đang tụt` : null)

/** "07/12–13/12 · 2 em tụt" in the week picker. */
export const weekOptionLabel = (w: { label: string; slipping: number }) => `${w.label} · ${w.slipping ? `${w.slipping} em tụt` : 'không em nào tụt'}`

const minutes = (m: number) => `${Math.round(m)} phút`

/** Each number of the week, with last week's beside it when there was one. */
export function weekCells(w: { stats: WeekStats; prev: WeekStats | null }): { studyDays: string; minutes: string; accuracy: string; mastered: string; owed: string } {
  const p = w.prev
  const was = (now: string, before: string | null) => (before === null ? now : `${now} (tuần trước ${before})`)
  return {
    studyDays: was(`${w.stats.studyDays}/${w.stats.daysCounted}`, p ? String(p.studyDays) : null),
    minutes: was(minutes(w.stats.minutes), p ? minutes(p.minutes) : null),
    accuracy: p ? `${rightText(w.stats)} · tuần trước ${rightText(p)}` : rightText(w.stats),
    mastered: w.stats.mastered === null ? '—' : was(String(w.stats.mastered), p && p.mastered !== null ? String(p.mastered) : null),
    owed: w.stats.owed ? `${w.stats.owed} bài` : '0',
  }
}

/** The record workbook's "Từng tuần" sheet. */
export function weeklySheetRows(weeks: readonly RecordWeek[]): (string | number)[][] {
  return [
    ['Tuần', 'Ngày có học', 'Tuần trước', 'Phút', 'Số câu đúng', 'Tổng số câu', 'Tỉ lệ đúng', 'Tuần trước', 'Từ đã thuộc', 'Nợ bài khi hết tuần', 'Đang tụt?', 'Lý do'],
    ...weeks.map((w) => [
      w.label, `${w.stats.studyDays}/${w.stats.daysCounted}`, w.prev ? w.prev.studyDays : '', w.stats.minutes, w.stats.correct, w.stats.answers,
      percent(w.stats.accuracy), w.prev ? rightText(w.prev) : '', w.stats.mastered ?? '', w.stats.owed,
      w.reasons.length ? 'Có' : 'Không', w.reasons.map((r) => r.text).join('; '),
    ]),
  ]
}
