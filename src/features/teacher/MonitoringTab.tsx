import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Alert, Card, Spinner } from '@/components/ui'
import { C } from '@/constants/colors'
import { errorMessage } from '@/lib/api'
import { monitoringService, type Monitoring, type MonitoringRange } from '@/lib/monitoringService'
import { shortDayLabel } from '@/business/lessonDays'
import { lastStudiedLabel, nudgeOrder, nudgeReason, percent, INACTIVE_DAYS } from '@/business/monitoringView'
import { KIND_INFO, STUDENT_KINDS } from '@/lib/vocabService'
import { WeeklyCheckCard } from './WeeklyCheck'

type Row = Monitoring['students'][number]
type Cell = Row['cells'][number]

const CELL_STYLE: Record<Cell['status'], { background: string; color: string; border: string; label: string }> = {
  none: { background: C.white, color: C.muted, border: `2px dashed ${C.line}`, label: 'Chưa học' },
  partial: { background: C.sunSoft, color: C.ink, border: `2px solid ${C.sun}`, label: 'Đang làm' },
  done: { background: C.mintSoft, color: C.mint, border: `2px solid ${C.mint}`, label: 'Xong (đúng hết 1 lần)' },
  mastered: { background: C.mint, color: C.white, border: `2px solid ${C.mint}`, label: 'Đã thuộc hết' },
}

/** Teacher › class › "📊 Theo dõi": who studies, how well, who needs a nudge, which words are hard. */
export function MonitoringTab({ classId }: { classId: string }) {
  const [range, setRange] = useState<MonitoringRange>('14')
  const q = useQuery({
    queryKey: ['monitoring', classId, range],
    queryFn: () => monitoringService.get(classId, range),
    refetchOnMount: 'always',
  })

  return (
    <div className="space-y-5">
      {/* Above the period buttons: they do not change it. */}
      <WeeklyCheckCard classId={classId} />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="font-semibold" style={{ color: C.muted }}>Số liệu học trên app của từng em. Bảng tự cập nhật mỗi lần mở.</p>
        <div className="flex gap-1" role="radiogroup" aria-label="Khoảng thời gian">
          {(['7', '14', '30'] as const).map((d) => (
            <button key={d} type="button" role="radio" aria-checked={range === d} onClick={() => setRange(d)}
              className="rounded-xl px-3 py-1.5 text-sm font-extrabold"
              style={{ background: range === d ? C.brand : C.white, color: range === d ? C.white : C.ink, border: `2px solid ${range === d ? C.brand : C.line}` }}
            >
              {d} ngày
            </button>
          ))}
        </div>
      </div>

      {q.isLoading ? <Spinner label="Đang tổng hợp..." /> : q.isError || !q.data ? <Alert>{errorMessage(q.error)}</Alert> : <Body m={q.data} range={range} classId={classId} />}
    </div>
  )
}

function Body({ m, range, classId }: { m: Monitoring; range: MonitoringRange; classId: string }) {
  if (!m.students.length) {
    return <Card className="py-10 text-center"><p className="font-bold" style={{ color: C.muted }}>Lớp chưa có học sinh. Đưa mã lớp cho các em ở thẻ "Học sinh & mã lớp".</p></Card>
  }
  const nudges = nudgeOrder(m.students)
  return (
    <>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Đã học hôm nay" value={`${m.summary.studiedToday}/${m.summary.students}`} />
        <Stat label={`Độ đúng (${range} ngày)`} value={percent(m.summary.accuracyInRange)} />
        <Stat label="Từ đã thuộc" value={percent(m.summary.masteredShare)} />
        <Stat label="Cần nhắc" value={String(m.summary.needNudge)} warn={m.summary.needNudge > 0} />
      </div>

      {nudges.length > 0 && (
        <Card className="space-y-2">
          <h3 className="text-lg font-black" style={{ color: C.ink }}>🔔 Cần nhắc ({nudges.length})</h3>
          <p className="text-sm" style={{ color: C.muted }}>Em chưa học lần nào hoặc {INACTIVE_DAYS} ngày trở lên chưa ôn.</p>
          <div className="flex flex-wrap gap-2" data-testid="nudge-list">
            {nudges.map((r) => (
              <span key={r.id} className="rounded-full px-3 py-1 text-sm font-bold" style={{ background: C.coralSoft, color: C.ink }}>
                {r.name} · <span style={{ color: C.coral }}>{nudgeReason(r.daysSinceStudy)}</span>
              </span>
            ))}
          </div>
        </Card>
      )}

      <Card className="space-y-3">
        <h3 className="text-lg font-black" style={{ color: C.ink }}>Bảng học theo ngày học</h3>
        {m.lessonDays.length === 0 && <p style={{ color: C.muted }}>Chưa có ngày học nào có từ của cô. Thêm từ ở thẻ "Từ vựng".</p>}
        <div className="overflow-x-auto">
          <table className="w-full min-w-max border-separate text-sm" style={{ borderSpacing: '4px' }} data-testid="monitoring-grid">
            <thead>
              <tr style={{ color: C.muted }}>
                <th className="sticky left-0 z-10 px-2 py-1 text-left font-bold" style={{ background: C.white }}>Học sinh</th>
                {m.lessonDays.map((d) => <th key={d.date} className="px-1 py-1 text-center font-bold">{shortDayLabel(d.date)}</th>)}
                <th className="px-2 py-1 text-left font-bold">Lần cuối học</th>
                <th className="px-2 py-1 text-center font-bold" title={`Số ngày có học trong ${range} ngày`}>Ngày học</th>
                <th className="px-2 py-1 text-center font-bold">Phút</th>
                <th className="px-2 py-1 text-center font-bold">Độ đúng</th>
                <th className="px-2 py-1 text-center font-bold">Đã thuộc</th>
                <th className="px-2 py-1 text-center font-bold" title="Số từ đã tới hạn ôn">Đến hạn</th>
                <th className="px-2 py-1 text-center font-bold" title="Sổ riêng: cô yêu cầu soạn · dò bài chưa thuộc · chưa hiểu bài tập">Sổ riêng</th>
              </tr>
            </thead>
            <tbody>
              {m.students.map((r) => (
                <tr key={r.id} data-testid="monitoring-row">
                  <td className="sticky left-0 z-10 px-2 py-1" style={{ background: C.white }}>
                    <Link to={`/app/classes/${classId}/students/${r.id}`} className="font-extrabold underline-offset-2 hover:underline" style={{ color: C.ink }} title="Mở hồ sơ học tập">{r.name}</Link>
                    <div className="text-xs" style={{ color: C.muted }}>@{r.username}</div>
                  </td>
                  {r.cells.map((c) => {
                    const s = CELL_STYLE[c.status]
                    return (
                      <td key={c.date} className="rounded-xl px-2 py-1 text-center font-extrabold tabular-nums"
                        style={{ background: s.background, color: s.color, border: s.border }}
                        title={`${s.label}: đúng ${c.correct}/${c.total} từ, đã làm ${c.answered}, đã thuộc ${c.mastered}`}
                        data-status={c.status}
                      >
                        {c.correct}/{c.total}
                      </td>
                    )
                  })}
                  <td className="px-2 py-1 font-semibold" style={{ color: r.needsNudge ? C.coral : C.ink }}>{lastStudiedLabel(r.daysSinceStudy)}</td>
                  <td className="px-2 py-1 text-center tabular-nums" style={{ color: C.ink }}>{r.studyDaysInRange}</td>
                  <td className="px-2 py-1 text-center tabular-nums" style={{ color: C.ink }}>{r.minutesInRange}</td>
                  <td className="px-2 py-1 text-center font-bold tabular-nums" style={{ color: C.ink }}>{percent(r.accuracyInRange)}</td>
                  <td className="px-2 py-1 text-center tabular-nums" style={{ color: C.ink }}>{r.mastered}/{r.totalWords}</td>
                  <td className="px-2 py-1 text-center tabular-nums" style={{ color: r.dueNow ? C.coral : C.ink }}>{r.dueNow}</td>
                  <td className="whitespace-nowrap px-2 py-1 text-center tabular-nums" style={{ color: C.ink }}>
                    {STUDENT_KINDS.map((k) => <span key={k} className="mr-1.5" title={KIND_INFO[k].label}>{KIND_INFO[k].emoji}{r.notebook[k]}</span>)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap gap-2 text-xs font-bold" style={{ color: C.muted }}>
          {(Object.keys(CELL_STYLE) as Cell['status'][]).map((k) => (
            <span key={k} className="inline-flex items-center gap-1">
              <span className="inline-block h-4 w-6 rounded" style={{ background: CELL_STYLE[k].background, border: CELL_STYLE[k].border }} />
              {CELL_STYLE[k].label}
            </span>
          ))}
          <span>· Ô = số từ đã trả lời đúng / tổng từ của ngày (gồm sổ riêng của em).</span>
        </div>
      </Card>

      <Card className="space-y-3">
        <h3 className="text-lg font-black" style={{ color: C.ink }}>😵 Từ cả lớp hay sai</h3>
        {m.hardWords.length === 0 ? (
          <p style={{ color: C.muted }}>Chưa có từ nào bị sai nhiều (chỉ tính từ có ít nhất 3 lượt trả lời).</p>
        ) : (
          <table className="w-full text-left text-sm" data-testid="hard-words">
            <thead><tr style={{ color: C.muted }}><th className="py-1">Từ</th><th className="py-1">Ngày học</th><th className="py-1 text-center">Sai / lượt</th><th className="py-1 text-center">Số em sai</th></tr></thead>
            <tbody>
              {m.hardWords.map((h) => (
                <tr key={h.wordId} style={{ borderTop: `1px solid ${C.line}` }}>
                  <td className="py-1.5"><b style={{ color: C.ink }}>{h.word}</b> <span style={{ color: C.muted }}>{h.meaning}</span></td>
                  <td className="py-1.5" style={{ color: C.muted }}>{shortDayLabel(h.date)}</td>
                  <td className="py-1.5 text-center font-bold tabular-nums" style={{ color: C.danger }}>{h.wrong}/{h.answers} ({percent(h.wrongRate)})</td>
                  <td className="py-1.5 text-center tabular-nums" style={{ color: C.ink }}>{h.studentsWrong}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </>
  )
}

function Stat({ label, value, warn = false }: { label: string; value: string; warn?: boolean }) {
  return (
    <Card className="space-y-1 p-4">
      <div className="text-xs font-bold uppercase tracking-wide" style={{ color: C.muted }}>{label}</div>
      <div className="text-3xl font-black tabular-nums" style={{ color: warn ? C.coral : C.ink }}>{value}</div>
    </Card>
  )
}
