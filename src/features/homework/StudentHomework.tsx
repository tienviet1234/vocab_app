import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { isAxiosError } from 'axios'
import { Alert, Btn } from '@/components/ui'
import { C } from '@/constants/colors'
import { errorMessage } from '@/lib/api'
import { homeworkService, pushService, type MyHomework, type StudentAssignment } from '@/lib/homeworkService'
import { pushState, turnPushOff, turnPushOn, type PushState } from '@/lib/pushReminders'
import { useSubmit } from '@/lib/useSubmit'
import {
  HOMEWORK_KIND_INFO, SET_EMOJI, actionFor, dueCard, formatScore, progressText, taskText, unitStatusFrom, unitsOfPieces, type HomeworkUnitView,
} from '@/business/homeworkView'
import { shortDayLabel } from '@/business/lessonDays'
import { dueLabel, urgencyOf, type HomeworkStatus } from '../../../server/src/utils/homeworkRules'
import { POINTS } from '../../../server/src/utils/pointsRules'
import { TONE, URGENCY } from './homeworkStyles'
import { useNow } from './useNow'
import { AnimIcon } from '@/components/AnimIcon'

/** Student home: "Còn 2 bài, hạn tối nay 21:00" across every class (nothing when all is done). */
export function HomeworkDueCard() {
  const q = useQuery({ queryKey: ['my-homework'], queryFn: homeworkService.mine })
  const now = useNow()
  // A "bài nhiều phần" not finished comes with all its parts: shown (and counted) as one.
  const units = q.data ? unitsOfPieces(q.data) : []
  const card = units.length ? dueCard(units, now) : null
  if (!card) return null
  const u = URGENCY[card.urgency]
  return (
    <section className="space-y-3 rounded-3xl p-5" style={{ background: u.background }} aria-labelledby="hw-due" data-testid="homework-due">
      <h2 id="hw-due" className="flex items-center gap-2 text-xl font-black" style={{ color: u.color }}><AnimIcon name="bell" size={36} />{card.text}</h2>
      <ul className="space-y-2">
        {units.slice(0, 4).map((unit) => <DueRow key={unit.id} unit={unit} now={now} />)}
      </ul>
      {units.length > 4 && <p className="text-sm font-bold" style={{ color: C.ink }}>… và {units.length - 4} bài nữa trong lớp.</p>}
      <PushToggle />
    </section>
  )
}

function DueRow({ unit, now }: { unit: HomeworkUnitView<MyHomework>; now: number }) {
  const first = unit.parts[0]
  // A set opens at its first part still to do.
  const next = unit.parts.find((p) => p.status.state === 'missing') ?? first
  const action = actionFor(next.kind, next.classId, next.date, next.id)
  const info = HOMEWORK_KIND_INFO[first.kind]
  const left = unit.parts.filter((p) => p.status.state === 'missing').length
  return (
    <li>
      <Link to={action.to} className="flex items-center gap-3 rounded-2xl px-3 py-2.5 transition hover:brightness-[0.97]" style={{ background: C.white }}>
        <span className="text-2xl leading-none" aria-hidden="true">{unit.isSet ? SET_EMOJI : info.emoji}</span>
        <span className="min-w-0 flex-1">
          <span className="block font-extrabold" style={{ color: C.ink }}>
            {unit.isSet ? <>{unit.name} <span style={{ color: C.brand }}>· còn {left}/{unit.parts.length} phần</span></> : <>{info.label}{first.title && <span style={{ color: C.brand }}> · {first.title}</span>}</>}
          </span>
          <span className="block text-sm font-semibold" style={{ color: C.muted }}>{first.className} · hạn {dueLabel(unit.dueAt, now)}</span>
        </span>
        <span className="shrink-0 font-extrabold" style={{ color: C.brand }}>{action.label} →</span>
      </Link>
    </li>
  )
}

/** Student › class page: the class's homework (to do first, then what is done). */
export function ClassHomework({ classId }: { classId: string }) {
  const q = useQuery({ queryKey: ['my-homework', classId], queryFn: () => homeworkService.forStudent(classId) })
  const now = useNow()
  if (q.isError) return <Alert>{errorMessage(q.error, 'Không tải được bài tập.')}</Alert>
  if (!q.data?.length) return null
  // One entry per assignment as the student sees it: a "bài nhiều phần" is one card.
  const units = unitsOfPieces(q.data).map((unit) => ({ unit, status: unitStatusFrom(unit, (p) => p.status) }))
  const todo = units.filter((x) => x.status?.state === 'missing')
    .sort((x, y) => new Date(x.unit.dueAt).getTime() - new Date(y.unit.dueAt).getTime())
  const finished = units.filter((x) => x.status && x.status.state !== 'missing')
  const card = dueCard(todo.map((x) => x.unit), now)
  const u = card ? URGENCY[card.urgency] : null
  const item = ({ unit, status }: (typeof units)[number]) => unit.isSet
    ? <SetItem key={unit.id} unit={unit} status={status} now={now} />
    : <HomeworkItem key={unit.id} a={unit.parts[0]} now={now} />
  return (
    <section className="space-y-3 rounded-3xl p-5" style={{ background: u?.background ?? C.mintSoft }} aria-labelledby="class-hw" data-testid="class-homework">
      <h2 id="class-hw" className="flex items-center gap-2 text-xl font-black" style={{ color: u?.color ?? C.mintInk }}>
        <AnimIcon name={card ? 'pencil' : 'check'} size={36} />
        {card?.text ?? 'Em đã làm hết bài tập của lớp!'}
      </h2>
      {todo.length > 0 && <ul className="space-y-2">{todo.map(item)}</ul>}
      {finished.length > 0 && (
        <details className="group" open={!todo.length}>
          <summary className="cursor-pointer font-extrabold" style={{ color: C.ink }}>Bài đã xong ({finished.length})</summary>
          <ul className="mt-2 space-y-2">{finished.map(item)}</ul>
        </details>
      )}
      {todo.length > 0 && <PushToggle />}
    </section>
  )
}

function HomeworkItem({ a, now }: { a: StudentAssignment; now: number }) {
  const info = HOMEWORK_KIND_INFO[a.kind]
  const s = a.status
  const action = actionFor(a.kind, a.classId, a.date, a.id)
  const progress = s && info.auto && s.state === 'missing' && s.total ? `Đã đúng ${progressText(a.kind, s)}` : ''
  const overdue = urgencyOf(a.dueAt, now) === 'overdue'
  return (
    <li className="flex items-start gap-3 rounded-2xl px-3 py-3" style={{ background: C.white }} data-testid="homework-item">
      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-2xl" style={{ background: C.bg }} aria-hidden="true">{info.emoji}</span>
      {/* Phone: the button goes under the text (beside it, the text was squeezed into a narrow column). */}
      <div className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="font-extrabold" style={{ color: C.ink }}>{info.label}{a.title && <span style={{ color: C.brand }}> · {a.title}</span>}</div>
          <div className="text-sm" style={{ color: C.muted }}>{taskText(a.kind, a.goal)} · buổi {shortDayLabel(a.date).split(' · ')[1]}</div>
          {a.instructions && <p className="text-sm whitespace-pre-wrap" style={{ color: C.ink, overflowWrap: 'anywhere' }}>{a.instructions}</p>}
          <StatusLine dueAt={a.dueAt} s={s} comment={a.submission?.comment} now={now} progress={progress} overdue={overdue} />
        </div>
        {s?.state === 'missing' ? (
          <Link to={action.to} className="shrink-0 self-start sm:self-center"><Btn size="sm">{action.label}</Btn></Link>
        ) : !info.auto && (
          <Link to={action.to} className="shrink-0 self-start sm:self-center"><Btn size="sm" kind="ghost">{s?.state === 'waiting' ? 'Xem / sửa bài' : 'Xem bài'}</Btn></Link>
        )}
      </div>
    </li>
  )
}

/**
 * One "bài nhiều phần": the set's name, a bar with a segment per part, the set's status (+20 ⭐
 * once, one score), then every part with its own "do it now" button.
 */
function SetItem({ unit, status, now }: { unit: HomeworkUnitView<StudentAssignment>; status: HomeworkStatus | undefined; now: number }) {
  const overdue = urgencyOf(unit.dueAt, now) === 'overdue'
  const done = unit.parts.filter((p) => p.status && p.status.state !== 'missing').length
  const progress = status?.state === 'missing' ? `Đã xong ${progressText('set', { done, total: unit.parts.length })}` : ''
  return (
    <li className="space-y-3 rounded-2xl px-3 py-3" style={{ background: C.white }} data-testid="homework-set">
      <div className="flex items-start gap-3">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-2xl" style={{ background: C.sunSoft }} aria-hidden="true">{SET_EMOJI}</span>
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-extrabold" style={{ color: C.ink, overflowWrap: 'anywhere' }}>{unit.name}</span>
            <span className="rounded-full px-2 py-0.5 text-xs font-extrabold" style={{ background: C.brandSoft, color: C.brand }}>{unit.parts.length} phần</span>
          </div>
          <div className="text-sm" style={{ color: C.muted }}>Làm đủ {unit.parts.length} phần là xong bài · buổi {shortDayLabel(unit.date).split(' · ')[1]}</div>
          <PartsMeter parts={unit.parts} />
          <StatusLine dueAt={unit.dueAt} s={status} comment={unit.handIn?.submission?.comment} now={now} progress={progress} overdue={overdue} />
        </div>
      </div>
      <ol className="space-y-2" aria-label={`Các phần của ${unit.name}`}>
        {unit.parts.map((p, i) => <PartRow key={p.id} a={p} n={i + 1} />)}
      </ol>
    </li>
  )
}

/** One segment per part: mint = done, lilac = handed in (waiting), empty = still to do. */
function PartsMeter({ parts }: { parts: readonly StudentAssignment[] }) {
  return (
    <div className="flex gap-1" aria-hidden="true">
      {parts.map((p) => {
        const st = p.status?.state ?? 'missing'
        return <span key={p.id} className="h-2.5 flex-1 rounded-full" style={{ background: st === 'done' ? C.mint : st === 'waiting' ? C.brand : C.line }} />
      })}
    </div>
  )
}

function PartRow({ a, n }: { a: StudentAssignment; n: number }) {
  const info = HOMEWORK_KIND_INFO[a.kind]
  const s = a.status
  const state = s?.state ?? 'missing'
  const action = actionFor(a.kind, a.classId, a.date, a.id)
  const progress = s && info.auto && state === 'missing' && s.total ? `Đã đúng ${progressText(a.kind, s)}` : ''
  const mark = state === 'done' ? { text: '✓', style: { background: C.mint, color: C.white } }
    : state === 'waiting' ? { text: '✍️', style: { background: C.brandSoft, color: C.brand } }
      : { text: String(n), style: { background: C.white, color: C.muted, border: `2px dashed ${C.line}` } }
  return (
    <li className="flex items-start gap-3 rounded-2xl px-3 py-2.5" style={{ background: C.bg }} data-testid="set-part">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-black" style={mark.style}
        aria-label={`Phần ${n}: ${state === 'done' ? 'đã xong' : state === 'waiting' ? 'đã nộp, chờ cô chấm' : 'chưa xong'}`}>{mark.text}</span>
      <div className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="font-extrabold" style={{ color: state === 'done' ? C.mintInk : C.ink }}>
            <span aria-hidden="true">{info.emoji}</span> {info.label}{a.title && <span style={{ color: C.brand }}> · {a.title}</span>}
          </div>
          <div className="text-sm" style={{ color: C.muted }}>{taskText(a.kind, a.goal)}{progress && <> · <b style={{ color: C.ink }}>{progress}</b></>}</div>
          {a.instructions && <p className="text-sm whitespace-pre-wrap" style={{ color: C.ink, overflowWrap: 'anywhere' }}>{a.instructions}</p>}
        </div>
        {state === 'missing' ? (
          <Link to={action.to} className="shrink-0 self-start sm:self-center"><Btn size="sm">{action.label}</Btn></Link>
        ) : !info.auto && (
          <Link to={action.to} className="shrink-0 self-start sm:self-center"><Btn size="sm" kind="ghost">{state === 'waiting' ? 'Xem / sửa bài' : 'Xem bài'}</Btn></Link>
        )}
      </div>
    </li>
  )
}

function StatusLine({ dueAt, s, comment, now, progress, overdue }: {
  dueAt: string; s: HomeworkStatus | undefined; comment?: string; now: number; progress: string; overdue: boolean
}) {
  const chip = (tone: keyof typeof TONE, text: string) => (
    <span className="inline-block rounded-xl px-2.5 py-0.5 text-sm font-extrabold" style={TONE[tone]}>{text}</span>
  )
  if (!s || s.state === 'missing') {
    return (
      <div className="flex flex-wrap items-center gap-2">
        {chip(overdue ? 'overdue' : 'missing', overdue ? `⏰ ${dueLabel(dueAt, now)} — vẫn nộp được` : `⏰ Hạn ${dueLabel(dueAt, now)}`)}
        {progress && <span className="text-sm font-bold" style={{ color: C.ink }}>{progress}</span>}
        {!overdue && <span className="text-sm font-bold" style={{ color: C.mintInk }}>Xong đúng hạn: +{POINTS.homeworkOnTime}⭐</span>}
      </div>
    )
  }
  const bonus = s.late ? '' : ` · +${POINTS.homeworkOnTime}⭐`
  if (s.state === 'waiting') return chip('waiting', `✍️ Đã nộp${s.late ? ' muộn' : ''} — chờ cô chấm${bonus}`)
  return (
    <div className="space-y-1">
      {chip(s.late ? 'late' : 'done', `${s.late ? '🕒 Xong muộn' : '✅ Xong đúng hạn'}${s.score != null ? ` · ${formatScore(s.score)} điểm` : ''}${bonus}`)}
      {comment && <p className="text-sm font-semibold whitespace-pre-wrap" style={{ color: C.ink, overflowWrap: 'anywhere' }}>💬 Cô nhận xét: {comment}</p>}
    </div>
  )
}

/** "🔔 Nhắc em khi sắp hết hạn" — only where the browser can, and only when the server has keys. */
export function PushToggle() {
  const key = useQuery({ queryKey: ['push-key'], queryFn: pushService.key, staleTime: Infinity })
  const [state, setState] = useState<PushState | null>(null)
  const { run, busy, error, setError } = useSubmit()
  useEffect(() => { void pushState().then(setState).catch(() => setState('unsupported')) }, [])

  const publicKey = key.data?.publicKey
  if (!publicKey || !state || state === 'unsupported') return null
  if (state === 'needsInstall') {
    return <p className="text-sm font-semibold" style={{ color: C.ink }}>📲 Muốn được nhắc trên iPhone / iPad: bấm nút Chia sẻ → “Thêm vào MH chính”, rồi mở Sổ Từ từ màn hình chính.</p>
  }
  if (state === 'denied') {
    return <p className="text-sm font-semibold" style={{ color: C.ink }}>🔕 Máy đang chặn thông báo của Sổ Từ. Mở cài đặt trình duyệt, cho phép thông báo rồi tải lại trang.</p>
  }
  const toggle = () => run(async () => {
    try {
      setState(state === 'on' ? await turnPushOff() : await turnPushOn(publicKey))
    } catch (err) {
      if (isAxiosError(err)) throw err
      setError('Máy này chưa bật được nhắc. Thử lại sau nhé.')
    }
  })
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-3">
        {state === 'on' ? (
          <>
            <span className="font-extrabold" style={{ color: C.ink }}>🔔 Máy này sẽ nhắc em 1 ngày và 2 giờ trước hạn</span>
            <Btn size="sm" kind="ghost" onClick={() => void toggle()} disabled={busy}>Tắt nhắc</Btn>
          </>
        ) : (
          <>
            <Btn size="sm" kind="soft" onClick={() => void toggle()} disabled={busy}>{busy ? 'Đang bật...' : '🔔 Nhắc em khi sắp hết hạn'}</Btn>
            <span className="text-sm font-semibold" style={{ color: C.ink }}>Máy sẽ hỏi — em hoặc bố mẹ bấm “Cho phép”.</span>
          </>
        )}
      </div>
      {error && <Alert>{error}</Alert>}
    </div>
  )
}
