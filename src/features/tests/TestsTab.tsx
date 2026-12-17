import { useMemo, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, Btn, Card, Field, Spinner } from '@/components/ui'
import { C } from '@/constants/colors'
import { errorMessage } from '@/lib/api'
import { downloadWorkbook } from '@/lib/excelFile'
import { useSubmit } from '@/lib/useSubmit'
import { vocabService } from '@/lib/vocabService'
import { testService, type CheckResult, type ResultRow as Row, type TeacherTest, type TestResults } from '@/lib/testService'
import type { TeacherClassDetail } from '@/lib/services'
import { dayLabel, dateTimeLabel } from '@/business/recordView'
import {
  STATUS_TONE, WINDOW_LABEL, datesText, defaultWindow, durationText, fromLocalInput, hoursText, kindsText, liveChip, resultSummary, scoreText, statusLabel,
  testFileName, testResultSheets, toLocalInput, type Tone,
} from '@/business/testView'
import { TEST_KINDS, TEST_KIND_LABEL, TEST_LIMITS, type TestKind, type TestWindowState } from '../../../server/src/utils/testRules'

export const TONE_STYLE: Record<Tone, { background: string; color: string }> = {
  good: { background: C.mintSoft, color: C.mintInk },
  wait: { background: C.brandSoft, color: C.brand },
  warn: { background: C.sunSoft, color: C.ink },
  bad: { background: C.coralSoft, color: C.ink },
  muted: { background: C.bg, color: C.muted },
}
const WINDOW_TONE: Record<TestWindowState, Tone> = { notOpen: 'wait', open: 'good', closed: 'muted' }
export const Chip = ({ tone, children }: { tone: Tone; children: string }) => (
  <span className="whitespace-nowrap rounded-full px-2.5 py-0.5 text-sm font-extrabold" style={TONE_STYLE[tone]}>{children}</span>
)

/** Teacher › class › "⏱️ Kiểm tra": set a timed test, watch who is doing it, results down to each answer. */
export function TestsTab({ cls }: { cls: TeacherClassDetail }) {
  const list = useQuery({ queryKey: ['tests', cls.id], queryFn: () => testService.forTeacher(cls.id),
    refetchInterval: (q) => (q.state.data?.items.some((t) => t.state === 'open') ? 5_000 : 20_000) })
  return (
    <div className="space-y-5">
      <NewTestCard classId={cls.id} />
      <Card className="space-y-3">
        <h2 className="text-xl font-black" style={{ color: C.ink }}>⏱️ Bài kiểm tra của lớp{list.data ? ` (${list.data.items.length})` : ''}</h2>
        {list.isLoading ? <Spinner /> : list.isError ? <Alert>{errorMessage(list.error)}</Alert> : list.data!.items.length === 0 ? (
          <p className="font-semibold" style={{ color: C.muted }}>Chưa có bài kiểm tra nào. Tạo bài ở trên — mỗi em làm 1 lần, máy chủ tính giờ và chấm.</p>
        ) : (
          <ul className="space-y-3" data-testid="test-list">
            {list.data!.items.map((t) => <TestRow key={t.id} t={t} students={list.data!.students} classId={cls.id} />)}
          </ul>
        )}
      </Card>
    </div>
  )
}

function NewTestCard({ classId }: { classId: string }) {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const days = useQuery({ queryKey: ['vocab-days', classId], queryFn: () => vocabService.days(classId) })
  const withWords = useMemo(() => (days.data ?? []).filter((d) => d.classCount > 0).sort((a, b) => (a.date < b.date ? 1 : -1)), [days.data])
  const [title, setTitle] = useState('')
  const [dates, setDates] = useState<string[]>([])
  const [questionCount, setQuestionCount] = useState(10)
  const [minutes, setMinutes] = useState(10)
  const [kinds, setKinds] = useState<TestKind[]>([...TEST_KINDS])
  const [mode, setMode] = useState<'inClass' | 'atHome' | 'custom' | 'room'>('inClass')
  const [opens, setOpens] = useState(() => toLocalInput(Date.now()))
  const [closes, setCloses] = useState(() => toLocalInput(defaultWindow(Date.now(), 'inClass', 10).closesAt))
  const [done, setDone] = useState<string | null>(null)
  const { run, busy, error } = useSubmit()
  const wordCount = withWords.filter((d) => dates.includes(d.date)).reduce((a, d) => a + d.classCount, 0)
  const allWords = withWords.reduce((a, d) => a + d.classCount, 0)

  const pickMode = (m: 'inClass' | 'atHome') => {
    const w = defaultWindow(Date.now(), m, minutes)
    setMode(m); setOpens(toLocalInput(w.opensAt)); setCloses(toLocalInput(w.closesAt))
  }
  const toggleDate = (d: string) => setDates((xs) => (xs.includes(d) ? xs.filter((x) => x !== d) : [...xs, d]))
  const toggleKind = (k: TestKind) => setKinds((xs) => (xs.includes(k) ? xs.filter((x) => x !== k) : [...xs, k]))

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const opensAt = fromLocalInput(opens)
    const closesAt = fromLocalInput(closes)
    const name = title.trim() || `Kiểm tra ${dates.length ? dates.map(dayLabel).join(', ') : 'từ của lớp'}`
    if (mode === 'room') {
      // Nothing runs yet: the board opens and the teacher starts the class from there.
      void run(async () => {
        const t = await testService.create(classId, { title: name, dates: [...dates].sort(), questionCount, kinds, minutes, opensAt: new Date().toISOString(), closesAt: new Date().toISOString(), room: true })
        void qc.invalidateQueries({ queryKey: ['tests', classId] })
        navigate(`/app/classes/${classId}/tests/${t.id}/phong`)
      })
      return
    }
    if (!window.confirm(`Tạo bài "${name}": ${questionCount} câu, ${minutes} phút, mở ${dateTimeLabel(opensAt)} → đóng ${dateTimeLabel(closesAt)}? Mỗi em làm 1 lần.`)) return
    void run(async () => {
      await testService.create(classId, { title: name, dates: [...dates].sort(), questionCount, kinds, minutes, opensAt: new Date(opensAt).toISOString(), closesAt: new Date(closesAt).toISOString() })
      await qc.invalidateQueries({ queryKey: ['tests', classId] })
      setDone(`Đã tạo bài "${name}". Học sinh thấy bài ở trang lớp khi tới giờ mở.`)
      setTitle('')
    })
  }

  return (
    <Card className="space-y-4">
      <div>
        <h2 className="text-xl font-black" style={{ color: C.ink }}>✨ Tạo bài kiểm tra</h2>
        <p className="text-sm font-semibold" style={{ color: C.muted }}>
          Máy chủ soạn đề riêng cho từng em (thứ tự câu và đáp án khác nhau), tính giờ và chấm. Điểm trên 10, không cộng ⭐, không đổi hộp từ. Em biết câu nào sai sau khi bài đóng.
        </p>
      </div>
      <form onSubmit={submit} className="space-y-4" data-testid="new-test">
        <Field label="Tên bài" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={TEST_LIMITS.title} placeholder="VD: Kiểm tra từ tuần 2" />
        <fieldset className="space-y-2">
          <legend className="text-sm font-bold" style={{ color: C.ink }}>Lấy từ của buổi nào?</legend>
          {days.isLoading ? <Spinner /> : withWords.length === 0 ? <Alert kind="info">Lớp chưa có từ nào. Nhập từ ở thẻ "📚 Từ vựng" trước.</Alert> : (
            <div className="flex flex-wrap gap-2" role="group" aria-label="Các buổi có từ">
              {withWords.slice(0, TEST_LIMITS.datesMax).map((d) => {
                const on = dates.includes(d.date)
                return (
                  <button key={d.date} type="button" aria-pressed={on} onClick={() => toggleDate(d.date)}
                    className="rounded-xl px-3 py-1.5 text-sm font-extrabold" style={{ background: on ? C.brand : C.white, color: on ? C.white : C.ink, border: `2px solid ${on ? C.brand : C.line}` }}
                  >
                    {dayLabel(d.date)} · {d.classCount} từ
                  </button>
                )
              })}
            </div>
          )}
          <p className="text-sm font-semibold" style={{ color: C.muted }}>{dates.length ? `Đã chọn ${dates.length} buổi · ${wordCount} từ` : `Không chọn buổi nào = lấy tất cả ${allWords} từ của lớp`}</p>
        </fieldset>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Số câu" type="number" min={TEST_LIMITS.questionsMin} max={TEST_LIMITS.questionsMax} value={questionCount} onChange={(e) => setQuestionCount(Number(e.target.value))} hint={`${TEST_LIMITS.questionsMin}–${TEST_LIMITS.questionsMax} câu, mỗi câu 1 từ khác nhau`} />
          <Field label="Thời gian làm bài (phút)" type="number" min={TEST_LIMITS.minutesMin} max={TEST_LIMITS.minutesMax} value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} hint="Tính từ lúc em bấm Bắt đầu" />
        </div>
        <fieldset className="space-y-2">
          <legend className="text-sm font-bold" style={{ color: C.ink }}>Kiểu câu hỏi (trộn đều)</legend>
          <div className="flex flex-wrap gap-2">
            {TEST_KINDS.map((k) => {
              const on = kinds.includes(k)
              return (
                <label key={k} className="flex cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-sm font-extrabold" style={{ background: on ? C.brandSoft : C.white, color: on ? C.brand : C.ink, border: `2px solid ${on ? C.brand : C.line}` }}>
                  <input type="checkbox" checked={on} onChange={() => toggleKind(k)} className="h-4 w-4" />
                  {TEST_KIND_LABEL[k]}
                </label>
              )
            })}
          </div>
        </fieldset>
        <fieldset className="space-y-2">
          <legend className="text-sm font-bold" style={{ color: C.ink }}>Khi nào làm?</legend>
          <div className="flex flex-wrap gap-2">
            <Btn kind={mode === 'inClass' ? 'primary' : 'ghost'} size="sm" onClick={() => pickMode('inClass')} aria-pressed={mode === 'inClass'}>🏫 Trong giờ học (mở ngay)</Btn>
            <Btn kind={mode === 'atHome' ? 'primary' : 'ghost'} size="sm" onClick={() => pickMode('atHome')} aria-pressed={mode === 'atHome'}>🏠 Làm ở nhà (đến 21:00 mai)</Btn>
            <Btn kind={mode === 'room' ? 'primary' : 'ghost'} size="sm" onClick={() => setMode('room')} aria-pressed={mode === 'room'}>📺 Chiếu mã tại lớp</Btn>
          </div>
          {mode === 'room' ? (
            <Alert kind="info">Cô chiếu mã lên bảng, em quét để vào phòng chờ rồi cô bấm bắt đầu cho cả lớp. Mã đổi sau mỗi 30 giây nên chụp gửi cho bạn ở nhà cũng không vào được. Ai vào muộn thì còn ít giờ hơn.</Alert>
          ) : <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Mở lúc" type="datetime-local" value={opens} onChange={(e) => { setOpens(e.target.value); setMode('custom') }} />
            <Field label="Đóng lúc" type="datetime-local" value={closes} onChange={(e) => { setCloses(e.target.value); setMode('custom') }} hint="Em vào muộn thì hết giờ khi bài đóng" />
          </div>}
        </fieldset>
        {error && <Alert>{error}</Alert>}
        {done && <Alert kind="success">{done}</Alert>}
        <Btn type="submit" size="lg" disabled={busy || !kinds.length || withWords.length === 0}>{mode === 'room' ? '📺 Tạo và chiếu mã' : '⏱️ Tạo bài kiểm tra'}</Btn>
      </form>
    </Card>
  )
}

function TestRow({ t, students, classId }: { t: TeacherTest; students: number; classId: string }) {
  const qc = useQueryClient()
  const [open, setOpen] = useState(false)
  const { run, busy, error } = useSubmit()
  const refresh = () => Promise.all([qc.invalidateQueries({ queryKey: ['tests', classId] }), qc.invalidateQueries({ queryKey: ['test-results', t.id] })])
  const close = () => {
    if (!window.confirm(`Đóng bài "${t.title}" ngay bây giờ? Em đang làm sẽ hết giờ luôn (câu chưa trả lời tính sai); em chưa làm sẽ không làm được nữa.`)) return
    void run(async () => { await testService.close(t.id); await refresh() })
  }
  const remove = () => {
    if (!window.confirm(`Xóa bài "${t.title}"? Chưa em nào làm nên không mất bài làm của ai.`)) return
    void run(async () => { await testService.remove(t.id); await refresh() })
  }
  const rename = () => {
    const name = window.prompt('Tên mới của bài:', t.title)?.trim()
    if (!name || name === t.title) return
    void run(async () => { await testService.update(t.id, { title: name }); await refresh() })
  }
  return (
    <li className="space-y-3 rounded-2xl p-4" style={{ background: C.bg }} data-testid="test-row">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-lg font-black" style={{ color: C.ink, overflowWrap: 'anywhere' }}>{t.title}</h3>
            {t.room && <Chip tone="wait">📺 Tại lớp</Chip>}
            <Chip tone={WINDOW_TONE[t.state]}>{WINDOW_LABEL[t.state] + (t.closedEarlyAt ? ' (cô đóng sớm)' : '')}</Chip>
          </div>
          <p className="text-sm font-semibold" style={{ color: C.muted }}>{datesText(t.dates)} · {t.questionCount} câu · {t.minutes} phút · {kindsText(t.kinds)}</p>
          <p className="text-sm font-semibold tabular-nums" style={{ color: C.muted }}>🕒 {hoursText(t)}</p>
        </div>
        <div className="text-right">
          <div className="text-2xl font-black tabular-nums" style={{ color: C.brand }}>{t.finished}/{students}</div>
          <div className="text-xs font-bold" style={{ color: C.muted }}>em đã xong{t.started > t.finished ? ` · ${t.started - t.finished} đang làm` : ''}</div>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        {t.room && t.state === 'open' && <Link to={`/app/classes/${classId}/tests/${t.id}/phong`}><Btn size="sm">📺 {t.roomStartedAt ? 'Mở bảng' : 'Chiếu mã'}</Btn></Link>}
        <Btn kind={open ? 'primary' : 'soft'} size="sm" onClick={() => setOpen((o) => !o)} aria-expanded={open}>{open ? '▲ Ẩn kết quả' : '📊 Xem kết quả'}</Btn>
        <Btn kind="ghost" size="sm" onClick={rename} disabled={busy}>Đổi tên</Btn>
        {t.state !== 'closed' && <Btn kind="ghost" size="sm" onClick={close} disabled={busy}>⏹ Đóng bài sớm</Btn>}
        {t.started === 0 && <Btn kind="danger" size="sm" onClick={remove} disabled={busy}>Xóa</Btn>}
      </div>
      {error && <Alert>{error}</Alert>}
      {open && <Results testId={t.id} classId={classId} live={t.state === 'open'} />}
    </li>
  )
}

function Results({ testId, classId, live }: { testId: string; classId: string; live: boolean }) {
  const q = useQuery({ queryKey: ['test-results', testId], queryFn: () => testService.results(testId), refetchInterval: live ? 5_000 : false })
  const [exporting, setExporting] = useState(false)
  const [exportError, setExportError] = useState<string | null>(null)
  if (q.isLoading) return <Spinner label="Đang lấy kết quả..." />
  if (!q.data) return <Alert>{errorMessage(q.error)}</Alert>
  const r = q.data
  const sum = resultSummary(r.rows)
  const exportExcel = async () => {
    setExporting(true); setExportError(null)
    try { await downloadWorkbook(testResultSheets(r), testFileName(r)) } catch (err) { setExportError(errorMessage(err, 'Không tạo được file Excel.')) } finally { setExporting(false) }
  }
  return (
    <div className="space-y-3" data-testid="test-results">
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[['Đã làm xong', `${sum.done}/${sum.students}`], ['Điểm trung bình', scoreText(sum.average)], ['Cao nhất', scoreText(sum.highest)], ['Thấp nhất', scoreText(sum.lowest)]].map(([label, value]) => (
          <li key={label} className="rounded-2xl p-3" style={{ background: C.white, border: `2px solid ${C.line}` }}>
            <span className="block text-xs font-extrabold uppercase tracking-wide" style={{ color: C.muted }}>{label}</span>
            <span className="block text-xl font-black tabular-nums" style={{ color: C.ink }}>{value}</span>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center gap-2">
        <Btn kind="soft" size="sm" onClick={() => void exportExcel()} disabled={exporting}>⬇️ {exporting ? 'Đang tạo file...' : 'Tải Excel'}</Btn>
        {live && <span className="text-sm font-bold" style={{ color: C.muted }}>Tự cập nhật mỗi 5 giây khi bài đang mở.</span>}
      </div>
      {exportError && <Alert>{exportError}</Alert>}
      <AskAgainBox r={r} />
      <div className="overflow-x-auto rounded-2xl" style={{ background: C.white, border: `2px solid ${C.line}` }}>
        <table className="w-full min-w-[620px] text-sm" data-testid="test-results-table">
          <thead>
            <tr className="text-left" style={{ color: C.muted }}>
              <th className="px-3 py-2">Học sinh</th><th className="px-3 py-2">Trạng thái</th><th className="px-3 py-2 text-right">Điểm</th>
              <th className="px-3 py-2 text-right">Đúng</th><th className="px-3 py-2">Thời gian làm</th><th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody>
            {r.rows.map((row) => <ResultRow key={row.student.id} row={row} classId={classId} now={live ? r.serverNow : null} />)}
          </tbody>
        </table>
      </div>
    </div>
  )
}

/**
 * "🔎 Nên hỏi lại": guesses from how a child did the test (server/src/utils/askAgainRules.ts),
 * with words to ask aloud. Never a verdict: the teacher asks, then writes down what they heard.
 */
function AskAgainBox({ r }: { r: TestResults }) {
  const qc = useQueryClient()
  const { run, busy, error } = useSubmit()
  const rows = r.rows.filter((x) => x.askAgain?.ask)
  if (!rows.length) return null
  const save = (studentId: string, result: CheckResult) => void run(async () => {
    await testService.check(r.test.id, studentId, result)
    await qc.invalidateQueries({ queryKey: ['test-results', r.test.id] })
  })
  return (
    <section className="space-y-3 rounded-2xl p-4" style={{ background: C.sunSoft }} aria-labelledby={`ask-${r.test.id}`} data-testid="ask-again">
      <div>
        <h4 id={`ask-${r.test.id}`} className="text-lg font-black" style={{ color: C.ink }}>🔎 Nên hỏi lại ({rows.length} em)</h4>
        <p className="text-sm font-semibold" style={{ color: C.ink }}>App chỉ đoán từ cách em làm bài, có thể đoán nhầm. Cô hỏi miệng vài từ rồi hãy kết luận. Điểm không tự đổi, học sinh và phụ huynh không thấy phần này.</p>
      </div>
      {error && <Alert>{error}</Alert>}
      <ul className="space-y-2">
        {rows.map((x) => {
          const checked = x.attempt?.check?.result
          return (
            <li key={x.student.id} className="space-y-2 rounded-2xl p-3" style={{ background: C.white }} data-testid="ask-row">
              <div className="flex flex-wrap items-center gap-2">
                <b className="text-base" style={{ color: C.ink }}>{x.student.name}</b>
                {checked && <Chip tone={checked === 'knows' ? 'good' : 'bad'}>{checked === 'knows' ? 'Đã hỏi: thuộc' : 'Đã hỏi: chưa thuộc'}</Chip>}
              </div>
              <ul className="list-disc space-y-0.5 pl-5 text-sm font-semibold" style={{ color: C.ink }}>
                {x.askAgain!.signals.map((s) => <li key={s.id + s.text}>{s.text}</li>)}
              </ul>
              {x.askAgain!.words.length > 0 && (
                <p className="text-sm font-bold" style={{ color: C.ink }}>Hỏi thử: {x.askAgain!.words.map((w) => `${w.word} (${w.meaning})`).join(' · ')}</p>
              )}
              <div className="flex flex-wrap gap-2" role="group" aria-label={`Kết quả hỏi lại ${x.student.name}`}>
                <Btn size="sm" kind={checked === 'knows' ? 'primary' : 'ghost'} aria-pressed={checked === 'knows'} disabled={busy} onClick={() => save(x.student.id, 'knows')}>Em thuộc</Btn>
                <Btn size="sm" kind={checked === 'doesNot' ? 'primary' : 'ghost'} aria-pressed={checked === 'doesNot'} disabled={busy} onClick={() => save(x.student.id, 'doesNot')}>Em chưa thuộc</Btn>
              </div>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

/** `now` = the server's clock while the test is open (what each child is doing right now), null once closed. */
function ResultRow({ row, classId, now }: { row: Row; classId: string; now: number | null }) {
  const [open, setOpen] = useState(false)
  const a = row.attempt
  const status = a?.status ?? 'notStarted'
  const live = now != null && row.live && row.live.state !== 'done' && row.live.state !== 'notStarted' ? liveChip(row.live, now) : null
  const aways = row.askAgain?.awayTimes ?? 0
  return (
    <>
      <tr className="border-t" style={{ borderColor: C.line }}>
        <td className="px-3 py-2">
          <Link to={`/app/classes/${classId}/students/${row.student.id}`} className="font-extrabold underline-offset-2 hover:underline" style={{ color: C.ink }}>{row.student.name}</Link>
          {!row.student.inClass && <span className="ml-1 text-xs font-bold" style={{ color: C.muted }}>(đã rời lớp)</span>}
        </td>
        <td className="px-3 py-2">{live ? <Chip tone={live.tone}>{live.text}</Chip> : <Chip tone={STATUS_TONE[status]}>{statusLabel(status)}</Chip>}
          {aways > 0 && <span className="mt-1 block text-xs font-bold" style={{ color: C.muted }}>rời màn hình {aways} lần</span>}
        </td>
        <td className="px-3 py-2 text-right text-lg font-black tabular-nums" style={{ color: C.ink }}>{scoreText(a?.score)}</td>
        <td className="px-3 py-2 text-right font-bold tabular-nums" style={{ color: C.ink }}>{a ? `${a.correct}/${a.total}` : '—'}</td>
        <td className="px-3 py-2 tabular-nums" style={{ color: C.muted }}>{a ? `${durationText(a.seconds)} · bắt đầu ${dateTimeLabel(a.startedAt)}` : '—'}</td>
        <td className="px-3 py-2 text-right">
          {a && <button type="button" className="text-sm font-extrabold" style={{ color: C.brand }} aria-expanded={open} onClick={() => setOpen((o) => !o)}>{open ? '▲ Ẩn' : '▼ Từng câu'}</button>}
        </td>
      </tr>
      {open && a && (
        <tr>
          <td colSpan={6} className="px-3 pb-3">
            <ol className="space-y-1" data-testid="test-answers">
              {a.questions.map((q, i) => (
                <li key={i} className="flex flex-wrap items-baseline gap-x-2 rounded-xl px-3 py-1.5" style={{ background: q.given == null ? C.bg : q.correct ? C.mintSoft : C.coralSoft }}>
                  <b className="tabular-nums" style={{ color: C.muted }}>{i + 1}.</b>
                  <span style={{ color: C.muted }}>{TEST_KIND_LABEL[q.kind]}:</span>
                  <b style={{ color: C.ink }}>{q.kind === 'wordToMeaning' ? q.word : q.meaning}</b>
                  <span style={{ color: C.ink }}>→ em: {q.given == null ? <i>bỏ trống</i> : `“${q.given}”`}</span>
                  {!q.correct && <span style={{ color: C.muted }}>(đúng: {q.right})</span>}
                  <span className="ml-auto font-extrabold" style={{ color: q.given == null ? C.muted : q.correct ? C.mintInk : C.danger }}>{q.given == null ? '—' : q.correct ? '✓' : '✗'}</span>
                  {q.answeredAt && <span className="text-xs tabular-nums" style={{ color: C.muted }}>{dateTimeLabel(q.answeredAt)} · {q.seconds}s</span>}
                </li>
              ))}
            </ol>
          </td>
        </tr>
      )}
    </>
  )
}
