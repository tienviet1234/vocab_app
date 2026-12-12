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
import { HOMEWORK_KIND_INFO, actionFor, dueCard, formatScore, progressText, taskText } from '@/business/homeworkView'
import { shortDayLabel } from '@/business/lessonDays'
import { dueLabel, urgencyOf } from '../../../server/src/utils/homeworkRules'
import { POINTS } from '../../../server/src/utils/pointsRules'
import { TONE, URGENCY } from './homeworkStyles'
import { useNow } from './useNow'

/** Student home: "📌 Còn 2 bài, hạn tối nay 21:00" across every class (nothing when all is done). */
export function HomeworkDueCard() {
  const q = useQuery({ queryKey: ['my-homework'], queryFn: homeworkService.mine })
  const now = useNow()
  const card = q.data ? dueCard(q.data, now) : null
  if (!card || !q.data) return null
  const u = URGENCY[card.urgency]
  return (
    <section className="space-y-3 rounded-3xl p-5" style={{ background: u.background }} aria-labelledby="hw-due" data-testid="homework-due">
      <h2 id="hw-due" className="text-xl font-black" style={{ color: u.color }}>{card.text}</h2>
      <ul className="space-y-2">
        {q.data.slice(0, 4).map((a) => <DueRow key={a.id} a={a} now={now} />)}
      </ul>
      {q.data.length > 4 && <p className="text-sm font-bold" style={{ color: C.ink }}>… và {q.data.length - 4} bài nữa trong lớp.</p>}
      <PushToggle />
    </section>
  )
}

function DueRow({ a, now }: { a: MyHomework; now: number }) {
  const info = HOMEWORK_KIND_INFO[a.kind]
  const action = actionFor(a.kind, a.classId, a.date, a.id)
  return (
    <li>
      <Link to={action.to} className="flex items-center gap-3 rounded-2xl px-3 py-2.5 transition hover:brightness-[0.97]" style={{ background: C.white }}>
        <span className="text-2xl leading-none" aria-hidden="true">{info.emoji}</span>
        <span className="min-w-0 flex-1">
          <span className="block font-extrabold" style={{ color: C.ink }}>{info.label}{a.title && <span style={{ color: C.brand }}> · {a.title}</span>}</span>
          <span className="block text-sm font-semibold" style={{ color: C.muted }}>{a.className} · hạn {dueLabel(a.dueAt, now)}</span>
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
  const todo = q.data.filter((a) => a.status?.state === 'missing')
    .sort((x, y) => new Date(x.dueAt).getTime() - new Date(y.dueAt).getTime())
  const finished = q.data.filter((a) => a.status && a.status.state !== 'missing')
  const card = dueCard(todo, now)
  const u = card ? URGENCY[card.urgency] : null
  return (
    <section className="space-y-3 rounded-3xl p-5" style={{ background: u?.background ?? C.mintSoft }} aria-labelledby="class-hw" data-testid="class-homework">
      <h2 id="class-hw" className="text-xl font-black" style={{ color: u?.color ?? C.mintInk }}>
        {card?.text ?? '🎉 Em đã làm hết bài tập của lớp!'}
      </h2>
      {todo.length > 0 && (
        <ul className="space-y-2">
          {todo.map((a) => <HomeworkItem key={a.id} a={a} now={now} />)}
        </ul>
      )}
      {finished.length > 0 && (
        <details className="group" open={!todo.length}>
          <summary className="cursor-pointer font-extrabold" style={{ color: C.ink }}>Bài đã xong ({finished.length})</summary>
          <ul className="mt-2 space-y-2">
            {finished.map((a) => <HomeworkItem key={a.id} a={a} now={now} />)}
          </ul>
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
  const progress = s && info.auto && s.state === 'missing' && s.total ? progressText(a.kind, s) : ''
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
          <StatusLine a={a} now={now} progress={progress} overdue={overdue} />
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

function StatusLine({ a, now, progress, overdue }: { a: StudentAssignment; now: number; progress: string; overdue: boolean }) {
  const s = a.status
  const chip = (tone: keyof typeof TONE, text: string) => (
    <span className="inline-block rounded-xl px-2.5 py-0.5 text-sm font-extrabold" style={TONE[tone]}>{text}</span>
  )
  if (!s || s.state === 'missing') {
    return (
      <div className="flex flex-wrap items-center gap-2">
        {chip(overdue ? 'overdue' : 'missing', overdue ? `⏰ ${dueLabel(a.dueAt, now)} — vẫn nộp được` : `⏰ Hạn ${dueLabel(a.dueAt, now)}`)}
        {progress && <span className="text-sm font-bold" style={{ color: C.ink }}>Đã đúng {progress}</span>}
        {!overdue && <span className="text-sm font-bold" style={{ color: C.mintInk }}>Xong đúng hạn: +{POINTS.homeworkOnTime}⭐</span>}
      </div>
    )
  }
  const bonus = s.late ? '' : ` · +${POINTS.homeworkOnTime}⭐`
  if (s.state === 'waiting') return chip('waiting', `✍️ Đã nộp${s.late ? ' muộn' : ''} — chờ cô chấm${bonus}`)
  return (
    <div className="space-y-1">
      {chip(s.late ? 'late' : 'done', `${s.late ? '🕒 Xong muộn' : '✅ Xong đúng hạn'}${s.score != null ? ` · ${formatScore(s.score)} điểm` : ''}${bonus}`)}
      {a.submission?.comment && <p className="text-sm font-semibold whitespace-pre-wrap" style={{ color: C.ink, overflowWrap: 'anywhere' }}>💬 Cô nhận xét: {a.submission.comment}</p>}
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
