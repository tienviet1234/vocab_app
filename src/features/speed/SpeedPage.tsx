import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Btn, Card, Spinner, PageError } from '@/components/ui'
import { C } from '@/constants/colors'
import { TodayStars } from '@/features/points/DailyGoalCard'
import { errorMessage } from '@/lib/api'
import { studyService, type SpeedSet } from '@/lib/studyService'
import { enqueueReview, newAnswerId } from '@/lib/reviewQueue'
import { useReviewQueue } from '@/lib/useReviewQueue'
import { useAuthStore } from '@/store/authStore'
import { SaveStatus } from '@/features/study/SaveStatus'
import {
  answerSpeed, canPlaySpeed, lastAnswer, playableSpeedItems, speedResult, startSpeed, timeLeft, type SpeedResult, type SpeedState,
} from '@/business/speedRound'
import { SPEED_ROUND } from '../../../server/src/utils/speedRules'

/** /app/classes/:id/speed — "⚡ Ôn nhanh 60 giây" on the words the student has studied. */
export function SpeedPage() {
  const { id = '' } = useParams()
  const set = useQuery({ queryKey: ['speed-review', id], queryFn: () => studyService.speedReview(id), refetchOnMount: 'always' })
  if (set.isLoading) return <Spinner label="Đang chuẩn bị..." />
  if (set.isError || !set.data) return <PageError>{errorMessage(set.error, 'Không mở được phần ôn nhanh.')}</PageError>
  return <Game key={id} classId={id} data={set.data} />
}

type Phase = { kind: 'intro' } | { kind: 'playing'; startedAt: number } | { kind: 'done'; result: SpeedResult; newBest: boolean }

function Game({ classId, data }: { classId: string; data: SpeedSet }) {
  const userId = useAuthStore((s) => s.user?.id) ?? ''
  const queue = useReviewQueue()
  const qc = useQueryClient()
  const navigate = useNavigate()
  const [phase, setPhase] = useState<Phase>({ kind: 'intro' })
  const [state, setState] = useState<SpeedState | null>(null)
  const [now, setNow] = useState(() => Date.now())
  // Best score seen on this page: the server's at load, raised by rounds played here.
  const [best, setBest] = useState(data.best)
  const stateRef = useRef<SpeedState | null>(null)
  stateRef.current = state
  // A round ends once: the clock's next tick can come before the screen has changed (slow device).
  const ended = useRef(false)
  const playable = playableSpeedItems(data.items, data.pool)
  const canPlay = canPlaySpeed(data.items, data.pool)

  const start = () => {
    ended.current = false
    setState(startSpeed(data.items, data.pool, Math.random))
    const t = Date.now()
    setNow(t)
    setPhase({ kind: 'playing', startedAt: t })
  }

  const finish = useCallback((startedAt: number) => {
    const s = stateRef.current
    if (!s || ended.current) return
    ended.current = true
    const result = speedResult(s)
    if (s.answers.length) {
      // Sent like answers: kept on the device until the server confirms; the server grades it again.
      enqueueReview({
        kind: 'speed', answerId: newAnswerId(), userId, classId, msPlayed: Math.min(Date.now() - startedAt, SPEED_ROUND.seconds * 1000), playedAt: startedAt,
        answers: s.answers.map((a) => ({ wordId: a.item.id, kind: a.kind, picked: a.picked })),
      })
    }
    const newBest = result.correct > best
    if (newBest) setBest(result.correct)
    setPhase({ kind: 'done', result, newBest })
  }, [best, classId, userId])

  // The clock: a tick every 100 ms while playing; time up → the round ends.
  useEffect(() => {
    if (phase.kind !== 'playing') return
    const timer = window.setInterval(() => {
      const t = Date.now()
      setNow(t)
      if (timeLeft(phase.startedAt, t, data.seconds).ms === 0) finish(phase.startedAt)
    }, 100)
    return () => window.clearInterval(timer)
  }, [phase, data.seconds, finish])

  // Once the round is saved, the next visit shows the new best from the server.
  useEffect(() => {
    if (phase.kind === 'done' && queue.pending === 0) void qc.invalidateQueries({ queryKey: ['speed-review', classId] })
  }, [phase.kind, queue.pending, qc, classId])

  const pick = (opt: string) => {
    if (phase.kind !== 'playing' || !state) return
    const nextState = answerSpeed(state, opt, data.pool, Math.random)
    setState(nextState)
    stateRef.current = nextState
    if (nextState.answers.length >= SPEED_ROUND.maxAnswers) finish(phase.startedAt)
  }

  // Number keys 1–4 pick an option.
  useEffect(() => {
    if (phase.kind !== 'playing' || !state?.question) return
    const options = state.question.options
    const onKey = (e: KeyboardEvent) => {
      const i = Number(e.key) - 1
      if (i >= 0 && i < options.length) pick(options[i])
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const leave = () => {
    if (phase.kind === 'playing' && !window.confirm('Dừng lượt chơi? Lượt này sẽ không được tính.')) return
    navigate(`/app/classes/${classId}`)
  }

  return (
    <div className="mx-auto max-w-xl space-y-4">
      <div className="flex items-center gap-3">
        <Btn kind="ghost" size="sm" onClick={leave}>← Thoát</Btn>
        <div className="flex-1 text-sm font-extrabold" style={{ color: C.muted }}>⚡ Ôn nhanh {data.seconds} giây</div>
        {best > 0 && <div className="text-sm font-extrabold" style={{ color: C.brand }}>🏆 Kỷ lục: {best}</div>}
      </div>
      <SaveStatus pending={queue.pending} flushing={queue.flushing} dropped={queue.dropped} onRetry={() => void queue.retry()} />

      {phase.kind === 'intro' && (
        <Card className="space-y-4 py-8 text-center">
          <div className="text-6xl">⚡</div>
          <h1 className="text-3xl font-black" style={{ color: C.ink }}>Ôn nhanh {data.seconds} giây</h1>
          {canPlay ? (
            <>
              <p className="font-semibold" style={{ color: C.ink }}>
                Chọn đúng càng nhiều câu càng tốt trong {data.seconds} giây, với {playable.length} từ em đã học.
              </p>
              <p className="text-sm" style={{ color: C.muted }}>Chơi cho vui để nhớ lâu: sai ở đây không làm mất từ em đã thuộc.</p>
              <Btn size="lg" onClick={start} autoFocus>Bắt đầu!</Btn>
            </>
          ) : (
            <>
              <p className="font-semibold" style={{ color: C.ink }}>
                Em cần học ít nhất {data.minWords} từ (có nghĩa) rồi mới chơi được. Em đã học {playable.length} từ.
              </p>
              <Link to={`/app/classes/${classId}`}><Btn>Về lớp học từ</Btn></Link>
            </>
          )}
        </Card>
      )}

      {phase.kind === 'playing' && state?.question && (
        <Playing state={state} left={timeLeft(phase.startedAt, now, data.seconds)} onPick={pick} />
      )}

      {phase.kind === 'done' && (
        <Card className="space-y-4 py-8 text-center">
          <div className="text-6xl">{phase.newBest ? '🏆' : '⏱'}</div>
          <h1 className="text-3xl font-black" style={{ color: C.ink }}>Hết giờ!</h1>
          <p className="text-xl font-bold" style={{ color: C.ink }}>
            Em trả lời đúng <span style={{ color: C.mint }}>{phase.result.correct}</span>/{phase.result.answered} câu
          </p>
          {phase.result.bestStreak >= 2 && <p className="font-bold" style={{ color: C.coral }}>🔥 Đúng liền {phase.result.bestStreak} câu</p>}
          {phase.newBest && <p className="text-lg font-black" style={{ color: C.brand }} role="status">🎉 Kỷ lục mới của em!</p>}
          <TodayStars saved={queue.pending === 0} />
          {!phase.result.answered && <p style={{ color: C.muted }}>Lượt này em chưa trả lời câu nào nên không được tính.</p>}
          {phase.result.missed.length > 0 && (
            <div className="space-y-2 rounded-2xl p-4 text-left" style={{ background: C.bg }}>
              <div className="font-extrabold" style={{ color: C.ink }}>Từ em chọn nhầm:</div>
              <ul className="space-y-1" aria-label="Từ em chọn nhầm">
                {phase.result.missed.map((m) => <li key={m.id}><b>{m.word}</b><span style={{ color: C.muted }}> — {m.meaning}</span></li>)}
              </ul>
            </div>
          )}
          <div className="flex flex-wrap justify-center gap-2">
            <Btn onClick={start}>Chơi lại</Btn>
            <Link to={`/app/classes/${classId}`}><Btn kind="ghost">Về lớp</Btn></Link>
          </div>
        </Card>
      )}
    </div>
  )
}

function Playing({ state, left, onPick }: { state: SpeedState; left: ReturnType<typeof timeLeft>; onPick: (opt: string) => void }) {
  const q = state.question!
  const last = lastAnswer(state)
  const score = state.answers.filter((a) => a.correct).length
  const hurry = left.seconds <= 10
  return (
    <Card className="space-y-5 py-6">
      <div className="space-y-1">
        <div className="flex items-center justify-between text-lg font-black">
          <span style={{ color: hurry ? C.danger : C.ink }} aria-label="Thời gian còn lại">⏱ {left.seconds} giây</span>
          <span style={{ color: C.mint }} aria-label="Số câu đúng">✓ {score}</span>
        </div>
        <div className="h-3 overflow-hidden rounded-full" style={{ background: C.line }}>
          <div className="h-full rounded-full" style={{ width: `${left.ratio * 100}%`, background: hurry ? C.danger : C.brand }} />
        </div>
        <div className="h-5 text-center text-sm font-bold" aria-live="polite">
          {last && (last.correct
            ? <span style={{ color: C.mint }}>✓ Đúng{state.streak >= 3 ? ` · 🔥 ${state.streak} câu liền` : ''}</span>
            : <span style={{ color: C.danger }}>✗ {last.item.word} = {last.item.meaning}</span>)}
        </div>
      </div>
      <div className="space-y-1 text-center">
        <div className="font-extrabold" style={{ color: C.muted }}>{q.kind === 'wordToMeaning' ? 'Nghĩa của từ' : 'Từ nào có nghĩa là'}</div>
        <div className="text-4xl font-black break-words" style={{ color: C.ink }} data-testid="speed-prompt">{q.kind === 'wordToMeaning' ? q.item.word : q.item.meaning}</div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {q.options.map((opt, i) => (
          <button key={`${state.answers.length}-${opt}`} type="button" onClick={() => onPick(opt)}
            className="flex items-center gap-3 rounded-2xl px-4 py-4 text-left text-lg font-extrabold transition hover:brightness-[0.97]"
            style={{ background: C.white, color: C.ink, border: `3px solid ${C.line}` }}>
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-sm" style={{ background: C.bg, color: C.muted }}>{i + 1}</span>
            <span className="break-words">{opt}</span>
          </button>
        ))}
      </div>
    </Card>
  )
}
