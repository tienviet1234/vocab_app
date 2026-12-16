import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Alert, Btn, Card, PageError, Spinner } from '@/components/ui'
import { C, HEAT } from '@/constants/colors'
import { errorMessage } from '@/lib/api'
import { downloadWorkbook } from '@/lib/excelFile'
import { recordService, type AnswerRow, type RecordHomework, type StudentRecord } from '@/lib/recordService'
import {
  NOTEBOOK_KIND, activityChips, dateTimeLabel, dayLabel, describeActivity, heatLevel, homeworkStateText, maxOf, minutesText,
  percentText, recordFileName, recordSheets, usualHourText, weekdayDay,
} from '@/business/recordView'
import { RECORD_PERIODS, WEEKDAY_LABELS, clockLabel, inCenterZone, sessionTimeLabel, type RecordPeriod, type StudySession } from '../../../server/src/utils/recordRules'
import { formatScore } from '@/business/homeworkView'
import { RecordTests } from '@/features/tests/RecordTests'
import { RecordWeeks } from '@/features/teacher/WeeklyCheck'
import { RecordSelfStudy } from '@/features/self/RecordSelfStudy'

/**
 * Teacher › class › student: "Hồ sơ học tập" (đợt 13 bước 2) — every session down to each
 * answer, minutes per day, when the student studies, homework with every hand-in and every
 * grade, words they wrote, and the actions log. Excel and print give the same numbers.
 */
export function StudentRecordPage() {
  const { id = '', studentId = '' } = useParams()
  const [days, setDays] = useState<RecordPeriod>(30)
  const q = useQuery({ queryKey: ['record', id, studentId, days], queryFn: () => recordService.get(id, studentId, days), refetchOnMount: 'always' })

  if (q.isLoading) return <Spinner label="Đang mở hồ sơ..." />
  if (!q.data) return <PageError>{errorMessage(q.error, 'Không mở được hồ sơ này.')}</PageError>
  return <RecordBody r={q.data} classId={id} days={days} setDays={setDays} refreshing={q.isFetching} />
}

function RecordBody({ r, classId, days, setDays, refreshing }: { r: StudentRecord; classId: string; days: RecordPeriod; setDays: (d: RecordPeriod) => void; refreshing: boolean }) {
  const [exporting, setExporting] = useState<string | null>(null)
  const [exportError, setExportError] = useState<string | null>(null)
  const s = r.summary

  const exportExcel = async () => {
    if (exporting) return
    setExportError(null)
    setExporting('Đang lấy từng câu trả lời...')
    try {
      const from = Date.parse(`${r.period.from}T00:00:00+07:00`)
      const answers = await recordService.answers(classId, r.student.id, from, Date.now() + 60_000)
      setExporting('Đang tạo file...')
      await downloadWorkbook(recordSheets(r, answers), recordFileName(r))
    } catch (err) {
      setExportError(errorMessage(err, 'Không tạo được file Excel. Thử lại nhé.'))
    } finally {
      setExporting(null)
    }
  }

  return (
    <div className="space-y-5" data-testid="student-record">
      <Link to={`/app/classes/${classId}?tab=records`} className="text-sm font-bold print:hidden" style={{ color: C.muted }}>← Về lớp {r.className}</Link>

      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <p className="text-sm font-extrabold uppercase tracking-wide" style={{ color: C.brand }}>🗂️ Hồ sơ học tập</p>
          <h1 className="text-3xl font-black tracking-tight" style={{ color: C.ink, overflowWrap: 'anywhere' }}>{r.student.name}</h1>
          <p className="font-semibold" style={{ color: C.muted }}>
            @{r.student.username} · {r.className} · {dayLabel(r.period.from)} – {dayLabel(r.period.to)}
            {!r.student.inClass && <span className="ml-2 rounded-full px-2 py-0.5 text-xs font-extrabold" style={{ background: C.coralSoft, color: C.ink }}>Em đã rời lớp</span>}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <Btn kind="soft" size="sm" onClick={() => void exportExcel()} disabled={!!exporting}>⬇️ {exporting ?? 'Tải Excel'}</Btn>
          <Btn kind="ghost" size="sm" onClick={() => window.print()}>🖨️ In</Btn>
        </div>
      </header>

      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <div className="flex flex-wrap gap-1" role="radiogroup" aria-label="Khoảng thời gian">
          {RECORD_PERIODS.map((d) => (
            <button key={d} type="button" role="radio" aria-checked={days === d} onClick={() => setDays(d)}
              className="rounded-xl px-3 py-1.5 text-sm font-extrabold"
              style={{ background: days === d ? C.brand : C.white, color: days === d ? C.white : C.ink, border: `2px solid ${days === d ? C.brand : C.line}` }}
            >
              {d} ngày
            </button>
          ))}
        </div>
        {refreshing && <span className="text-sm font-bold" style={{ color: C.muted }}>Đang cập nhật...</span>}
      </div>
      {exportError && <Alert>{exportError}</Alert>}
      <p className="rounded-2xl px-4 py-2 text-sm font-semibold" style={{ background: C.brandSoft, color: C.ink }}>
        🔒 Mỗi câu trả lời, bài nộp, điểm và thao tác được lưu {r.keepDays} ngày, không ai sửa hay xóa được. Giờ theo giờ Việt Nam.
      </p>

      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6" aria-label="Tóm tắt">
        <Fact label="Ngày có học" value={`${s.studyDays}/${r.period.days}`} />
        <Fact label="Buổi học" value={String(s.sessions)} />
        <Fact label="Tổng thời gian" value={minutesText(s.minutes)} />
        <Fact label="Câu trả lời · đúng" value={`${s.answers} · ${percentText(s.correct, s.answers)}`} />
        <Fact label="Buổi dài nhất" value={minutesText(s.longestSessionMinutes)} />
        <Fact label="Hay học lúc" value={usualHourText(s.usualHour) ?? '—'} />
      </ul>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card className="space-y-3">
          <h2 className="text-lg font-black" style={{ color: C.ink }}>⏱️ Thời gian học mỗi ngày</h2>
          <DayBars byDay={r.byDay} />
        </Card>
        <Card className="space-y-3">
          <h2 className="text-lg font-black" style={{ color: C.ink }}>🗓️ Em hay học vào lúc nào</h2>
          <HeatMap heat={r.heat} />
        </Card>
      </div>

      <Card className="space-y-3">
        <h2 className="text-lg font-black" style={{ color: C.ink }}>📖 Các buổi học ({r.sessions.length})</h2>
        <p className="text-sm font-semibold" style={{ color: C.muted }}>1 buổi = các câu trả lời liền nhau (nghỉ quá 10 phút là buổi mới). Bấm "Xem từng câu" để thấy em trả lời gì.</p>
        {r.sessions.length ? <Sessions sessions={r.sessions} classId={classId} studentId={r.student.id} /> : <Empty>Em chưa học trong app trong thời gian này.</Empty>}
      </Card>

      <Card className="space-y-3">
        <h2 className="text-lg font-black" style={{ color: C.ink }}>📉 Kiểm tra từng tuần ({r.weeks.length})</h2>
        <p className="text-sm font-semibold" style={{ color: C.muted }}>App chụp số liệu mỗi sáng thứ Hai, so với tuần trước. Chỉ cô thấy.</p>
        <RecordWeeks weeks={r.weeks} />
      </Card>

      <Card className="space-y-3">
        <h2 className="text-lg font-black" style={{ color: C.ink }}>📝 Bài tập ({r.homework.length})</h2>
        {r.homework.length ? <Homework items={r.homework} /> : <Empty>Cô chưa giao bài cho các buổi trong thời gian này.</Empty>}
      </Card>

      <Card className="space-y-3">
        <h2 className="text-lg font-black" style={{ color: C.ink }}>⏱️ Bài kiểm tra ({r.tests.length})</h2>
        {r.tests.length ? <RecordTests tests={r.tests} /> : <Empty>Lớp chưa có bài kiểm tra nào mở trong thời gian này.</Empty>}
      </Card>

      <Card className="space-y-3">
        <h2 className="text-lg font-black" style={{ color: C.ink }}>🌱 Em tự học ({r.promise.goals.length + r.selfWorks.length})</h2>
        <RecordSelfStudy promise={r.promise} works={r.selfWorks} today={r.period.to} />
      </Card>

      <Card className="space-y-3">
        <h2 className="text-lg font-black" style={{ color: C.ink }}>✏️ Từ em tự soạn ({r.notebook.length})</h2>
        {r.notebook.length ? (
          <ul className="divide-y" style={{ borderColor: C.line }} data-testid="record-notebook">
            {r.notebook.map((w, i) => (
              <li key={i} className="flex flex-wrap items-baseline justify-between gap-x-3 py-1.5" style={{ borderColor: C.line }}>
                <span><b style={{ color: C.ink }}>{w.word}</b>{w.meaning && <span style={{ color: C.muted }}> — {w.meaning}</span>}</span>
                <span className="text-sm font-semibold" style={{ color: C.muted }}>{NOTEBOOK_KIND[w.kind] ?? w.kind} · buổi {dayLabel(w.date)} · thêm {dateTimeLabel(w.at)}</span>
              </li>
            ))}
          </ul>
        ) : <Empty>Em chưa tự thêm từ nào vào sổ riêng trong thời gian này.</Empty>}
      </Card>

      <Card className="space-y-3">
        <h2 className="text-lg font-black" style={{ color: C.ink }}>🧾 Nhật ký ({r.activity.length})</h2>
        {r.activity.length ? <LogList lines={r.activity} /> : <Empty>Chưa có thao tác nào về em trong thời gian này.</Empty>}
      </Card>
    </div>
  )
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <li className="rounded-2xl p-3" style={{ background: C.white, border: `2px solid ${C.line}` }}>
      <span className="block text-xs font-extrabold uppercase tracking-wide" style={{ color: C.muted }}>{label}</span>
      <span className="block text-xl font-black tabular-nums" style={{ color: C.ink }}>{value}</span>
    </li>
  )
}
const Empty = ({ children }: { children: string }) => <p className="font-semibold" style={{ color: C.muted }}>{children}</p>

/** One bar per day, anchored to the baseline; hover / focus shows the day's numbers. */
function DayBars({ byDay }: { byDay: StudentRecord['byDay'] }) {
  const max = Math.max(...byDay.map((d) => d.minutes), 0)
  if (max <= 0) return <Empty>Chưa có phút học nào trong thời gian này.</Empty>
  const label = (i: number) => weekdayDay(byDay[i].day)
  return (
    <figure className="space-y-1" data-testid="record-day-bars">
      <p className="text-xs font-bold tabular-nums" style={{ color: C.muted }}>Cao nhất: {minutesText(max)}</p>
      <div className="flex h-32 items-end gap-[2px] border-b-2" style={{ borderColor: C.line }} role="list" aria-label="Số phút học mỗi ngày">
        {byDay.map((d) => (
          <div key={d.day} role="listitem" tabIndex={0} className="group relative flex h-full min-w-0 flex-1 items-end outline-none"
            title={`${weekdayDay(d.day)}: ${minutesText(d.minutes)}, ${d.answers} câu`} aria-label={`${weekdayDay(d.day)}: ${minutesText(d.minutes)}, ${d.answers} câu`}
          >
            <div className="w-full rounded-t-[4px] group-hover:brightness-[0.85] group-focus:brightness-[0.85]"
              style={{ height: d.minutes > 0 ? `${Math.max(4, (d.minutes / max) * 100)}%` : 0, background: C.brand }} />
          </div>
        ))}
      </div>
      <figcaption className="flex justify-between text-xs font-bold tabular-nums" style={{ color: C.muted }}>
        <span>{label(0)}</span>
        {byDay.length > 2 && <span>{label(Math.floor(byDay.length / 2))}</span>}
        <span>{label(byDay.length - 1)}</span>
      </figcaption>
    </figure>
  )
}

/** Weekday × hour, one hue (light = little, dark = a lot); each cell names its numbers. */
function HeatMap({ heat }: { heat: number[][] }) {
  const max = maxOf(heat)
  if (max <= 0) return <Empty>Chưa có dữ liệu.</Empty>
  return (
    <figure className="space-y-2" data-testid="record-heat">
      <div className="grid gap-[2px]" style={{ gridTemplateColumns: 'auto repeat(24, minmax(0, 1fr))' }} role="table" aria-label="Số phút học theo thứ và giờ">
        <span />
        {Array.from({ length: 24 }, (_, h) => (
          <span key={h} className="text-center text-[10px] font-bold tabular-nums" style={{ color: C.muted }} aria-hidden="true">{h % 3 === 0 ? h : ''}</span>
        ))}
        {heat.map((row, wd) => (
          <div key={wd} role="row" className="contents">
            <span className="pr-1 text-xs font-extrabold" style={{ color: C.muted }} role="rowheader">{WEEKDAY_LABELS[wd]}</span>
            {row.map((v, h) => (
              <span key={h} role="cell" className="aspect-square rounded-[3px]" style={{ background: HEAT[heatLevel(v, max)] }}
                title={`${WEEKDAY_LABELS[wd]}, ${h}–${h + 1} giờ: ${minutesText(v)}`} aria-label={v > 0 ? `${WEEKDAY_LABELS[wd]} ${h} giờ: ${minutesText(v)}` : undefined} />
            ))}
          </div>
        ))}
      </div>
      <figcaption className="flex items-center gap-1 text-xs font-bold" style={{ color: C.muted }}>
        Ít {HEAT.slice(1).map((c) => <span key={c} className="inline-block h-3 w-3 rounded-[3px]" style={{ background: c }} />)} Nhiều (nhiều nhất {minutesText(max)} trong 1 ô)
      </figcaption>
    </figure>
  )
}

function Sessions({ sessions, classId, studentId }: { sessions: StudySession[]; classId: string; studentId: string }) {
  // Grouped by day (newest first, as sent).
  const groups: { day: string; items: StudySession[] }[] = []
  for (const s of sessions) {
    const day = inCenterZone(s.start).day
    const g = groups[groups.length - 1]
    if (g?.day === day) g.items.push(s)
    else groups.push({ day, items: [s] })
  }
  return (
    <div className="space-y-4" data-testid="record-sessions">
      {groups.map((g) => (
        <section key={g.day} className="space-y-2">
          <h3 className="text-sm font-black uppercase tracking-wide" style={{ color: C.brand }}>{weekdayDay(g.day)}/{g.day.slice(0, 4)}</h3>
          <ul className="space-y-2">
            {g.items.map((s) => <SessionRow key={s.start} s={s} classId={classId} studentId={studentId} />)}
          </ul>
        </section>
      ))}
    </div>
  )
}

function SessionRow({ s, classId, studentId }: { s: StudySession; classId: string; studentId: string }) {
  const [open, setOpen] = useState(false)
  const answers = useQuery({
    queryKey: ['record-answers', classId, studentId, s.start, s.end],
    queryFn: () => recordService.answers(classId, studentId, s.start, s.end + 1),
    enabled: open,
  })
  return (
    <li className="space-y-2 rounded-2xl p-3" style={{ background: C.bg }} data-testid="record-session">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-extrabold tabular-nums" style={{ color: C.ink }}>
          {sessionTimeLabel(s)} <span style={{ color: C.muted }}>· {minutesText(s.minutes)}</span>
        </span>
        <span className="text-sm font-bold tabular-nums" style={{ color: C.ink }}>
          {s.answers} câu · <span style={{ color: C.mintInk }}>đúng {s.correct}</span> · sai {s.answers - s.correct} ({percentText(s.correct, s.answers)})
        </span>
      </div>
      <p className="flex flex-wrap gap-1.5 text-xs font-bold" style={{ color: C.muted }}>
        {activityChips(s).map((c) => <span key={c} className="rounded-full px-2 py-0.5" style={{ background: C.white }}>{c}</span>)}
        {s.lessonDates.length > 0 && <span className="rounded-full px-2 py-0.5" style={{ background: C.white }}>Từ của buổi {s.lessonDates.map(dayLabel).join(', ')}</span>}
      </p>
      {s.wrongWords.length > 0 && (
        <p className="text-sm font-semibold" style={{ color: C.ink }}>
          <span style={{ color: C.muted }}>Trả lời sai: </span>
          {s.wrongWords.map((w, i) => (
            <span key={i}>{i > 0 && ', '}<b>{w.word}</b>{w.given && <span style={{ color: C.muted }}> (em: “{w.given}”)</span>}{w.times > 1 && ` ×${w.times}`}</span>
          ))}
        </p>
      )}
      <button type="button" className="text-sm font-extrabold print:hidden" style={{ color: C.brand }} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        {open ? '▲ Ẩn từng câu' : '▼ Xem từng câu'}
      </button>
      {open && (answers.isLoading ? <Spinner label="Đang lấy từng câu..." /> : answers.isError ? <Alert>{errorMessage(answers.error)}</Alert> : <AnswerTable rows={answers.data ?? []} />)}
    </li>
  )
}

function AnswerTable({ rows }: { rows: AnswerRow[] }) {
  if (!rows.length) return <Empty>Không có câu nào.</Empty>
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[560px] text-sm" data-testid="record-answers">
        <thead>
          <tr className="text-left" style={{ color: C.muted }}>
            <th className="py-1 pr-2">Giờ</th><th className="py-1 pr-2">Kiểu câu</th><th className="py-1 pr-2">Từ</th><th className="py-1 pr-2">Em trả lời</th><th className="py-1 pr-2">Kết quả</th><th className="py-1 text-right">Giây</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((a, i) => (
            <tr key={i} className="border-t" style={{ borderColor: C.line }}>
              <td className="py-1 pr-2 tabular-nums" style={{ color: C.ink }} title={a.exactTime ? undefined : 'Giờ máy chủ nhận câu trả lời'}>{clockLabel(a.at)}{a.exactTime ? '' : '*'}</td>
              <td className="py-1 pr-2" style={{ color: C.muted }}>{a.modeLabel}</td>
              <td className="py-1 pr-2"><b style={{ color: C.ink }}>{a.word}</b>{a.meaning && <span style={{ color: C.muted }}> — {a.meaning}</span>}</td>
              <td className="py-1 pr-2" style={{ color: C.ink }}>{a.given || <span style={{ color: C.muted }}>—</span>}{a.expected && <span style={{ color: C.muted }}> (đúng: {a.expected})</span>}</td>
              <td className="py-1 pr-2 font-extrabold" style={{ color: a.correct ? C.mintInk : C.danger }}>{a.correct ? '✓ Đúng' : '✗ Sai'}</td>
              <td className="py-1 text-right tabular-nums" style={{ color: C.muted }}>{a.seconds}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {rows.some((a) => !a.exactTime) && <p className="mt-1 text-xs font-semibold" style={{ color: C.muted }}>* Giờ máy chủ nhận (câu trả lời gửi trước 13/12 hoặc đồng hồ máy em lệch).</p>}
    </div>
  )
}

const TONE_STYLE: Record<ReturnType<typeof homeworkStateText>['tone'], { background: string; color: string }> = {
  good: { background: C.mintSoft, color: C.mintInk },
  late: { background: C.sunSoft, color: C.ink },
  wait: { background: C.brandSoft, color: C.brand },
  missing: { background: C.coralSoft, color: C.ink },
  open: { background: C.bg, color: C.muted },
}

function Homework({ items }: { items: RecordHomework[] }) {
  return (
    <ul className="space-y-2" data-testid="record-homework">
      {items.map((h) => {
        const st = homeworkStateText(h)
        const sub = h.submission
        return (
          <li key={h.id} className="space-y-1 rounded-2xl p-3" style={{ background: C.bg }}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="min-w-0 font-extrabold" style={{ color: C.ink, overflowWrap: 'anywhere' }}>
                {h.setName && <span style={{ color: C.muted }}>🎒 {h.setName} · </span>}{h.name}
                <span className="font-semibold" style={{ color: C.muted }}> · buổi {dayLabel(h.date)} · hạn {dateTimeLabel(h.dueAt)}</span>
              </span>
              <span className="rounded-full px-2.5 py-0.5 text-sm font-extrabold whitespace-nowrap" style={TONE_STYLE[st.tone]}>{st.icon} {st.text}</span>
            </div>
            <p className="text-sm font-semibold" style={{ color: C.muted }}>
              {h.at ? `Xong / nộp lúc ${dateTimeLabel(h.at)}` : h.total ? `Đã làm ${h.done ?? 0}/${h.total}` : 'Chưa làm'}
              {sub?.score != null && <> · <b style={{ color: C.ink }}>Điểm {formatScore(sub.score)}</b>{sub.gradedAt && ` (chấm ${dateTimeLabel(sub.gradedAt)})`}</>}
              {sub?.comment && <> · “{sub.comment}”</>}
            </p>
            {sub && (sub.handIns.length > 0 || sub.gradeHistory.length > 0) && (
              <details className="text-sm">
                <summary className="cursor-pointer font-extrabold" style={{ color: C.brand }}>
                  {sub.handIns.length} lần nộp{sub.gradeHistory.length ? ` · chấm lại ${sub.gradeHistory.length} lần` : ''}
                </summary>
                <ul className="mt-1 space-y-1 pl-4" style={{ color: C.ink }}>
                  {sub.handIns.map((x, i) => (
                    <li key={`h${i}`}>📤 {dateTimeLabel(x.at)}{x.photoCount ? ` · ${x.photoCount} ảnh` : ''}{x.text && <span className="block whitespace-pre-wrap" style={{ color: C.muted, overflowWrap: 'anywhere' }}>{x.text}</span>}</li>
                  ))}
                  {sub.gradeHistory.map((g, i) => (
                    <li key={`g${i}`}>✍️ Điểm cũ {g.score == null ? '—' : formatScore(g.score)} (chấm {dateTimeLabel(g.gradedAt)}){g.comment && ` · “${g.comment}”`}</li>
                  ))}
                </ul>
              </details>
            )}
            {sub?.photosDeletedAt && <p className="text-xs font-semibold" style={{ color: C.muted }}>Ảnh đã tự xóa sau thời gian lưu trữ; điểm vẫn giữ.</p>}
          </li>
        )
      })}
    </ul>
  )
}

type LogLine = StudentRecord['activity'][number] & { studentId?: string | null; studentName?: string | null }
/** The actions log; on the class page (`classId`) each line names the student and opens their record. */
export function LogList({ lines, classId }: { lines: LogLine[]; classId?: string }) {
  return (
    <ul className="divide-y" style={{ borderColor: C.line }} data-testid="activity-log">
      {lines.map((l) => (
        <li key={l.id} className="grid gap-x-3 py-2 sm:grid-cols-[150px_1fr]" style={{ borderColor: C.line }}>
          <span className="text-sm font-bold tabular-nums" style={{ color: C.muted }}>{dateTimeLabel(l.at)}</span>
          <span className="min-w-0" style={{ overflowWrap: 'anywhere' }}>
            <b style={{ color: C.ink }}>{l.label}</b>
            {classId && l.studentId && l.studentName && (
              <> · <Link to={`/app/classes/${classId}/students/${l.studentId}`} className="font-extrabold underline underline-offset-2" style={{ color: C.brand }}>{l.studentName}</Link></>
            )}
            <span className="text-sm font-semibold" style={{ color: C.muted }}> — {l.actorName} ({l.actorRole === 'teacher' ? 'cô' : 'em'})</span>
            {describeActivity(l) && <span className="block text-sm font-semibold" style={{ color: C.ink }}>{describeActivity(l)}</span>}
          </span>
        </li>
      ))}
    </ul>
  )
}
