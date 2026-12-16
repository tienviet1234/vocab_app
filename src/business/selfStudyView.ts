/**
 * Words and rows of "Em tự học" (đợt 13 bước 5): what the student, the teacher, the record and
 * the Excel file say about goals and self-made hand-ins. Pure — the rules are promiseRules.ts.
 */
import { goalEnd, isCancelled, type DayMark } from '../../server/src/utils/promiseRules'
import type { Goal, SelfWork } from '@/lib/selfStudyService'

const dm = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`
const gap = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000)

export const MARK_SAID: Record<DayMark, string> = { kept: 'giữ lời', missed: 'chưa làm được', today: 'hôm nay, chưa xong', future: 'chưa tới' }

/** "hôm nay" / "còn 3 ngày" — until `day` (counting it). */
export const untilText = (day: string, today: string) => (day <= today ? 'hôm nay là hạn' : `còn ${gap(today, day)} ngày`)

/** Where a goal stands now, count first. `good`: kept so far today / done. */
export function goalStatus(g: Goal, today: string): { text: string; good: boolean } {
  if (g.state === 'cancelled') return { text: 'Đã hủy ngay trong ngày đặt, không tính', good: false }
  if (g.kind === 'listenDay') {
    const p = g.progress ?? { done: 0, total: 0, doneOn: null }
    if (!p.total) return { text: 'Từ của buổi này không còn, không tính', good: false }
    if (g.kept) return { text: `Đã nghe & gõ đủ ${p.total}/${p.total} từ, giữ lời!`, good: true }
    if (g.settled) return { text: p.doneOn ? `Đủ ${p.total}/${p.total} từ nhưng sau ngày hẹn (${dm(p.doneOn)})` : `Mới được ${p.done}/${p.total} từ khi hết hẹn`, good: false }
    return { text: `Đã đúng ${p.done}/${p.total} từ, ${untilText(goalEnd(g), today)}`, good: false }
  }
  if (g.state === 'running') {
    if (g.from > today) return { text: `Bắt đầu từ ${dm(g.from)}`, good: false }
    const now = g.days.find((d) => d.day === today)
    const count = `Hôm nay: ${now?.count ?? 0}/${g.perDay} từ`
    return now?.mark === 'kept' ? { text: `${count}, giữ lời rồi!`, good: true } : { text: `${count}, còn ${g.perDay! - (now?.count ?? 0)} từ nữa`, good: false }
  }
  return { text: `Giữ lời ${g.kept}/${g.settled} ngày`, good: g.settled > 0 && g.kept === g.settled }
}

/** Where a tap takes the student to keep the promise; null when there is nothing left to do today. */
export function goalAction(g: Goal, classId: string, today: string): { label: string; to: string } | null {
  if (g.state !== 'running' || g.from > today) return null
  if (g.kind === 'listenDay') return { label: 'Nghe & gõ', to: `/app/classes/${classId}/study?date=${g.lessonDate}&listen=1` }
  return g.days.find((d) => d.day === today)?.mark === 'kept' ? null : { label: 'Ôn ngay', to: `/app/classes/${classId}/study` }
}

/** Asked before stopping: what happens to today and the days after. */
export function stopQuestion(g: Goal, today: string): string {
  return isCancelled({ ...g, stoppedOn: today })
    ? `Hủy lời hứa "${g.name}"? Em mới đặt nên hủy được, không bị tính gì cả.`
    : `Dừng lời hứa "${g.name}"? Hôm nay vẫn tính, từ ngày mai thì không tính nữa. Những ngày đã qua vẫn giữ nguyên.`
}

/** Running first (ending soonest first), then the ones that ended in the last `days` days. */
export function goalsToShow(goals: readonly Goal[], today: string, days: number): Goal[] {
  const running = goals.filter((g) => g.state === 'running').sort((a, b) => a.to.localeCompare(b.to))
  const ended = goals.filter((g) => g.state === 'ended' && gap(g.days.at(-1)?.day ?? goalEnd(g), today) <= days)
  return [...running, ...ended]
}

/** Teacher's card: "2 bài em tự nộp chưa xem" / "3 em đang có lời hứa". */
export const waitingText = (n: number) => (n ? `${n} bài em tự nộp chưa xem` : '')

const scoreText = (s: number) => String(s).replace('.', ',')
/** "Cô chưa xem" / "👀 Cô đã xem" / "✅ 9 điểm". */
export const reviewText = (w: Pick<SelfWork, 'score' | 'reviewedAt'>) =>
  !w.reviewedAt ? '⏳ Cô chưa xem' : w.score === null ? '👀 Cô đã xem' : `✅ ${scoreText(w.score)} điểm`

// ─── Record + Excel ──────────────────────────────────────────────────────────

export interface RecordSelfWork {
  id: string
  title: string
  text: string
  photos: number
  submittedAt: string
  photosDeletedAt: string | null
  score: number | null
  comment: string
  reviewedAt: string | null
  reviewHistory: { score: number | null; comment: string; reviewedAt: string }[]
}

type Row = (string | number)[]
export function goalSheetRows(goals: readonly Goal[], today: string, at: (v: string) => string): Row[] {
  return [
    ['Đặt lúc', 'Lời hứa', 'Thời gian', 'Tình trạng', 'Giữ lời (ngày)', 'Đã qua (ngày)', 'Từng ngày', 'Dừng ngày'],
    ...goals.map((g) => [
      at(g.createdAt), g.name, g.when, g.state === 'running' ? `Đang làm. ${goalStatus(g, today).text}` : goalStatus(g, today).text, g.kept, g.settled,
      g.days.filter((d) => d.mark !== 'future').map((d) => `${dm(d.day)}: ${g.kind === 'dailyWords' ? `${d.count}/${g.perDay} từ, ` : ''}${MARK_SAID[d.mark]}`).join(' | '),
      g.stoppedOn ? dm(g.stoppedOn) : '',
    ]),
  ]
}
export function selfWorkSheetRows(works: readonly RecordSelfWork[], at: (v: string) => string): Row[] {
  const one = (r: { score: number | null; comment: string }) => [r.score === null ? 'chỉ xem' : `${scoreText(r.score)} điểm`, r.comment && `“${r.comment}”`].filter(Boolean).join(' ')
  return [
    ['Nộp lúc', 'Tên bài', 'Bài viết', 'Số ảnh', 'Cô xem lúc', 'Điểm', 'Nhận xét', 'Điểm / nhận xét trước khi sửa'],
    ...works.map((w) => [
      at(w.submittedAt), w.title, w.text, w.photos, w.reviewedAt ? at(w.reviewedAt) : 'Chưa xem', w.score ?? '', w.comment,
      w.reviewHistory.map((h) => `${one(h)} (${at(h.reviewedAt)})`).join(' | '),
    ]),
  ]
}
