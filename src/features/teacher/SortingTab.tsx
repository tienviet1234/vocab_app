import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, Btn, Card, Spinner } from '@/components/ui'
import { C } from '@/constants/colors'
import { errorMessage } from '@/lib/api'
import { useSubmit } from '@/lib/useSubmit'
import { classService, type ClassStudent, type TeacherClassDetail } from '@/lib/services'
import { posSortService, type SortReportData } from '@/lib/posSortService'
import { groupService } from '@/lib/groupService'
import { shortDayLabel } from '@/business/lessonDays'
import { POS_CODES, POS_INFO, type PosCode } from '../../../server/src/utils/dictionaryRules'
import { cleanPosBoxes, POS_BOXES_LIMITS } from '../../../server/src/utils/posSortRules'
import { GroupWords } from '@/features/groups/GroupWords'

type Range = '7' | '14' | '30'
const posName = (p: PosCode) => `${POS_INFO[p].label} (${POS_INFO[p].abbr})`
const posNames = (list: readonly PosCode[]) => list.map(posName).join(' / ')

/** Teacher › class › "🧩 Loại từ & nhóm": exercise boxes, sorting results, students' own groups (look only). */
export function SortingTab({ cls }: { cls: TeacherClassDetail }) {
  return (
    <div className="space-y-5">
      <BoxesCard cls={cls} />
      <ReportCard classId={cls.id} />
      <GroupsCard classId={cls.id} students={cls.students} />
    </div>
  )
}

function BoxesCard({ cls }: { cls: TeacherClassDetail }) {
  const qc = useQueryClient()
  const [picked, setPicked] = useState<PosCode[]>(cls.posBoxes)
  const { run, busy, error } = useSubmit()
  const [saved, setSaved] = useState(false)
  const valid = cleanPosBoxes(picked)
  const changed = picked.join() !== cls.posBoxes.join()
  const toggle = (p: PosCode) => { setSaved(false); setPicked((list) => (list.includes(p) ? list.filter((x) => x !== p) : [...list, p])) }

  return (
    <Card className="space-y-3">
      <div>
        <h3 className="text-xl font-black" style={{ color: C.ink }}>🧩 Bài “Xếp loại từ” của lớp</h3>
        <p className="text-sm" style={{ color: C.muted }}>
          Học sinh xếp từng từ của buổi học vào các hộp dưới đây; app chấm đúng/sai theo loại từ của từ (sửa ở tab Từ vựng).
          Chọn {POS_BOXES_LIMITS.min}–{POS_BOXES_LIMITS.max} hộp, theo thứ tự bấm.
        </p>
      </div>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Các hộp loại từ của lớp">
        {POS_CODES.map((p) => {
          const at = picked.indexOf(p)
          return (
            <button key={p} type="button" aria-pressed={at >= 0} onClick={() => toggle(p)}
              className="rounded-xl px-3 py-2 text-sm font-bold"
              style={{ background: at >= 0 ? C.mintSoft : C.white, color: at >= 0 ? C.mint : C.muted, border: `2px solid ${at >= 0 ? C.mint : C.line}` }}>
              {at >= 0 ? `${at + 1}. ` : ''}{posName(p)}
            </button>
          )
        })}
      </div>
      {!valid && <p className="text-sm font-bold" style={{ color: C.danger }}>Chọn từ {POS_BOXES_LIMITS.min} đến {POS_BOXES_LIMITS.max} hộp.</p>}
      {error && <Alert>{error}</Alert>}
      {saved && !changed && <Alert kind="success">Đã lưu. Từ giờ học sinh xếp vào: {posNames(cls.posBoxes)}. Kết quả đã làm trước đó giữ nguyên.</Alert>}
      {changed && (
        <div className="flex flex-wrap items-center gap-2">
          <Btn disabled={busy || !valid} onClick={() => run(async () => {
            await classService.update(cls.id, { posBoxes: valid! })
            await qc.invalidateQueries({ queryKey: ['class', cls.id] })
            await qc.invalidateQueries({ queryKey: ['pos-sort-report', cls.id] })
            setSaved(true)
          })}>{busy ? 'Đang lưu...' : 'Lưu các hộp'}</Btn>
          <Btn kind="ghost" onClick={() => setPicked(cls.posBoxes)}>Hủy</Btn>
        </div>
      )}
    </Card>
  )
}

function ReportCard({ classId }: { classId: string }) {
  const [range, setRange] = useState<Range>('14')
  const q = useQuery({ queryKey: ['pos-sort-report', classId, range], queryFn: () => posSortService.report(classId, range), refetchOnMount: 'always' })
  return (
    <Card className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-xl font-black" style={{ color: C.ink }}>📋 Kết quả xếp loại từ</h3>
        <div className="flex gap-1" role="radiogroup" aria-label="Khoảng thời gian xếp loại từ">
          {(['7', '14', '30'] as const).map((d) => (
            <button key={d} type="button" role="radio" aria-checked={range === d} onClick={() => setRange(d)}
              className="rounded-xl px-3 py-1.5 text-sm font-extrabold"
              style={{ background: range === d ? C.brand : C.white, color: range === d ? C.white : C.ink, border: `2px solid ${range === d ? C.brand : C.line}` }}>
              {d} ngày
            </button>
          ))}
        </div>
      </div>
      {q.isLoading ? <Spinner label="Đang tổng hợp..." /> : q.isError || !q.data ? <Alert>{errorMessage(q.error)}</Alert> : <ReportBody r={q.data} />}
    </Card>
  )
}

function ReportBody({ r }: { r: SortReportData }) {
  const [open, setOpen] = useState<string | null>(null)
  return (
    <div className="space-y-4">
      {r.unsortable.count > 0 && (
        <Alert kind="info">
          {r.unsortable.count} từ của lớp chưa có loại từ thuộc các hộp nên không có trong bài
          {r.unsortable.examples.length ? ` (VD: ${r.unsortable.examples.slice(0, 8).join(', ')})` : ''}. Sửa loại từ ở tab Từ vựng nếu muốn đưa vào.
        </Alert>
      )}
      {!r.totals.answers ? (
        <p className="font-semibold" style={{ color: C.muted }}>Chưa em nào làm bài xếp loại từ trong {r.rangeDays} ngày qua.</p>
      ) : (
        <>
          <p className="font-bold" style={{ color: C.ink }}>
            Cả lớp: {r.totals.answers} lần xếp, đúng {Math.round((r.totals.correct / r.totals.answers) * 100)}%.
          </p>
          {r.confusedWords.length > 0 && (
            <section className="space-y-1">
              <h4 className="font-extrabold" style={{ color: C.coral }}>Từ cả lớp hay xếp nhầm</h4>
              <ul className="space-y-1 text-sm" aria-label="Từ cả lớp hay xếp nhầm">
                {r.confusedWords.map((w) => (
                  <li key={w.wordId} style={{ color: C.ink }}>
                    <b>{w.word}</b> — đúng là {posNames(w.expected)}; {w.studentsWrong} em nhầm ({w.wrong}/{w.answers} lần)
                    {w.commonWrongChoice ? <>, hay chọn nhầm <b>{POS_INFO[w.commonWrongChoice].label}</b></> : null}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[520px] text-left text-sm" aria-label="Kết quả xếp loại từ từng em">
          <thead>
            <tr style={{ color: C.muted }}>
              <th className="px-2 py-1 font-bold">Học sinh</th>
              <th className="px-2 py-1 font-bold">Lần xếp</th>
              <th className="px-2 py-1 font-bold">Đúng</th>
              <th className="px-2 py-1 font-bold">Còn sai</th>
              <th className="px-2 py-1 font-bold">Gần nhất</th>
              <th className="px-2 py-1" />
            </tr>
          </thead>
          <tbody>
            {r.students.map((s) => (
              <StudentRow key={s.id} s={s} open={open === s.id} onToggle={() => setOpen(open === s.id ? null : s.id)} />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function StudentRow({ s, open, onToggle }: { s: SortReportData['students'][number]; open: boolean; onToggle: () => void }) {
  return (
    <>
      <tr style={{ borderTop: `1px solid ${C.line}` }}>
        <td className="px-2 py-1 font-bold" style={{ color: C.ink }}>{s.name}</td>
        <td className="px-2 py-1" style={{ color: C.ink }}>{s.answers}</td>
        <td className="px-2 py-1 font-bold" style={{ color: s.accuracy === null ? C.muted : s.accuracy >= 80 ? C.mint : s.accuracy >= 50 ? C.ink : C.coral }}>
          {s.accuracy === null ? '—' : `${s.accuracy}%`}
        </td>
        <td className="px-2 py-1 font-bold" style={{ color: s.stillWrong ? C.coral : C.muted }}>{s.stillWrong}</td>
        <td className="px-2 py-1" style={{ color: C.muted }}>{s.lastDay ? shortDayLabel(s.lastDay) : 'chưa làm'}</td>
        <td className="px-2 py-1 text-right">
          {s.mistakes.length > 0 && (
            <button type="button" onClick={onToggle} aria-expanded={open} className="text-xs font-bold underline" style={{ color: C.brand }}
              aria-label={`${open ? 'Ẩn' : 'Xem'} từ ${s.name} xếp sai`}>
              {open ? 'Ẩn' : `Xem ${s.mistakes.length} từ sai`}
            </button>
          )}
        </td>
      </tr>
      {open && (
        <tr>
          <td colSpan={6} className="px-2 pb-2">
            <ul className="space-y-1 rounded-xl p-2 text-sm" style={{ background: C.bg }} aria-label={`Từ ${s.name} xếp sai`}>
              {s.mistakes.map((m) => (
                <li key={m.wordId} style={{ color: C.ink }}>
                  {m.fixed ? '✅' : '❌'} <b>{m.word}</b>: em chọn {m.chosen.map((c) => POS_INFO[c].label).join(', ')} — đúng là {posNames(m.expected)}
                  <span style={{ color: C.muted }}> · sai {m.wrongCount} lần · {m.fixed ? 'đã xếp đúng lại' : 'chưa sửa'} · {shortDayLabel(m.lastDay)}</span>
                </li>
              ))}
            </ul>
          </td>
        </tr>
      )}
    </>
  )
}

function GroupsCard({ classId, students }: { classId: string; students: ClassStudent[] }) {
  const [studentId, setStudentId] = useState('')
  const q = useQuery({ queryKey: ['word-groups', classId, studentId], queryFn: () => groupService.list(classId, studentId), enabled: !!studentId, refetchOnMount: 'always' })
  return (
    <Card className="space-y-3">
      <div>
        <h3 className="text-xl font-black" style={{ color: C.ink }}>📂 Nhóm từ học sinh tự đặt</h3>
        <p className="text-sm" style={{ color: C.muted }}>Các em tự xếp từ vào nhóm để học; cô chỉ xem, không sửa được.</p>
      </div>
      <select aria-label="Xem nhóm từ của học sinh" value={studentId} onChange={(e) => setStudentId(e.target.value)}
        className="rounded-2xl px-3 py-2 font-semibold" style={{ border: `2px solid ${C.line}`, color: C.ink, background: C.white }}>
        <option value="">— Chọn học sinh —</option>
        {students.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
      </select>
      {!studentId ? null : q.isLoading ? <Spinner /> : q.isError ? <Alert>{errorMessage(q.error)}</Alert> : !q.data?.length ? (
        <p className="text-sm font-semibold" style={{ color: C.muted }}>Em này chưa tạo nhóm từ nào.</p>
      ) : (
        <div className="space-y-3">
          {q.data.map((g) => (
            <section key={g.id} className="rounded-2xl p-3" style={{ border: `2px solid ${C.line}` }}>
              <div className="font-black" style={{ color: C.ink }}>{g.emoji} {g.name} <span className="text-sm" style={{ color: C.muted }}>({g.words.length} từ)</span></div>
              <GroupWords words={g.words} emptyText="Nhóm chưa có từ nào." />
            </section>
          ))}
        </div>
      )}
    </Card>
  )
}
