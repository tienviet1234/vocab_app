/**
 * What the teacher's "Hồ sơ học tập" shows and what its Excel file contains (đợt 13 bước 2).
 * Pure — numbers come from server/src/utils/recordRules.ts; this only words and lays them out.
 */
import { ACTIVITY_INFO, WEEKDAY_LABELS, clockLabel, inCenterZone, sessionTimeLabel, type StudySession } from '../../server/src/utils/recordRules'
import { ATTEMPT_STATUS_LABEL, TEST_KIND_LABEL } from '../../server/src/utils/testRules'
import type { AnswerRow, ActivityLine, RecordHomework, StudentRecord } from '@/lib/recordService'
import { weeklySheetRows } from './weeklyView'
import { goalSheetRows, selfWorkSheetRows } from './selfStudyView'

const pad = (n: number) => String(n).padStart(2, '0')

/** "15/12/2026" from YYYY-MM-DD. */
export const dayLabel = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}/${day.slice(0, 4)}`
/** "15/12/2026 19:42" in the center's time zone. */
export function dateTimeLabel(at: number | string | Date): string {
  const ms = new Date(at).getTime()
  return `${dayLabel(inCenterZone(ms).day)} ${clockLabel(ms)}`
}
/** "T2 15/12" — weekday + day. */
export function weekdayDay(day: string): string {
  const [y, m, d] = day.split('-').map(Number)
  const wd = (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7
  return `${WEEKDAY_LABELS[wd]} ${pad(d)}/${pad(m)}`
}

export const percentText = (part: number, whole: number) => (whole ? `${Math.round((part / whole) * 100)}%` : '—')
export const minutesText = (m: number) => (m <= 0 ? '0 phút' : m < 1 ? 'dưới 1 phút' : `${Math.round(m)} phút`)

/** Heat map step 0–5 (0 = nothing; 5 = the busiest cell). */
export function heatLevel(value: number, max: number): number {
  if (value <= 0 || max <= 0) return 0
  return Math.min(5, Math.max(1, Math.ceil((value / max) * 5)))
}
export const maxOf = (grid: readonly (readonly number[])[]) => grid.reduce((m, row) => Math.max(m, ...row), 0)

/** "Thường học khoảng 19–20 giờ" — null when nothing studied. */
export const usualHourText = (hour: number | null) => (hour == null ? null : `${hour}–${(hour + 1) % 24} giờ`)

export function activityChips(s: Pick<StudySession, 'byKind'>): string[] {
  const out: string[] = []
  if (s.byKind.study) out.push(`${ACTIVITY_INFO.study.emoji} ${s.byKind.study} câu`)
  if (s.byKind.sort) out.push(`${ACTIVITY_INFO.sort.emoji} ${s.byKind.sort} từ xếp loại`)
  if (s.byKind.speed) out.push(`${ACTIVITY_INFO.speed.emoji} ${s.byKind.speed} lượt ôn nhanh`)
  return out
}

// ─── Homework ────────────────────────────────────────────────────────────────

export function homeworkStateText(h: Pick<RecordHomework, 'state' | 'late' | 'dueAt'>, now = Date.now()): { icon: string; text: string; tone: 'good' | 'late' | 'wait' | 'missing' | 'open' } {
  if (h.state === 'done') return h.late ? { icon: '🕒', text: 'Xong, muộn', tone: 'late' } : { icon: '✅', text: 'Xong đúng hạn', tone: 'good' }
  if (h.state === 'waiting') return { icon: '✍️', text: h.late ? 'Đã nộp muộn, chờ chấm' : 'Đã nộp, chờ chấm', tone: 'wait' }
  return new Date(h.dueAt).getTime() > now ? { icon: '⏳', text: 'Chưa làm (còn hạn)', tone: 'open' } : { icon: '⬜', text: 'Chưa làm, đã hết hạn', tone: 'missing' }
}

// ─── Actions log ─────────────────────────────────────────────────────────────

const str = (v: unknown) => (v == null ? '' : String(v))
const scoreText = (v: unknown) => (typeof v === 'number' ? String(v).replace('.', ',') : '—')
const FIELD_LABEL: Record<string, string> = {
  dueAt: 'hạn nộp', title: 'tên bài', instructions: 'đề bài', goal: 'mục tiêu', setTitle: 'tên bài nhiều phần',
  name: 'tên lớp', archived: 'đóng lớp', posBoxes: 'hộp loại từ', leaderboardOn: 'bảng thi đua', word: 'từ', meaning: 'nghĩa',
  opensAt: 'giờ mở', closesAt: 'giờ đóng', minutes: 'số phút', questionCount: 'số câu', kinds: 'kiểu câu', dates: 'buổi',
}
function changeValue(key: string, v: unknown): string {
  if (v == null || v === '') return '(trống)'
  if (key === 'dueAt' || key === 'opensAt' || key === 'closesAt') return dateTimeLabel(String(v))
  if (key === 'dates' && Array.isArray(v)) return v.length ? v.map((x) => dayLabel(str(x))).join(', ') : 'tất cả từ của lớp'
  if (Array.isArray(v)) return v.map(str).join(', ')
  if (typeof v === 'boolean') return v ? 'có' : 'không'
  return str(v)
}

/** One line of the log in words: "Hạn nộp: 20/12/2026 21:00 → 21/12/2026 21:00". */
export function describeActivity(line: Pick<ActivityLine, 'action' | 'details'>): string {
  const d = line.details as Record<string, unknown>
  const changes = d.changes as Record<string, { from: unknown; to: unknown }> | undefined
  const changeText = changes
    ? Object.entries(changes).map(([k, c]) => `${FIELD_LABEL[k] ?? k}: ${changeValue(k, c.from)} → ${changeValue(k, c.to)}`).join(' · ')
    : ''
  const piece = [str(d.title) || null, d.date ? `buổi ${dayLabel(str(d.date))}` : null].filter(Boolean).join(', ')
  switch (line.action) {
    case 'submission.handIn':
      return `${d.again ? 'Nộp lại' : 'Nộp'} ${piece || 'bài'}${d.photoCount ? ` · ${d.photoCount} ảnh` : ''}${d.textLength ? ` · ${d.textLength} ký tự` : ''}${d.late ? ' · MUỘN' : ''}`
    case 'submission.grade': {
      const from = d.from as { score?: unknown; comment?: unknown } | null
      const to = d.to as { score?: unknown; comment?: unknown }
      return `${piece || 'Bài'}: ${from ? `${scoreText(from.score)} → ` : ''}${scoreText(to?.score)} điểm${to?.comment ? ` · “${str(to.comment)}”` : ''}`
    }
    case 'goal.create':
      return `${str(d.name)}, ${str(d.when)}`
    case 'goal.stop':
      return `${str(d.name)}, ${str(d.when)}${d.cancelled ? ' · hủy ngay trong ngày đặt, không tính' : ''}`
    case 'selfWork.handIn':
      return `"${str(d.title)}"${d.photoCount ? ` · ${str(d.photoCount)} ảnh` : ''}${d.textLength ? ` · ${str(d.textLength)} ký tự` : ''}`
    case 'selfWork.review': {
      const one = (v: unknown) => {
        const x = v as { score?: unknown; comment?: unknown }
        return `${typeof x.score === 'number' ? `${scoreText(x.score)} điểm` : 'chỉ xem'}${x.comment ? ` “${str(x.comment)}”` : ''}`
      }
      return `"${str(d.title)}": ${d.from ? `${one(d.from)} → ` : ''}${one(d.to)}`
    }
    case 'assignment.create': {
      const items = (d.items as { kind: string; title?: string }[] | undefined) ?? []
      return `${items.length} bài cho buổi ${dayLabel(str(d.date))}, hạn ${dateTimeLabel(str(d.dueAt))}${d.setTitle ? ` · bài nhiều phần "${str(d.setTitle)}"` : ''}`
    }
    case 'assignment.update':
    case 'class.update':
      return [piece, changeText].filter(Boolean).join(' · ')
    case 'assignment.delete':
      return `Bài của buổi ${dayLabel(str(d.date))} (${((d.items as unknown[]) ?? []).length} bài)`
    case 'vocab.update':
      return `"${str(d.word)}" · ${changeText}`
    case 'vocab.delete':
      return `"${str(d.word)}"${d.meaning ? ` (${str(d.meaning)})` : ''} · buổi ${dayLabel(str(d.date))}${d.scope === 'student' ? ' · sổ riêng của em' : ''}`
    case 'class.removeStudent':
      return `${str(d.name)} (${str(d.username)})`
    case 'class.joinCode':
      return `${str(d.from)} → ${str(d.to)}`
    case 'class.join':
      return d.signUp ? 'Tạo tài khoản bằng mã lớp' : 'Vào lớp bằng mã lớp'
    case 'family.signUp':
      return d.ownLogin ? 'Thẻ đăng nhập + tên đăng nhập, mật khẩu riêng' : 'Thẻ đăng nhập (quét thẻ + chọn con vật)'
    case 'report.create':
      return `${str(d.periodDays)} ngày · ${((d.sections as string[]) ?? []).length} mục${d.note ? ` · “${str(d.note)}”` : ''}`
    case 'class.create':
      return str(d.name)
    case 'test.create':
      return `"${str(d.title)}" · ${str(d.questionCount)} câu · ${str(d.minutes)} phút · mở ${dateTimeLabel(str(d.opensAt))} → đóng ${dateTimeLabel(str(d.closesAt))}`
    case 'test.update':
    case 'test.close':
      return [`"${str(d.title)}"`, changeText].filter(Boolean).join(' · ')
    case 'test.delete':
      return `"${str(d.title)}" (${str(d.questionCount)} câu, ${str(d.minutes)} phút)`
    case 'test.start':
      return `"${str(d.title)}" · ${str(d.questions)} câu · hết giờ lúc ${dateTimeLabel(str(d.deadline))}`
    case 'test.roomStart':
      return `"${d.title}" · ${d.joined} em trong phòng`
    case 'test.letIn':
      return `"${d.title}"`
    case 'test.check':
      return `"${d.title}" · ${d.result === 'knows' ? 'em thuộc' : 'em chưa thuộc'}`
    case 'test.finish':
      return `"${str(d.title)}" · đúng ${str(d.correct)}/${str(d.total)} · ${scoreText(d.score)}/10`
    default:
      return changeText
  }
}

// ─── Excel file ──────────────────────────────────────────────────────────────

type Row = (string | number)[]
export interface RecordSheet { name: string; rows: Row[]; widths: number[] }

/** The workbook of one student's record: same numbers as the page (recordRules.ts). */
export function recordSheets(r: StudentRecord, answers: readonly AnswerRow[], now = Date.now()): RecordSheet[] {
  const s = r.summary
  const overview: Row[] = [
    ['HỒ SƠ HỌC TẬP — SỔ TỪ'],
    ['Học sinh', r.student.name],
    ['Tên đăng nhập', r.student.username],
    ['Lớp', r.className + (r.student.inClass ? '' : ' (em đã rời lớp)')],
    ['Thời gian', `${dayLabel(r.period.from)} – ${dayLabel(r.period.to)} (${r.period.days} ngày)`],
    ['Xuất lúc', dateTimeLabel(now)],
    [],
    ['Số ngày có học', s.studyDays],
    ['Số buổi học', s.sessions],
    ['Tổng phút (mọi hoạt động)', s.minutes],
    ['Phút học & ôn (như màn Theo dõi)', s.studyMinutes],
    ['Số câu trả lời', s.answers],
    ['Số câu đúng', s.correct],
    ['Tỉ lệ đúng', percentText(s.correct, s.answers)],
    ['Buổi dài nhất (phút)', s.longestSessionMinutes],
    ['Hay học lúc', usualHourText(s.usualHour) ?? '—'],
    [],
    ['Ghi chú', `Giờ theo giờ Việt Nam. Dữ liệu được lưu ${r.keepDays} ngày, không ai sửa hay xóa được.`],
  ]
  const sessions: Row[] = [
    ['Ngày', 'Giờ', 'Phút', 'Số câu', 'Đúng', 'Sai', 'Tỉ lệ đúng', 'Hoạt động', 'Từ trả lời sai (em trả lời)'],
    ...[...r.sessions].reverse().map((x) => [
      dayLabel(inCenterZone(x.start).day), sessionTimeLabel(x), x.minutes, x.answers, x.correct, x.answers - x.correct, percentText(x.correct, x.answers),
      activityChips(x).join(' · '), x.wrongWords.map((w) => `${w.word}${w.given ? ` (${w.given})` : ''}${w.times > 1 ? ` ×${w.times}` : ''}`).join(', '),
    ]),
  ]
  const answerSheet: Row[] = [
    ['Ngày', 'Giờ', 'Hoạt động', 'Kiểu câu', 'Từ', 'Nghĩa', 'Em trả lời', 'Đáp án đúng (xếp loại)', 'Kết quả', 'Số giây', 'Từ của buổi', 'Giờ chính xác'],
    ...answers.map((a) => [
      dayLabel(inCenterZone(a.at).day), clockLabel(a.at), ACTIVITY_INFO[a.kind].label, a.modeLabel, a.word, a.meaning, a.given, a.expected,
      a.correct ? 'Đúng' : 'Sai', a.seconds, a.lessonDate ? dayLabel(a.lessonDate) : '', a.exactTime ? 'Có' : 'Giờ máy chủ nhận',
    ]),
  ]
  const homework: Row[] = [
    ['Buổi học', 'Bài', 'Bài nhiều phần', 'Hạn', 'Tình trạng', 'Xong / nộp lúc', 'Số lần nộp', 'Các lần nộp', 'Điểm', 'Nhận xét', 'Chấm lúc', 'Điểm trước khi chấm lại'],
    ...r.homework.map((h) => {
      const sub = h.submission
      return [
        dayLabel(h.date), h.name, h.setName ?? '', dateTimeLabel(h.dueAt), homeworkStateText(h, now).text,
        h.at ? dateTimeLabel(h.at) : '', sub?.handIns.length ?? 0,
        (sub?.handIns ?? []).map((x) => `${dateTimeLabel(x.at)}${x.photoCount ? ` (${x.photoCount} ảnh)` : ''}${x.text ? `: ${x.text}` : ''}`).join(' | '),
        sub?.score ?? '', sub?.comment ?? '', sub?.gradedAt ? dateTimeLabel(sub.gradedAt) : '',
        (sub?.gradeHistory ?? []).map((g) => `${scoreText(g.score)} (${dateTimeLabel(g.gradedAt)})${g.comment ? ` “${g.comment}”` : ''}`).join(' | '),
      ]
    }),
  ]
  const tests: Row[] = [
    ['Bài kiểm tra', 'Mở → đóng', 'Số câu · phút', 'Tình trạng', 'Điểm (/10)', 'Đúng', 'Bắt đầu', 'Xong lúc', 'Thời gian làm (giây)'],
    ...r.tests.map((t) => {
      const a = t.attempt
      const window = `${dateTimeLabel(t.opensAt)} → ${dateTimeLabel(t.closesAt)}${t.closedEarlyAt ? ' (cô đóng sớm)' : ''}`
      return [t.title, window, `${t.questionCount} câu · ${t.minutes} phút`, a ? ATTEMPT_STATUS_LABEL[a.status] : t.state === 'closed' ? 'Không làm' : 'Chưa làm',
        a?.score ?? '', a ? `${a.correct}/${a.total}` : '', a ? dateTimeLabel(a.startedAt) : '', a?.finishedAt ? dateTimeLabel(a.finishedAt) : '', a?.seconds ?? '']
    }),
    [],
    ['Bài kiểm tra', 'Câu', 'Kiểu câu', 'Câu hỏi', 'Em trả lời', 'Đáp án đúng', 'Kết quả', 'Giờ trả lời', 'Số giây'],
    ...r.tests.flatMap((t) => (t.attempt?.questions ?? []).map((q, i) => [
      t.title, i + 1, TEST_KIND_LABEL[q.kind], q.kind === 'wordToMeaning' ? q.word : q.meaning, q.given ?? '(bỏ trống)', q.right,
      q.given == null ? 'Bỏ trống' : q.correct ? 'Đúng' : 'Sai', q.answeredAt ? dateTimeLabel(q.answeredAt) : '', q.seconds,
    ])),
  ]
  const notebook: Row[] = [
    ['Thêm lúc', 'Từ', 'Nghĩa', 'Buổi học', 'Loại'],
    ...r.notebook.map((w) => [dateTimeLabel(w.at), w.word, w.meaning, dayLabel(w.date), NOTEBOOK_KIND[w.kind] ?? w.kind]),
  ]
  const log: Row[] = [
    ['Thời gian', 'Ai làm', 'Việc', 'Chi tiết'],
    ...r.activity.map((l) => [dateTimeLabel(l.at), `${l.actorName} (${l.actorRole === 'teacher' ? 'cô' : 'em'})`, l.label, describeActivity(l)]),
  ]
  return [
    { name: 'Tổng quan', rows: overview, widths: [34, 60] },
    { name: 'Buổi học', rows: sessions, widths: [12, 13, 7, 8, 7, 7, 10, 34, 60] },
    { name: 'Từng câu trả lời', rows: answerSheet, widths: [12, 7, 16, 22, 18, 24, 20, 20, 8, 8, 12, 16] },
    { name: 'Bài tập', rows: homework, widths: [12, 26, 20, 17, 22, 17, 10, 60, 7, 40, 17, 40] },
    { name: 'Bài kiểm tra', rows: tests, widths: [24, 36, 16, 16, 10, 8, 18, 18, 12] },
    { name: 'Từ em tự soạn', rows: notebook, widths: [17, 20, 30, 12, 26] },
    { name: 'Nhật ký', rows: log, widths: [17, 26, 24, 80] },
    { name: 'Từng tuần', rows: weeklySheetRows(r.weeks ?? []), widths: [14, 12, 11, 8, 12, 12, 10, 18, 11, 18, 10, 80] },
    { name: 'Lời hứa của em', rows: goalSheetRows(r.promise?.goals ?? [], r.period.to, dateTimeLabel), widths: [17, 30, 20, 44, 14, 14, 80, 12] },
    { name: 'Bài tự nộp', rows: selfWorkSheetRows(r.selfWorks ?? [], dateTimeLabel), widths: [17, 28, 60, 8, 17, 8, 40, 50] },
  ]
}

export const NOTEBOOK_KIND: Record<string, string> = {
  assigned: 'Cô yêu cầu soạn',
  notMemorized: 'Dò bài chưa thuộc',
  notUnderstood: 'Chưa hiểu bài tập',
}

/** "Ho-so-Le-Minh-An-2026-11-16_2026-12-15.xlsx" — no accents, safe on every device. */
export function recordFileName(r: Pick<StudentRecord, 'student' | 'period'>): string {
  const name = r.student.name.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '')
  return `Ho-so-${name || 'hoc-sinh'}-${r.period.from}_${r.period.to}.xlsx`
}
