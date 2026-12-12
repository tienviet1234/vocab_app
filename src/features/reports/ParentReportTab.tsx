import { useEffect, useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, Btn, Card, Spinner, TextArea } from '@/components/ui'
import { C } from '@/constants/colors'
import { errorMessage } from '@/lib/api'
import type { TeacherClassDetail } from '@/lib/services'
import { reportService, type ReportLink } from '@/lib/reportService'
import { useSubmit } from '@/lib/useSubmit'
import { TONE } from '@/features/homework/homeworkStyles'
import { LINK_STATE, dayMonthVN, parentMessage, reportUrl, viewsText } from '@/business/reportView'
import {
  DEFAULT_SECTIONS, REPORT_LIMITS, REPORT_PERIODS, REPORT_SECTIONS, SECTION_INFO, childName, pickSections, reportRequestProblem,
  type ReportPeriod, type ReportSection,
} from '../../../server/src/utils/reportRules'
import { ProgressReportView } from './ProgressReportView'

const PERIOD_LABEL: Record<ReportPeriod, string> = { 7: '7 ngày qua', 14: '2 tuần qua', 30: '30 ngày qua' }

/**
 * Teacher › class › "👪 Phụ huynh": the teacher decides what parents get — which children,
 * which period, which parts, a note — sees the exact page first, then gets one private
 * view-only link per child to send herself. Links work 7 days and can be taken back.
 */
export function ParentReportTab({ cls }: { cls: TeacherClassDetail }) {
  const qc = useQueryClient()
  const [chosen, setChosen] = useState<string[]>([])
  const [days, setDays] = useState<ReportPeriod>(7)
  const [sections, setSections] = useState<ReportSection[]>([...DEFAULT_SECTIONS])
  const [note, setNote] = useState('')
  const [previewOf, setPreviewOf] = useState<string | null>(null)
  const [made, setMade] = useState<ReportLink[]>([])
  const { run, busy, error, setError } = useSubmit()
  const links = useQuery({ queryKey: ['progress-reports', cls.id], queryFn: () => reportService.list(cls.id) })

  // The preview follows the selection: the chosen child, else the first chosen.
  const previewId = previewOf && chosen.includes(previewOf) ? previewOf : chosen[0] ?? null
  const preview = useQuery({
    queryKey: ['progress-preview', cls.id, previewId, days],
    queryFn: () => reportService.preview(cls.id, previewId!, days),
    enabled: !!previewId,
  })
  const page = useMemo(() => (preview.data ? pickSections(preview.data, sections, note) : null), [preview.data, sections, note])

  const toggle = (id: string) => setChosen((xs) => (xs.includes(id) ? xs.filter((x) => x !== id) : [...xs, id]))
  const toggleSection = (s: ReportSection) =>
    setSections((xs) => (xs.includes(s) ? xs.filter((x) => x !== s) : REPORT_SECTIONS.filter((x) => x === s || xs.includes(x))))
  const allChosen = chosen.length === cls.students.length && cls.students.length > 0

  const create = () => {
    const issue = reportRequestProblem({ sections, note, studentIds: chosen })
    if (issue) { setError(issue); return }
    void run(async () => {
      const out = await reportService.create(cls.id, { studentIds: chosen, days, sections, note: note.trim() })
      setMade(out)
      await qc.invalidateQueries({ queryKey: ['progress-reports', cls.id] })
    })
  }

  if (!cls.students.length) return <Card><p className="font-semibold" style={{ color: C.muted }}>Lớp chưa có học sinh nào.</p></Card>

  return (
    <div className="space-y-5">
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:items-start">
        <Card className="space-y-5">
          <div className="space-y-1">
            <h2 className="text-xl font-black" style={{ color: C.ink }}>👪 Phiếu tiến độ gửi phụ huynh</h2>
            <p className="text-sm font-semibold" style={{ color: C.muted }}>
              Cô chọn em, chọn mục, xem trước rồi tạo link. Mỗi em có link riêng, chỉ xem được, không cần tài khoản, mở được {REPORT_LIMITS.linkDays} ngày.
              Phiếu không có xếp hạng hay tên bạn khác.
            </p>
          </div>

          <fieldset className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <legend className="font-black" style={{ color: C.ink }}>Gửi cho phụ huynh của</legend>
              <Btn size="sm" kind="ghost" onClick={() => setChosen(allChosen ? [] : cls.students.map((s) => s.id))}>{allChosen ? 'Bỏ chọn hết' : `Chọn cả lớp (${cls.students.length})`}</Btn>
            </div>
            <ul className="flex flex-wrap gap-2" data-testid="report-students">
              {cls.students.map((s) => {
                const on = chosen.includes(s.id)
                return (
                  <li key={s.id}>
                    <button
                      type="button" aria-pressed={on} onClick={() => toggle(s.id)}
                      className="rounded-full px-3 py-1.5 text-sm font-extrabold transition hover:brightness-[0.96]"
                      style={{ background: on ? C.brand : C.white, color: on ? C.white : C.ink, border: `2px solid ${on ? C.brand : C.line}` }}
                    >
                      {on ? '✓ ' : ''}{s.name}
                    </button>
                  </li>
                )
              })}
            </ul>
          </fieldset>

          <fieldset className="space-y-2">
            <legend className="font-black" style={{ color: C.ink }}>Khoảng thời gian</legend>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Khoảng thời gian">
              {REPORT_PERIODS.map((p) => (
                <button
                  key={p} type="button" role="radio" aria-checked={days === p} onClick={() => setDays(p)}
                  className="rounded-full px-3 py-1.5 text-sm font-extrabold transition hover:brightness-[0.96]"
                  style={{ background: days === p ? C.brandSoft : C.white, color: days === p ? C.brand : C.ink, border: `2px solid ${days === p ? C.brand : C.line}` }}
                >
                  {PERIOD_LABEL[p]}
                </button>
              ))}
            </div>
          </fieldset>

          <fieldset className="space-y-2">
            <legend className="font-black" style={{ color: C.ink }}>Phiếu có những gì</legend>
            <ul className="grid gap-2 sm:grid-cols-2">
              {REPORT_SECTIONS.map((s) => {
                const on = sections.includes(s)
                const info = SECTION_INFO[s]
                return (
                  <li key={s}>
                    <label className="flex h-full cursor-pointer items-start gap-2 rounded-2xl p-3" style={{ background: on ? C.brandSoft : C.white, border: `2px solid ${on ? C.brand : C.line}` }}>
                      <input type="checkbox" checked={on} onChange={() => toggleSection(s)} className="mt-1 h-4 w-4 shrink-0" style={{ accentColor: C.brand }} />
                      <span className="min-w-0">
                        <span className="block font-extrabold" style={{ color: on ? C.brand : C.ink }}>{info.emoji} {info.label}</span>
                        <span className="block text-sm" style={{ color: C.muted }}>{info.hint}</span>
                      </span>
                    </label>
                  </li>
                )
              })}
            </ul>
          </fieldset>

          <TextArea
            label="Lời nhắn của cô (không bắt buộc)" value={note} onChange={(e) => setNote(e.target.value)} rows={3}
            maxLength={REPORT_LIMITS.note} placeholder="VD: Tuần này con học đều, nhắc con ôn lại các từ chưa thuộc nhé ạ."
            hint={chosen.length > 1 ? 'Cùng một lời nhắn cho mọi em đã chọn.' : undefined}
          />

          <div className="flex flex-wrap items-center gap-3">
            <Btn onClick={create} disabled={busy || !chosen.length}>{busy ? 'Đang tạo...' : chosen.length ? `🔗 Tạo ${chosen.length} phiếu` : '🔗 Tạo phiếu'}</Btn>
            {!chosen.length && <span className="text-sm font-bold" style={{ color: C.muted }}>Chọn ít nhất 1 em.</span>}
          </div>
          {error && <Alert>{error}</Alert>}
        </Card>

        <section className="space-y-3 lg:sticky lg:top-4" aria-label="Xem trước">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-black" style={{ color: C.ink }}>👀 Phụ huynh sẽ thấy đúng như dưới đây</h2>
            {chosen.length > 1 && (
              <select
                aria-label="Xem trước phiếu của" value={previewId ?? ''} onChange={(e) => setPreviewOf(e.target.value)}
                className="rounded-xl px-3 py-1.5 text-sm font-bold" style={{ border: `2px solid ${C.line}`, color: C.ink, background: C.white }}
              >
                {chosen.map((id) => <option key={id} value={id}>{cls.students.find((s) => s.id === id)?.name}</option>)}
              </select>
            )}
          </div>
          <div className="rounded-3xl p-2 sm:p-3" style={{ background: C.bg, border: `2px dashed ${C.line}` }} data-testid="report-preview">
            {!previewId ? (
              <p className="p-6 text-center font-semibold" style={{ color: C.muted }}>Chọn một em để xem trước phiếu.</p>
            ) : preview.isLoading ? (
              <Spinner label="Đang soạn phiếu..." />
            ) : preview.isError || !page ? (
              <Alert>{errorMessage(preview.error, 'Chưa soạn được phiếu xem trước.')}</Alert>
            ) : (
              <ProgressReportView data={page} />
            )}
          </div>
        </section>
      </div>

      {made.length > 0 && <MadeLinks links={made} onClose={() => setMade([])} />}
      <LinkHistory links={links.data} loading={links.isLoading} error={links.error} classId={cls.id} />
    </div>
  )
}

/** Copies text; on browsers without the clipboard API it falls back to a hidden textarea. */
async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const t = Object.assign(document.createElement('textarea'), { value: text })
    t.style.position = 'fixed'; t.style.opacity = '0'
    document.body.appendChild(t); t.select()
    const ok = document.execCommand('copy')
    t.remove()
    return ok
  }
}

function CopyButtons({ link }: { link: ReportLink }) {
  const [copied, setCopied] = useState<'msg' | 'url' | 'fail' | null>(null)
  const url = reportUrl(window.location.origin, link.token)
  useEffect(() => {
    if (!copied) return
    const t = window.setTimeout(() => setCopied(null), 2500)
    return () => window.clearTimeout(t)
  }, [copied])
  const copy = async (what: 'msg' | 'url') => setCopied((await copyText(what === 'msg' ? parentMessage(childName(link.studentName), url, link.expiresAt) : url)) ? what : 'fail')
  return (
    <span className="flex flex-wrap items-center gap-2">
      <Btn size="sm" onClick={() => void copy('msg')}>{copied === 'msg' ? '✓ Đã chép lời nhắn' : '📋 Chép lời nhắn gửi Zalo'}</Btn>
      <Btn size="sm" kind="soft" onClick={() => void copy('url')}>{copied === 'url' ? '✓ Đã chép link' : 'Chép link'}</Btn>
      <a href={url} target="_blank" rel="noreferrer" className="text-sm font-extrabold underline underline-offset-4" style={{ color: C.brand }}>Mở xem</a>
      {copied === 'fail' && <span className="text-sm font-bold" style={{ color: C.danger }} role="alert">Máy không cho chép — giữ tay vào link để chép.</span>}
    </span>
  )
}

function MadeLinks({ links, onClose }: { links: ReportLink[]; onClose: () => void }) {
  return (
    <Card className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-black" style={{ color: C.ink }}>✅ Đã tạo {links.length} phiếu — gửi cho từng phụ huynh</h2>
        <Btn size="sm" kind="ghost" onClick={onClose}>Đóng</Btn>
      </div>
      <p className="text-sm font-semibold" style={{ color: C.muted }}>
        Bấm "Chép lời nhắn" rồi dán vào Zalo của đúng phụ huynh. Link mở được đến hết ngày {dayMonthVN(links[0].expiresAt)}; gửi nhầm thì thu hồi ở danh sách bên dưới.
      </p>
      <ul className="divide-y" style={{ borderColor: C.line }} data-testid="made-links">
        {links.map((l) => (
          <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5" style={{ borderColor: C.line }}>
            <span className="font-extrabold" style={{ color: C.ink }}>{l.studentName}</span>
            <CopyButtons link={l} />
          </li>
        ))}
      </ul>
    </Card>
  )
}

function LinkHistory({ links, loading, error, classId }: { links?: ReportLink[]; loading: boolean; error: unknown; classId: string }) {
  const qc = useQueryClient()
  const { run, busy, error: revokeError } = useSubmit()
  if (loading) return <Spinner />
  if (error && !links) return <Alert>{errorMessage(error, 'Không tải được danh sách phiếu đã gửi.')}</Alert>
  if (!links?.length) return null
  const revoke = (l: ReportLink) => {
    if (!window.confirm(`Thu hồi phiếu của ${l.studentName}? Phụ huynh sẽ không mở được link này nữa.`)) return
    void run(async () => {
      await reportService.revoke(l.id)
      await qc.invalidateQueries({ queryKey: ['progress-reports', classId] })
    })
  }
  return (
    <Card className="space-y-3">
      <h2 className="text-xl font-black" style={{ color: C.ink }}>🗂️ Phiếu đã tạo ({links.length})</h2>
      {revokeError && <Alert>{revokeError}</Alert>}
      <ul className="divide-y" style={{ borderColor: C.line }} data-testid="report-history">
        {links.map((l) => {
          const st = LINK_STATE[l.state]
          return (
            <li key={l.id} className="space-y-2 py-3" style={{ borderColor: C.line }}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="min-w-0">
                  <span className="block font-extrabold" style={{ color: C.ink }}>{l.studentName}</span>
                  <span className="block text-sm font-semibold" style={{ color: C.muted }}>
                    Tạo {dayMonthVN(l.createdAt)} · {PERIOD_LABEL[l.periodDays as ReportPeriod] ?? `${l.periodDays} ngày`} · {l.sections.map((s) => SECTION_INFO[s].emoji).join(' ') || 'chỉ lời nhắn'} · {viewsText(l.views)}
                  </span>
                </span>
                <span className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full px-2.5 py-0.5 text-sm font-extrabold whitespace-nowrap" style={TONE[st.tone]}>
                    {st.label}{l.state === 'active' ? ` đến ${dayMonthVN(l.expiresAt)}` : ''}
                  </span>
                  {l.state === 'active' && <Btn size="sm" kind="danger" onClick={() => revoke(l)} disabled={busy}>Thu hồi</Btn>}
                </span>
              </div>
              {l.state === 'active' && <CopyButtons link={l} />}
            </li>
          )
        })}
      </ul>
    </Card>
  )
}
