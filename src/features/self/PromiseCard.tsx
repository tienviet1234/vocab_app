import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, Btn, Field } from '@/components/ui'
import { C } from '@/constants/colors'
import { errorMessage } from '@/lib/api'
import { newAnswerId } from '@/lib/reviewQueue'
import { useReviewQueue } from '@/lib/useReviewQueue'
import { selfStudyService, type Goal, type MyGoals } from '@/lib/selfStudyService'
import { useSubmit } from '@/lib/useSubmit'
import { shortDayLabel, type DaySummary } from '@/business/lessonDays'
import { goalAction, goalStatus, goalsToShow, reviewText, stopQuestion } from '@/business/selfStudyView'
import { GOAL_LIMITS, PER_DAY_CHOICES, goalName, goalProblem, goalWhen, type GoalKind, type NewGoal } from '../../../server/src/utils/promiseRules'
import { addDays } from '../../../server/src/utils/srsRules'
import { DayMarks, PromiseBadge } from './promiseParts'

const LENGTHS = [3, 5, 7, 14] as const
/** A finished promise stays on the card this many days. */
const ENDED_SHOWN_DAYS = 7
const WORKS_SHOWN = 2
const LESSON_DAYS_SHOWN = 8

/**
 * Student › class page: "🤝 Lời hứa của em" — goals the student sets, each day marked by the
 * app from the answers, and the way into "Tự nộp bài". No ⭐ here: the badge is the reward.
 */
export function PromiseCard({ classId, days, canListen }: { classId: string; days: readonly DaySummary[]; canListen: boolean }) {
  const q = useQuery({ queryKey: ['my-goals', classId], queryFn: () => selfStudyService.myGoals(classId) })
  const works = useQuery({ queryKey: ['my-self-works', classId], queryFn: () => selfStudyService.myWorks(classId) })
  const [making, setMaking] = useState(false)
  // Answers of a round just finished may still be on their way: look again once all are saved.
  const { pending } = useReviewQueue()
  const refetch = q.refetch
  useEffect(() => { if (pending === 0) void refetch() }, [pending, refetch])

  if (q.isError && !q.data) return <Alert>{errorMessage(q.error, 'Chưa xem được lời hứa của em.')}</Alert>
  if (!q.data) return null
  const d = q.data
  const goals = goalsToShow(d.goals, d.today, ENDED_SHOWN_DAYS)

  return (
    <section className="space-y-4 rounded-3xl p-4 sm:p-5" style={{ background: C.white, border: `2px solid ${C.line}` }} aria-labelledby="promise-title" data-testid="promises">
      <div className="space-y-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="promise-title" className="text-lg font-black sm:text-xl" style={{ color: C.ink }}>🤝 Lời hứa của em</h2>
          <PromiseBadge streak={d.streak} />
        </div>
        <p className="text-sm font-semibold" style={{ color: C.muted }}>Em tự đặt mục tiêu, app tự đánh dấu từng ngày. Cô cũng xem được.</p>
      </div>

      {goals.length > 0 && <ul className="space-y-3">{goals.map((g) => <GoalRow key={g.id} g={g} classId={classId} today={d.today} canListen={canListen} />)}</ul>}

      {making
        ? <GoalForm classId={classId} mine={d} days={days} canListen={canListen} onDone={() => setMaking(false)} />
        : (
          <div className="flex flex-wrap gap-2">
            <Btn kind="soft" onClick={() => setMaking(true)}>🎯 Đặt lời hứa mới</Btn>
            <Link to={`/app/classes/${classId}/self-work`}><Btn kind="ghost">📤 Tự nộp bài cho cô</Btn></Link>
          </div>
        )}

      {!!works.data?.length && (
        <div className="space-y-1.5">
          <h3 className="text-sm font-extrabold" style={{ color: C.ink }}>Bài em tự nộp gần đây</h3>
          <ul className="space-y-1.5">
            {works.data.slice(0, WORKS_SHOWN).map((w) => (
              <li key={w.id}>
                <Link to={`/app/classes/${classId}/self-work`} className="flex flex-wrap items-baseline justify-between gap-x-3 rounded-2xl px-3 py-2 transition hover:brightness-[0.97]" style={{ background: C.bg }}>
                  <span className="min-w-0 font-bold" style={{ color: C.ink, overflowWrap: 'anywhere' }}>{w.title}</span>
                  <span className="text-sm font-extrabold" style={{ color: w.reviewedAt ? C.mintInk : C.muted }}>{reviewText(w)}{w.comment && ' · có lời nhắn'}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}

function GoalRow({ g, classId, today, canListen }: { g: Goal; classId: string; today: string; canListen: boolean }) {
  const qc = useQueryClient()
  const { run, busy, error } = useSubmit()
  const status = goalStatus(g, today)
  const action = goalAction(g, classId, today)
  const running = g.state === 'running'
  const stop = () => {
    if (!window.confirm(stopQuestion(g, today))) return
    void run(async () => { qc.setQueryData<MyGoals>(['my-goals', classId], await selfStudyService.stopGoal(g.id)) })
  }
  return (
    <li className="space-y-3 rounded-2xl p-3 sm:p-4" style={{ background: status.good ? C.mintSoft : C.bg }} data-testid="goal" data-state={g.state}>
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
        <div className="min-w-0">
          <div className="font-black sm:text-lg" style={{ color: C.ink }}>{g.name}</div>
          <div className="text-sm font-bold" style={{ color: C.muted }}>{g.when}</div>
        </div>
        {running && (
          <button type="button" onClick={stop} disabled={busy} className="rounded-lg px-2 py-1 text-sm font-bold underline-offset-2 hover:underline disabled:opacity-60" style={{ color: C.muted }} aria-label={`Dừng lời hứa ${g.name}`}>
            Dừng
          </button>
        )}
      </div>
      {g.kind === 'dailyWords' && <DayMarks goal={g} />}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-extrabold" style={{ color: status.good ? C.mintInk : C.ink }}>{status.good ? '🎉 ' : ''}{status.text}</p>
        {action && (g.kind !== 'listenDay' || canListen) && <Link to={action.to}><Btn size="sm">{action.label} →</Btn></Link>}
      </div>
      {running && g.kind === 'listenDay' && !canListen && <p className="text-sm font-semibold" style={{ color: C.muted }}>Máy này không đọc được tiếng Anh. Em mở app ở máy khác để nghe & gõ nhé.</p>}
      {error && <Alert>{error}</Alert>}
    </li>
  )
}

const chip = (on: boolean) => ({ background: on ? C.brandSoft : C.white, color: on ? C.brand : C.ink, border: `2px solid ${on ? C.brand : C.line}` })
const legend = 'mb-1.5 text-sm font-extrabold'

function GoalForm({ classId, mine, days, canListen, onDone }: {
  classId: string; mine: MyGoals; days: readonly DaySummary[]; canListen: boolean; onDone: () => void
}) {
  const qc = useQueryClient()
  const { run, busy, error, setError } = useSubmit()
  // One id per form: a tap sent twice is one promise.
  const [clientId] = useState(newAnswerId)
  const [kind, setKind] = useState<GoalKind>('dailyWords')
  const choices = PER_DAY_CHOICES.filter((n) => n <= mine.words)
  const [perDay, setPerDay] = useState<number | null>(choices.includes(10) ? 10 : choices[0] ?? null)
  const [from, setFrom] = useState(mine.today)
  const [to, setTo] = useState(addDays(mine.today, 6))
  const lessons = days.filter((d) => d.classCount > 0).slice(0, LESSON_DAYS_SHOWN)
  const [lesson, setLesson] = useState<string | null>(lessons[0]?.date ?? null)
  const [by, setBy] = useState(addDays(mine.today, 2))

  const goal: NewGoal = kind === 'dailyWords' ? { kind, from, to, perDay } : { kind, to: by, lessonDate: lesson }
  const problem = goalProblem(goal, { today: mine.today, words: mine.words, dayWords: lessons.find((d) => d.date === lesson)?.classCount ?? 0, goals: mine.goals })
  const length = Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1
  const save = () => {
    if (problem) { setError(problem); return }
    void run(async () => {
      const body = { clientId, kind, to: goal.to, ...(kind === 'dailyWords' ? { from, perDay: perDay! } : { lessonDate: lesson! }) }
      qc.setQueryData<MyGoals>(['my-goals', classId], await selfStudyService.setGoal(classId, body))
      onDone()
    })
  }
  const kinds = [
    { key: 'dailyWords' as const, emoji: '📅', label: 'Mỗi ngày ôn từ' },
    ...(canListen && lessons.length ? [{ key: 'listenDay' as const, emoji: '🎧', label: 'Nghe & gõ hết 1 buổi' }] : []),
  ]

  return (
    <form className="space-y-4 rounded-2xl p-4" style={{ background: C.bg }} onSubmit={(e) => { e.preventDefault(); save() }} data-testid="goal-form">
      {kinds.length > 1 && (
        <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Em hứa điều gì?">
          {kinds.map((k) => (
            <button key={k.key} type="button" role="radio" aria-checked={kind === k.key} onClick={() => { setKind(k.key); setError(null) }} className="rounded-2xl px-4 py-3 text-left font-extrabold transition hover:brightness-[0.97]" style={chip(kind === k.key)}>
              <span className="mr-2 text-xl" aria-hidden="true">{k.emoji}</span>{k.label}
            </button>
          ))}
        </div>
      )}
      {kind === 'dailyWords' ? (
        <>
          <div>
            <div className={legend} style={{ color: C.ink }}>Mỗi ngày mấy từ?</div>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Số từ mỗi ngày">
              {choices.map((n) => (
                <button key={n} type="button" role="radio" aria-checked={perDay === n} onClick={() => setPerDay(n)} className="h-12 min-w-12 rounded-2xl px-4 text-lg font-black transition hover:brightness-[0.97]" style={chip(perDay === n)}>{n}</button>
              ))}
              {!choices.length && <p className="font-semibold" style={{ color: C.muted }}>Lớp chưa đủ từ để đặt lời hứa này. Đợi cô thêm từ nhé.</p>}
            </div>
          </div>
          <div className="space-y-2">
            <div className={legend} style={{ color: C.ink }}>Trong bao lâu?</div>
            <div className="flex flex-wrap gap-2" aria-label="Chọn nhanh số ngày">
              {LENGTHS.map((n) => (
                <button key={n} type="button" aria-pressed={length === n} onClick={() => setTo(addDays(from, n - 1))} className="rounded-2xl px-4 py-2.5 font-extrabold transition hover:brightness-[0.97]" style={chip(length === n)}>{n} ngày</button>
              ))}
            </div>
            <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2">
              <Field label="Từ ngày" type="date" value={from} min={mine.today} max={addDays(mine.today, GOAL_LIMITS.startAhead)}
                onChange={(e) => { const v = e.target.value; if (!v) return; setTo(addDays(v, Math.max(0, length - 1))); setFrom(v) }} />
              <Field label="Đến ngày" type="date" value={to} min={from} max={addDays(from, GOAL_LIMITS.days - 1)} onChange={(e) => { if (e.target.value) setTo(e.target.value) }} />
            </div>
          </div>
          <p className="text-sm font-semibold" style={{ color: C.muted }}>Ôn tập hay học lại buổi nào cũng tính. Mỗi từ tính 1 lần trong ngày, khi em trả lời đúng.</p>
        </>
      ) : (
        <>
          <div>
            <div className={legend} style={{ color: C.ink }}>Buổi nào?</div>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Buổi học">
              {lessons.map((l) => (
                <button key={l.date} type="button" role="radio" aria-checked={lesson === l.date} onClick={() => setLesson(l.date)} className="rounded-2xl px-3 py-2 font-extrabold transition hover:brightness-[0.97]" style={chip(lesson === l.date)}>
                  {shortDayLabel(l.date)} <span className="text-sm font-bold">({l.classCount} từ)</span>
                </button>
              ))}
            </div>
          </div>
          <div className="max-w-56">
            <Field label="Hẹn xong ngày" type="date" value={by} min={mine.today} max={addDays(mine.today, GOAL_LIMITS.days - 1)} onChange={(e) => { if (e.target.value) setBy(e.target.value) }} />
          </div>
          <p className="text-sm font-semibold" style={{ color: C.muted }}>Tính từ lúc em hứa: nghe và trả lời đúng mỗi từ ít nhất 1 lần.</p>
        </>
      )}
      <p className="rounded-2xl px-4 py-3 font-extrabold" style={{ background: C.sunSoft, color: C.ink }} role="status">
        {problem ?? `Em hứa: ${goalName(goal)}, ${goalWhen({ ...goal, from })}.`}
      </p>
      <div className="flex flex-wrap gap-2">
        <Btn type="submit" size="lg" disabled={busy || !!problem}>{busy ? 'Đang lưu...' : '🤝 Em hứa!'}</Btn>
        <Btn kind="ghost" size="lg" onClick={onDone}>Thôi</Btn>
      </div>
      {error && error !== problem && <Alert>{error}</Alert>}
    </form>
  )
}
