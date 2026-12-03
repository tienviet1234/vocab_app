/** Display helpers for the teacher monitoring screen (pure, tested). */
import { INACTIVE_DAYS } from '../../server/src/utils/monitoringRules'

export { INACTIVE_DAYS }

/** "Hôm nay" / "Hôm qua" / "5 ngày trước" / "Chưa học lần nào". */
export function lastStudiedLabel(daysSince: number | null): string {
  if (daysSince === null) return 'Chưa học lần nào'
  if (daysSince <= 0) return 'Hôm nay'
  if (daysSince === 1) return 'Hôm qua'
  return `${daysSince} ngày trước`
}

/** Why a student is on the "cần nhắc" list. */
export function nudgeReason(daysSince: number | null): string {
  return daysSince === null ? 'Chưa học lần nào' : `${daysSince} ngày chưa ôn`
}

export function percent(x: number | null): string {
  return x === null ? '—' : `${Math.round(x * 100)}%`
}

/** Students needing a nudge first (never studied, then longest gap), then by name. */
export function nudgeOrder<T extends { name: string; daysSinceStudy: number | null; needsNudge: boolean }>(rows: T[]): T[] {
  return rows
    .filter((r) => r.needsNudge)
    .sort((a, b) => (b.daysSinceStudy ?? Infinity) - (a.daysSinceStudy ?? Infinity) || a.name.localeCompare(b.name, 'vi'))
}
