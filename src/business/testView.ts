/**
 * Timed tests on screen (đợt 13 bước 3): countdown, default opening hours, status chips,
 * class summary, the results file. Pure, unit tested (testView.test.ts).
 */
import { ATTEMPT_STATUS_LABEL, TEST_KIND_LABEL, type AttemptStatus, type TestWindowState } from '../../server/src/utils/testRules'
import { dateTimeLabel, dayLabel } from './recordView'
import { LIVE_LABEL } from '../../server/src/utils/roomRules'
import type { Live, RoomBoard, StudentTest, TestInfo, TestResults } from '@/lib/testService'

/** "09:05" left; "1:02:03" past an hour; never negative. */
export function countdownText(msLeft: number): string {
  const s = Math.max(0, Math.ceil(msLeft / 1000))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  const two = (n: number) => String(n).padStart(2, '0')
  return h ? `${h}:${two(m)}:${two(sec)}` : `${two(m)}:${two(sec)}`
}
/** The last minute is shown in warning colours. */
export const isHurry = (msLeft: number) => msLeft <= 60_000

/** Value for <input type="datetime-local"> (device time — the center's devices are in Vietnam). */
export function toLocalInput(ms: number): string {
  const d = new Date(ms)
  const two = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}T${two(d.getHours())}:${two(d.getMinutes())}`
}
export const fromLocalInput = (v: string) => (v ? new Date(v).getTime() : Number.NaN)

/**
 * The two usual cases: a test in class (open now, closes in `minutes` + 10, at least 1 hour)
 * or at home (open now, closes 21:00 tomorrow).
 */
export function defaultWindow(now: number, mode: 'inClass' | 'atHome', minutes: number): { opensAt: number; closesAt: number } {
  const opensAt = Math.floor(now / 60_000) * 60_000
  if (mode === 'inClass') return { opensAt, closesAt: opensAt + Math.max(60, minutes + 10) * 60_000 }
  const d = new Date(opensAt)
  d.setDate(d.getDate() + 1)
  d.setHours(21, 0, 0, 0)
  return { opensAt, closesAt: d.getTime() }
}

export const WINDOW_LABEL: Record<TestWindowState, string> = { notOpen: 'Chưa mở', open: 'Đang mở', closed: 'Đã đóng' }
export type Tone = 'good' | 'wait' | 'warn' | 'bad' | 'muted'
export const STATUS_TONE: Record<AttemptStatus, Tone> = { notStarted: 'muted', running: 'wait', finished: 'good', timedOut: 'warn' }
export const statusLabel = (s: AttemptStatus) => ATTEMPT_STATUS_LABEL[s]

/** "Từ buổi 13/12, 14/12" / "Tất cả từ của lớp". */
export const datesText = (dates: readonly string[]) => (dates.length ? `Từ buổi ${dates.map(dayLabel).join(', ')}` : 'Tất cả từ của lớp')
export const kindsText = (kinds: readonly string[]) => kinds.map((k) => TEST_KIND_LABEL[k as keyof typeof TEST_KIND_LABEL] ?? k).join(' · ')
/** "Mở 13/12/2026 19:00 → đóng 13/12/2026 20:00" */
export const windowText = (t: Pick<TestInfo, 'opensAt' | 'closesAt'>) => `${dateTimeLabel(t.opensAt)} → ${dateTimeLabel(t.closesAt)}`

/** Score as the class sees it: "7" / "6,7" (Vietnamese decimal comma) / "—". */
export const scoreText = (score: number | null | undefined) => (score == null ? '—' : String(score).replace('.', ','))
/** Time used: "6 phút 05 giây". */
export function durationText(seconds: number): string {
  const s = Math.max(0, Math.round(seconds))
  const m = Math.floor(s / 60)
  return m ? `${m} phút ${String(s % 60).padStart(2, '0')} giây` : `${s} giây`
}

/** First question not answered yet (where coming back continues); -1 = all answered. */
export const nextUnanswered = (questions: readonly { answered: boolean }[]) => questions.findIndex((q) => !q.answered)

export interface ResultSummary { students: number; done: number; running: number; notStarted: number; average: number | null; highest: number | null; lowest: number | null }
/** Over the students still in the class who finished (handed in or timed out). */
export function resultSummary(rows: TestResults['rows']): ResultSummary {
  const inClass = rows.filter((r) => r.student.inClass)
  const scores = inClass.filter((r) => r.attempt && (r.attempt.status === 'finished' || r.attempt.status === 'timedOut') && r.attempt.score != null).map((r) => r.attempt!.score!)
  return {
    students: inClass.length,
    done: scores.length,
    running: inClass.filter((r) => r.attempt?.status === 'running').length,
    notStarted: inClass.filter((r) => !r.attempt).length,
    average: scores.length ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10 : null,
    highest: scores.length ? Math.max(...scores) : null,
    lowest: scores.length ? Math.min(...scores) : null,
  }
}

type Row = (string | number)[]
/** The results file: one line per student, then every answer of every student. */
export function testResultSheets(r: TestResults, now = Date.now()): { name: string; rows: Row[]; widths?: number[] }[] {
  const t = r.test
  const sum = resultSummary(r.rows)
  const overview: Row[] = [
    ['BÀI KIỂM TRA — SỔ TỪ'],
    ['Lớp', r.className],
    ['Bài', t.title],
    ['Từ', datesText(t.dates)],
    ['Số câu · thời gian', `${t.questionCount} câu · ${t.minutes} phút`],
    ['Kiểu câu', kindsText(t.kinds)],
    ['Mở → đóng', hoursText(t) + (t.closedEarlyAt ? ' (cô đóng sớm)' : '')],
    ['Xuất lúc', dateTimeLabel(now)],
    [],
    ['Đã làm xong', `${sum.done}/${sum.students} em`],
    ['Điểm trung bình', scoreText(sum.average)],
    ['Cao nhất · thấp nhất', `${scoreText(sum.highest)} · ${scoreText(sum.lowest)}`],
    [],
    ['Học sinh', 'Tên đăng nhập', 'Trạng thái', 'Điểm (/10)', 'Đúng', 'Số câu', 'Đã trả lời', 'Bắt đầu', 'Xong lúc', 'Thời gian làm'],
    ...r.rows.map((x) => {
      const a = x.attempt
      const name = x.student.name + (x.student.inClass ? '' : ' (đã rời lớp)')
      if (!a) return [name, x.student.username, statusLabel('notStarted'), '', '', '', '', '', '', '']
      return [name, x.student.username, statusLabel(a.status), a.score ?? '', a.correct, a.total, a.answered, dateTimeLabel(a.startedAt),
        a.finishedAt ? dateTimeLabel(a.finishedAt) : '', durationText(a.seconds)]
    }),
  ]
  const answers: Row[] = [
    ['Học sinh', 'Câu', 'Kiểu câu', 'Câu hỏi', 'Em trả lời', 'Đáp án đúng', 'Kết quả', 'Giờ trả lời', 'Giây'],
    ...r.rows.flatMap((x) => (x.attempt?.questions ?? []).map((q, i) => [
      x.student.name, i + 1, TEST_KIND_LABEL[q.kind], q.kind === 'wordToMeaning' ? q.word : q.meaning, q.given ?? '(chưa trả lời)', q.right,
      q.given == null ? 'Bỏ trống' : q.correct ? 'Đúng' : 'Sai', q.answeredAt ? dateTimeLabel(q.answeredAt) : '', q.seconds,
    ])),
  ]
  return [
    { name: 'Kết quả', rows: overview, widths: [24, 18, 16, 10, 8, 8, 10, 18, 18, 16] },
    { name: 'Từng câu', rows: answers, widths: [22, 6, 18, 22, 22, 22, 10, 18, 6] },
  ]
}
export const testFileName = (r: TestResults) =>
  `Kiem-tra-${(r.test.title.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'bai')}.xlsx`

/**
 * Time left by the SERVER clock: `serverNow` came with the attempt at device time `receivedAt`,
 * so a device clock set wrong neither adds nor removes time.
 */
export const msLeftOf = (deadline: string | number, serverNow: number, receivedAt: number, deviceNow: number) =>
  new Date(deadline).getTime() - (deviceNow + (serverNow - receivedAt))

export type StudentTestCard =
  | { kind: 'start'; label: string; tone: Tone }
  | { kind: 'scan'; label: string; tone: Tone }
  | { kind: 'resume'; label: string; tone: Tone }
  | { kind: 'result'; label: string; tone: Tone }
  | { kind: 'soon'; label: string; tone: Tone }
  | { kind: 'missed'; label: string; tone: Tone }
/** What the student's card says and offers for one test. */
export function studentTestCard(t: Pick<StudentTest, 'state' | 'status' | 'score' | 'opensAt'> & Partial<Pick<StudentTest, 'room' | 'joined' | 'roomStartedAt'>>): StudentTestCard {
  if (t.status === 'running') return { kind: 'resume', label: 'Đang làm dở', tone: 'warn' }
  if (t.status === 'finished' || t.status === 'timedOut') return { kind: 'result', label: `${scoreText(t.score)}/10${t.status === 'timedOut' ? ' · hết giờ' : ''}`, tone: 'good' }
  if (t.state === 'notOpen') return { kind: 'soon', label: `Mở lúc ${dateTimeLabel(t.opensAt)}`, tone: 'wait' }
  if (t.state === 'closed') return { kind: 'missed', label: 'Em chưa làm — bài đã đóng', tone: 'muted' }
  if (t.room && !t.joined) return { kind: 'scan', label: 'Quét mã cô chiếu trên bảng để vào', tone: 'bad' }
  if (t.room && !t.roomStartedAt) return { kind: 'start', label: 'Em đã vào phòng, đợi cô bắt đầu', tone: 'wait' }
  return { kind: 'start', label: 'Chưa làm', tone: 'bad' }
}
/** Order on the card: to do now first, then coming, then done, then missed. */
const CARD_ORDER: Record<StudentTestCard['kind'], number> = { resume: 0, start: 1, scan: 1, soon: 2, result: 3, missed: 4 }
export const sortStudentTests = <T extends Pick<StudentTest, 'state' | 'status' | 'score' | 'opensAt' | 'closesAt'>>(tests: readonly T[]) =>
  [...tests].sort((a, b) => CARD_ORDER[studentTestCard(a).kind] - CARD_ORDER[studentTestCard(b).kind] || new Date(a.closesAt).getTime() - new Date(b.closesAt).getTime())

const LIVE_TONE: Record<Live['state'], Tone> = { absent: 'muted', notStarted: 'muted', waiting: 'wait', working: 'wait', away: 'bad', offline: 'warn', stuck: 'warn', done: 'good' }
/** What a student is doing right now: "Rời màn hình 25 giây" (`now` = the server's clock). */
export function liveChip(live: Live, now: number): { tone: Tone; text: string } {
  const label = LIVE_LABEL[live.state]
  return { tone: LIVE_TONE[live.state], text: live.since == null ? label : `${label} ${durationText((now - live.since) / 1000)}` }
}
/** For the board: who is in, who is not, who has handed in. */
export function roomCounts(students: RoomBoard['students']) {
  return {
    all: students.length, joined: students.filter((s) => s.joined), missing: students.filter((s) => !s.joined),
    done: students.filter((s) => s.live.state === 'done').length,
  }
}
/** Asked before "Bắt đầu": who is still outside loses time, not the test. */
export const startRoomText = (joined: number, missing: number) =>
  missing ? `Bắt đầu cho ${joined} em? Còn ${missing} em chưa vào: vẫn quét mã vào sau được, nhưng còn ít giờ hơn.` : `Đủ cả ${joined} em. Bắt đầu nhé?`
/** Hours of a test as the lists show them; a room's hours are the teacher's "Bắt đầu". */
export const hoursText = (t: Pick<TestInfo, 'opensAt' | 'closesAt' | 'room' | 'roomStartedAt' | 'state'>) =>
  !t.room ? windowText(t) : t.roomStartedAt ? windowText({ opensAt: t.roomStartedAt, closesAt: t.closesAt }) : t.state === 'closed' ? 'Cô chưa bấm bắt đầu' : 'Đang chờ cô bấm bắt đầu'

/** "Còn 2 câu chưa trả lời — câu bỏ trống tính sai." for the hand-in confirm. */
export function handInWarning(unanswered: number): string {
  return unanswered ? `Em còn ${unanswered} câu chưa trả lời — câu bỏ trống tính sai. Nộp bài luôn?` : 'Em đã trả lời hết. Nộp bài luôn? Nộp rồi không làm lại được.'
}
