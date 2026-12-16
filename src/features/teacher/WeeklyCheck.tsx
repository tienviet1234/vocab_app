import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Alert, Card, Spinner } from '@/components/ui'
import { C } from '@/constants/colors'
import { errorMessage } from '@/lib/api'
import { monitoringService } from '@/lib/monitoringService'
import { slippingBadge, weekCells, weekOptionLabel, type RecordWeek, type WeeklyRow } from '@/business/weeklyView'
import { SLIP_ACCURACY_DROP, SLIP_IDLE_DAYS, SLIP_MIN_ANSWERS, SLIP_OWED, SLIP_STUDY_DAYS_DROP } from '../../../server/src/utils/weeklyRules'

const RULES = `App báo khi em có 1 trong 4 dấu hiệu: số ngày học giảm từ ${SLIP_STUDY_DAYS_DROP} ngày trở lên so với tuần trước; `
  + `tỉ lệ đúng giảm từ ${Math.round(SLIP_ACCURACY_DROP * 100)}% trở lên, ví dụ 90% còn 75% (chỉ so khi cả 2 tuần em trả lời ít nhất ${SLIP_MIN_ANSWERS} câu); `
  + `${SLIP_IDLE_DAYS} ngày liền không học; còn nợ từ ${SLIP_OWED} bài tập khi hết tuần.`

/** "📉 2 em đang tụt" on the teacher's class card (last week; nothing when nobody). */
export function SlippingBadge({ classId }: { classId: string }) {
  const q = useQuery({ queryKey: ['weekly-checks', classId, ''], queryFn: () => monitoringService.weekly(classId) })
  const text = slippingBadge(q.data?.rows.filter((r) => r.reasons.length).length ?? 0)
  if (!text) return null
  return <div className="mt-2 inline-block rounded-full px-3 py-1 text-sm font-extrabold" style={{ background: C.coralSoft, color: C.ink }} data-testid="slipping-badge">{text}</div>
}

/** Teacher › class › "📊 Theo dõi": last week's check, who is "đang tụt" and why. Teacher only. */
export function WeeklyCheckCard({ classId }: { classId: string }) {
  const [week, setWeek] = useState('')
  const [all, setAll] = useState(false)
  const q = useQuery({ queryKey: ['weekly-checks', classId, week], queryFn: () => monitoringService.weekly(classId, week || undefined) })
  const d = q.data
  const slipping = d?.rows.filter((r) => r.reasons.length) ?? []

  return (
    <Card className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-lg font-black" style={{ color: C.ink }} id="weekly-title">📉 Kiểm tra tuần{d ? ` ${d.label}` : ''}</h3>
        {d && d.weeks.length > 1 && (
          <select aria-label="Chọn tuần" value={d.week} onChange={(e) => setWeek(e.target.value)} data-testid="weekly-week"
            className="rounded-xl px-3 py-1.5 text-sm font-bold" style={{ border: `2px solid ${C.line}`, color: C.ink, background: C.white }}>
            {d.weeks.map((w) => <option key={w.week} value={w.week}>{weekOptionLabel(w)}</option>)}
          </select>
        )}
      </div>
      <p className="text-sm" style={{ color: C.muted }}>
        App tự chụp số liệu mỗi sáng thứ Hai và so với tuần trước. Chỉ cô thấy, các em không thấy. Số liệu tuần đã chụp được giữ nguyên làm bằng chứng.
      </p>
      {q.isLoading ? <Spinner label="Đang kiểm tra tuần..." /> : q.isError || !d ? <Alert>{errorMessage(q.error)}</Alert> : (
        <div className="space-y-3" data-testid="weekly-check" aria-labelledby="weekly-title">
          {!d.rows.length ? (
            <p className="font-semibold" style={{ color: C.muted }}>Chưa có số liệu tuần nào: lớp chưa có em nào học trọn 1 tuần.</p>
          ) : slipping.length ? (
            <ul className="space-y-2" data-testid="weekly-slipping">
              {slipping.map((r) => (
                <li key={r.studentId} className="rounded-2xl p-3" style={{ background: C.coralSoft }} data-testid="weekly-slipping-row" data-student={r.studentId}>
                  <StudentName r={r} classId={classId} />
                  <ul className="mt-1 flex flex-wrap gap-1.5">
                    {r.reasons.map((x) => (
                      <li key={x.code} className="rounded-full px-2.5 py-0.5 text-sm font-bold" style={{ background: C.white, color: C.ink }}>{x.text}</li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          ) : (
            <p className="rounded-2xl px-3 py-2 font-bold" style={{ background: C.mintSoft, color: C.ink }} data-testid="weekly-none">✅ Tuần này không em nào tụt.</p>
          )}
          <p className="text-xs" style={{ color: C.muted }}>{RULES}</p>
          {d.rows.length > 0 && (
            <button type="button" onClick={() => setAll((v) => !v)} aria-expanded={all} className="text-sm font-extrabold underline-offset-2 hover:underline" style={{ color: C.brand }}>
              {all ? 'Ẩn số liệu cả lớp' : `Xem số liệu cả lớp (${d.rows.length} em)`}
            </button>
          )}
          {all && <WeekTable rows={d.rows} classId={classId} />}
        </div>
      )}
    </Card>
  )
}

function StudentName({ r, classId }: { r: Pick<WeeklyRow, 'studentId' | 'name' | 'inClass'>; classId: string }) {
  return (
    <span>
      <Link to={`/app/classes/${classId}/students/${r.studentId}`} className="font-extrabold underline-offset-2 hover:underline" style={{ color: C.ink }} title="Mở hồ sơ học tập">{r.name}</Link>
      {!r.inClass && <span className="ml-1 text-sm" style={{ color: C.muted }}>(đã rời lớp)</span>}
    </span>
  )
}

const HEAD = ['Ngày có học', 'Phút', 'Trả lời đúng', 'Từ đã thuộc', 'Nợ bài']

function WeekTable({ rows, classId }: { rows: WeeklyRow[]; classId: string }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-max text-left text-sm" data-testid="weekly-table">
        <thead>
          <tr style={{ color: C.muted }}>
            <th className="py-1 pr-3 font-bold">Học sinh</th>
            {HEAD.map((h) => <th key={h} className="py-1 pr-3 font-bold">{h}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const c = weekCells(r)
            return (
              <tr key={r.studentId} style={{ borderTop: `1px solid ${C.line}` }}>
                <td className="py-1.5 pr-3">{r.reasons.length ? '📉 ' : ''}<StudentName r={r} classId={classId} /></td>
                {[c.studyDays, c.minutes, c.accuracy, c.mastered, c.owed].map((v, i) => (
                  <td key={HEAD[i]} className="py-1.5 pr-3 tabular-nums" style={{ color: C.ink }}>{v}</td>
                ))}
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

/** The student's record: every weekly check, newest first. */
export function RecordWeeks({ weeks }: { weeks: RecordWeek[] }) {
  if (!weeks.length) return <p className="font-semibold" style={{ color: C.muted }}>Chưa có tuần nào được kiểm tra (app chụp số liệu mỗi sáng thứ Hai).</p>
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-max text-left text-sm" data-testid="record-weeks">
        <thead>
          <tr style={{ color: C.muted }}>
            <th className="py-1 pr-3 font-bold">Tuần</th>
            {HEAD.map((h) => <th key={h} className="py-1 pr-3 font-bold">{h}</th>)}
            <th className="py-1 font-bold">Đang tụt?</th>
          </tr>
        </thead>
        <tbody>
          {weeks.map((w) => {
            const c = weekCells(w)
            return (
              <tr key={w.week} style={{ borderTop: `1px solid ${C.line}` }}>
                <td className="py-1.5 pr-3 font-bold" style={{ color: C.ink }}>{w.label}</td>
                {[c.studyDays, c.minutes, c.accuracy, c.mastered, c.owed].map((v, i) => (
                  <td key={HEAD[i]} className="py-1.5 pr-3 tabular-nums" style={{ color: C.ink }}>{v}</td>
                ))}
                <td className="py-1.5" style={{ color: w.reasons.length ? C.coral : C.muted }}>
                  {w.reasons.length ? w.reasons.map((r) => r.text).join('; ') : 'Không'}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
