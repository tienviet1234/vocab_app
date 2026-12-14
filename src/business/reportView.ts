/**
 * How the parents' "Phiếu tiến độ" reads (owner 12/12) — pure, unit tested
 * (reportView.test.ts). The rules (what may be sent, links) live in
 * server/src/utils/reportRules.ts.
 */
import type { CellTone } from './homeworkView'
import type { LinkState, ParentHomeworkState, ParentTestState, ReportData, ReportTestItem } from '../../server/src/utils/reportRules'

export const HW_STATE: Record<ParentHomeworkState, { icon: string; label: string; tone: CellTone }> = {
  onTime: { icon: '✅', label: 'Đúng hạn', tone: 'done' },
  late: { icon: '🕒', label: 'Nộp muộn', tone: 'late' },
  waiting: { icon: '✍️', label: 'Đã nộp, chờ cô chấm', tone: 'waiting' },
  missing: { icon: '⬜', label: 'Chưa làm', tone: 'overdue' },
  open: { icon: '⏳', label: 'Còn hạn', tone: 'missing' },
}

export const TEST_STATE: Record<ParentTestState, { icon: string; label: string; tone: CellTone }> = {
  done: { icon: '✅', label: 'Đã làm', tone: 'done' },
  timedOut: { icon: '⏰', label: 'Hết giờ, tự nộp', tone: 'late' },
  running: { icon: '✍️', label: 'Đang làm', tone: 'waiting' },
  open: { icon: '⏳', label: 'Chưa làm, bài còn mở', tone: 'missing' },
  missed: { icon: '⬜', label: 'Không làm', tone: 'overdue' },
}
/** "Đã làm 2/3 bài · điểm trung bình 7,5/10". */
export function testsSummary(items: readonly Pick<ReportTestItem, 'state' | 'score'>[]): string {
  const ended = items.filter((t) => t.state === 'done' || t.state === 'timedOut' || t.state === 'missed')
  const scores = items.map((t) => t.score).filter((x): x is number => x != null)
  if (!ended.length) return items.length ? `${items.length} bài đang mở` : 'Chưa có bài kiểm tra'
  const avg = scores.length ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10 : null
  return `Đã làm ${scores.length}/${ended.length} bài${avg != null ? ` · điểm trung bình ${String(avg).replace('.', ',')}/10` : ''}`
}

export const LINK_STATE: Record<LinkState, { label: string; tone: CellTone }> = {
  active: { label: 'Đang mở', tone: 'done' },
  expired: { label: 'Hết hạn', tone: 'missing' },
  revoked: { label: 'Đã thu hồi', tone: 'overdue' },
}

const dm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`
/** dd/mm of a moment, in Vietnam (UTC+7, no summer time; Intl writes "19-12" on some systems). */
export const dayMonthVN = (at: string | number | Date) => dm(new Date(new Date(at).getTime() + 7 * 3600_000).toISOString())

/** "7 ngày qua · 06/12 – 12/12" */
export const periodLabel = (p: ReportData['period']) => `${p.days} ngày qua · ${dm(p.from)} – ${dm(p.to)}`

/** The address the parent opens (a page of this app, outside the login). */
export const reportUrl = (origin: string, token: string) => `${origin.replace(/\/$/, '')}/phieu/${token}`

/** Text the teacher pastes into Zalo, ready to send. */
export function parentMessage(childName: string, url: string, expiresAt: string | number | Date): string {
  return `Phiếu tiến độ học từ vựng của bé ${childName}: ${url}\n(Đường link chỉ để phụ huynh xem, mở được đến hết ngày ${dayMonthVN(expiresAt)}. Xin đừng chia sẻ cho người khác ạ.)`
}

/** "3/4 bài đúng hạn" — pieces still open are not counted yet. */
export function homeworkSummary(c: Record<ParentHomeworkState, number>): { done: number; due: number; text: string } {
  const due = c.onTime + c.late + c.waiting + c.missing
  const done = c.onTime + c.late + c.waiting
  if (!due) return { done, due, text: c.open ? `${c.open} bài còn hạn` : 'Chưa có bài tập' }
  return { done, due, text: `Đã làm ${done}/${due} bài${c.late ? ` (${c.late} muộn)` : ''}` }
}

export const accuracyText = (a: number | null) => (a == null ? '—' : `${Math.round(a * 100)}%`)

/** Bar heights (0–1) of the ⭐ per day; an empty day still shows a stub. */
export function starBars(byDay: readonly { points: number }[]): number[] {
  const max = Math.max(0, ...byDay.map((d) => d.points))
  return byDay.map((d) => (max ? d.points / max : 0))
}

export function viewsText(views: number): string {
  return views ? `Phụ huynh đã mở ${views} lần` : 'Chưa mở'
}
