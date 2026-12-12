/**
 * How homework is shown (phase 11) — pure, unit tested (homeworkView.test.ts). The rules
 * themselves (done / late / reminders) live in server/src/utils/homeworkRules.ts.
 */
import { columnLabels, dueLabel, urgencyOf, type HomeworkKind, type HomeworkStatus, type Urgency } from '../../server/src/utils/homeworkRules'
import { shortDayLabel } from './lessonDays'

export interface KindInfo {
  emoji: string
  /** Teacher's label when giving it. */
  label: string
  /** What the student reads. `{goal}` is replaced by the goal. */
  task: string
  /** Short header of the board column. */
  short: string
  auto: boolean
}

export const HOMEWORK_KIND_INFO: Record<HomeworkKind, KindInfo> = {
  learnDay: { emoji: '📚', label: 'Học hết từ của buổi', task: 'Trả lời đúng mọi từ của buổi ít nhất 1 lần', short: 'Học từ', auto: true },
  sortDay: { emoji: '🧩', label: 'Xếp loại từ của buổi', task: 'Xếp đúng ít nhất {goal}% từ của buổi', short: 'Xếp loại', auto: true },
  speed: { emoji: '⚡', label: 'Ôn nhanh 60 giây', task: 'Một lượt ôn nhanh đúng từ {goal} câu', short: 'Ôn nhanh', auto: true },
  listenDay: { emoji: '🎧', label: 'Nghe & gõ từ của buổi', task: 'Nghe và trả lời đúng mọi từ của buổi', short: 'Nghe', auto: true },
  photo: { emoji: '📷', label: 'Chụp vở bài tập', task: 'Chụp ảnh bài làm trong vở rồi nộp', short: 'Ảnh vở', auto: false },
  sentences: { emoji: '✍️', label: 'Viết câu trong app', task: 'Viết bài vào ô rồi nộp', short: 'Viết câu', auto: false },
}
export const HOMEWORK_KIND_ORDER: HomeworkKind[] = ['learnDay', 'listenDay', 'sortDay', 'speed', 'photo', 'sentences']

/** What one piece is called: its own name, else the kind's label. */
export const pieceName = (a: { kind: HomeworkKind; title?: string | null }) => a.title?.trim() || HOMEWORK_KIND_INFO[a.kind].label
/** Board / TV column headers of one day's pieces ("Ảnh vở 1", "Ảnh vở 2" when unnamed). */
export const boardLabels = (pieces: readonly { kind: HomeworkKind; title?: string | null }[]) => columnLabels(pieces, (k) => HOMEWORK_KIND_INFO[k].short)

export const taskText = (kind: HomeworkKind, goal: number | null) => HOMEWORK_KIND_INFO[kind].task.replace('{goal}', String(goal ?? ''))

/** Where the student goes to do it. */
export function actionFor(kind: HomeworkKind, classId: string, date: string, assignmentId: string): { to: string; label: string } {
  const base = `/app/classes/${classId}`
  switch (kind) {
    case 'learnDay': return { to: `${base}/study?date=${date}`, label: '▶ Học ngay' }
    case 'listenDay': return { to: `${base}/study?date=${date}&listen=1`, label: '🎧 Nghe ngay' }
    case 'sortDay': return { to: `${base}/sort?date=${date}`, label: '🧩 Xếp ngay' }
    case 'speed': return { to: `${base}/speed`, label: '⚡ Chơi ngay' }
    default: return { to: `${base}/homework/${assignmentId}`, label: kind === 'photo' ? '📷 Nộp ảnh' : '✍️ Viết bài' }
  }
}

export type CellTone = 'done' | 'late' | 'waiting' | 'missing' | 'overdue'
export interface CellView { icon: string; text: string; tone: CellTone }

/**
 * One cell of the results board. `tv`: only ✅ / ⬜ (owner's choice: no scores, nothing
 * that marks a child out on the classroom screen — late and waiting count as handed in).
 */
export function cellView(s: Pick<HomeworkStatus, 'state' | 'late' | 'score' | 'done' | 'total'>, kind: HomeworkKind, overdue: boolean, tv = false): CellView {
  if (tv) return s.state === 'missing' ? { icon: '⬜', text: 'Chưa xong', tone: 'missing' } : { icon: '✅', text: 'Đã xong', tone: 'done' }
  if (s.state === 'missing') {
    const progress = HOMEWORK_KIND_INFO[kind].auto && s.total ? progressText(kind, s) : ''
    return { icon: '⬜', text: progress || 'Chưa nộp', tone: overdue ? 'overdue' : 'missing' }
  }
  if (s.state === 'waiting') return { icon: '✍️', text: s.late ? 'Chờ chấm · muộn' : 'Chờ chấm', tone: 'waiting' }
  const score = s.score != null ? `${formatScore(s.score)} điểm` : progressText(kind, s)
  return s.late ? { icon: '🕒', text: score ? `Muộn · ${score}` : 'Nộp muộn', tone: 'late' } : { icon: '✅', text: score || 'Đúng hạn', tone: 'done' }
}

/** "3/4 từ", "75%" (sort shows words), "12 câu" (speed best). */
export function progressText(kind: HomeworkKind, s: Pick<HomeworkStatus, 'done' | 'total'>): string {
  if (s.done == null || s.total == null) return ''
  if (kind === 'speed') return `${s.done}/${s.total} câu`
  return `${s.done}/${s.total} từ`
}

export const formatScore = (n: number) => String(n).replace('.', ',')

export interface DueCard { text: string; urgency: Urgency; count: number }
/**
 * "📌 Còn 2 bài, hạn tối nay 21:00" for homework not done yet (earliest due first);
 * null when nothing is left. Overdue work is named as such.
 */
export function dueCard(todo: { dueAt: string }[], now: Date | number): DueCard | null {
  if (!todo.length) return null
  const sorted = [...todo].sort((a, b) => new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime())
  const overdue = sorted.filter((a) => urgencyOf(a.dueAt, now) === 'overdue')
  const open = sorted.filter((a) => urgencyOf(a.dueAt, now) !== 'overdue')
  if (open.length) {
    const first = open[0]
    const extra = overdue.length ? ` · ${overdue.length} bài quá hạn` : ''
    return { text: `📌 Còn ${open.length} bài, hạn ${dueLabel(first.dueAt, now)}${extra}`, urgency: overdue.length ? 'overdue' : urgencyOf(first.dueAt, now), count: sorted.length }
  }
  return { text: `📌 ${overdue.length} bài đã quá hạn — nộp muộn vẫn được`, urgency: 'overdue', count: sorted.length }
}

/** Value for <input type="datetime-local"> in the device's time. */
export function toLocalInput(iso: string): string {
  const d = new Date(iso)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}
/** Back from the input (device time) to ISO; '' when empty / invalid. */
export function fromLocalInput(value: string): string {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return ''
  const d = new Date(value)
  return Number.isNaN(d.getTime()) ? '' : d.toISOString()
}

/** "20:15 · 09/12" in the device's time (hand-in times). */
export function timeAndDay(iso: string): string {
  const d = new Date(iso)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${pad(d.getHours())}:${pad(d.getMinutes())} · ${pad(d.getDate())}/${pad(d.getMonth() + 1)}`
}

/** Class summary of one assignment for the board header: "18/24 đã xong". */
export const countText = (c: { students: number; handedIn: number }) => `${c.handedIn}/${c.students} đã xong`

// ─── Follow-ups (teacher) ────────────────────────────────────────────────────
export interface FollowUpView {
  studentId: string
  name: string
  overdue: { id: string; kind: HomeworkKind; date: string; dueAt: string }[]
  late: number
}

/** "Chưa làm: 📷 Ảnh vở (T2 · 08/12), 📚 Học từ (T3 · 09/12) · nộp muộn 2 lần" — at most 3 named. */
export function followUpLine(f: Pick<FollowUpView, 'overdue' | 'late'>): string {
  const parts: string[] = []
  if (f.overdue.length) {
    const named = f.overdue.slice(0, 3).map((a) => `${HOMEWORK_KIND_INFO[a.kind].emoji} ${HOMEWORK_KIND_INFO[a.kind].short} (${shortDayLabel(a.date)})`)
    const more = f.overdue.length - named.length
    parts.push(`Chưa làm: ${named.join(', ')}${more > 0 ? ` và ${more} bài khác` : ''}`)
  }
  if (f.late) parts.push(`nộp muộn ${f.late} lần`)
  const line = parts.join(' · ')
  return line.charAt(0).toUpperCase() + line.slice(1)
}

/** Badge on the teacher's class card; null when nobody needs following up. */
export const followUpBadge = (count: number): string | null => (count > 0 ? `🔔 ${count} em cần nhắc bài tập` : null)
