/** Lesson-day helpers. A lesson day is a local calendar date "YYYY-MM-DD". */

/** Local date (NOT toISOString — that is UTC: 0:00–6:59 in Vietnam would give yesterday). */
export function localISODate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function todayISO(now = new Date()): string {
  return localISODate(now)
}

function parse(date: string): Date {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(y, m - 1, d)
}

const WEEKDAY_SHORT = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7']
const WEEKDAY_LONG = ['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy']

/** "T5 · 28/11" (chip) */
export function shortDayLabel(date: string): string {
  const d = parse(date)
  return `${WEEKDAY_SHORT[d.getDay()]} · ${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`
}

/** "Thứ Năm, 28/11/2026" (heading) */
export function longDayLabel(date: string): string {
  const d = parse(date)
  return `${WEEKDAY_LONG[d.getDay()]}, ${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`
}

/** "Hôm nay" / "Hôm qua" / "Ngày mai" / null — relative to `today`. */
export function relativeDayLabel(date: string, today: string): string | null {
  const diff = Math.round((parse(date).getTime() - parse(today).getTime()) / 86_400_000)
  return diff === 0 ? 'Hôm nay' : diff === -1 ? 'Hôm qua' : diff === 1 ? 'Ngày mai' : null
}

export interface DaySummary { date: string; classCount: number; notebookCount: number; studentCount: number }

/**
 * Days to show as chips: every day that has words, plus `selected` and today even
 * when empty (so you can start a new day), newest first, no duplicates.
 */
export function dayChips(days: DaySummary[], selected: string, today: string): DaySummary[] {
  const byDate = new Map(days.map((d) => [d.date, d]))
  for (const extra of [selected, today]) {
    if (!byDate.has(extra)) byDate.set(extra, { date: extra, classCount: 0, notebookCount: 0, studentCount: 0 })
  }
  return [...byDate.values()].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
}

/** Which day to open first: today if it has words, else the newest day with words, else today. */
export function initialDay(days: DaySummary[], today: string): string {
  if (days.some((d) => d.date === today)) return today
  return days[0]?.date ?? today
}
