import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, Btn, Field, TextArea } from '@/components/ui'
import { C } from '@/constants/colors'
import { errorMessage } from '@/lib/api'
import { selfStudyService, type ClassGoals, type ClassSelfWork } from '@/lib/selfStudyService'
import { useSubmit } from '@/lib/useSubmit'
import { timeAndDay } from '@/business/homeworkView'
import { goalStatus, goalsToShow, reviewText, waitingText } from '@/business/selfStudyView'
import { HOMEWORK_LIMITS } from '../../../server/src/utils/homeworkRules'
import { reviewProblem } from '../../../server/src/utils/promiseRules'
import { DayMarks, PromiseBadge } from './promiseParts'
import { WorkContent } from './SelfWorkPage'

const useClassWorks = (classId: string) => useQuery({ queryKey: ['class-self-works', classId], queryFn: () => selfStudyService.classWorks(classId) })
const ENDED_SHOWN_DAYS = 7

/** "🌱 2 bài em tự nộp chưa xem" on the teacher's class card (nothing when none waits). */
export function SelfWorkBadge({ classId }: { classId: string }) {
  const q = useClassWorks(classId)
  const text = waitingText(q.data?.filter((w) => !w.reviewedAt).length ?? 0)
  if (!text) return null
  return <div className="mt-2 mr-2 inline-block rounded-full px-3 py-1 text-sm font-extrabold" style={{ background: C.mintSoft, color: C.ink }} data-testid="self-work-badge">🌱 {text}</div>
}

/**
 * Teacher › class › "📝 Bài tập": what students do without being asked — work handed in on their
 * own (look, comment, score if she wants) and the goals they set. Hidden while there is neither.
 */
export function SelfStudyCard({ classId }: { classId: string }) {
  const works = useClassWorks(classId)
  const goals = useQuery({ queryKey: ['class-goals', classId], queryFn: () => selfStudyService.classGoals(classId) })
  const [seenOpen, setSeenOpen] = useState(false)
  const [goalsOpen, setGoalsOpen] = useState(false)
  if ((works.isError && !works.data) || (goals.isError && !goals.data)) return <Alert>{errorMessage(works.error ?? goals.error, 'Không tải được phần em tự học.')}</Alert>
  if (!works.data || !goals.data) return null
  const waiting = works.data.filter((w) => !w.reviewedAt)
  const seen = works.data.filter((w) => w.reviewedAt)
  const { today } = goals.data
  const students = goals.data.students.map((s) => ({ ...s, goals: goalsToShow(s.goals, today, ENDED_SHOWN_DAYS) })).filter((s) => s.goals.length)
  if (!works.data.length && !students.length) return null

  return (
    <section className="space-y-3 rounded-3xl p-4" style={{ background: C.mintSoft }} data-testid="self-study" aria-labelledby="self-study-title">
      <div>
        <h2 id="self-study-title" className="text-lg font-black" style={{ color: C.ink }}>🌱 Em tự học</h2>
        <p className="text-sm font-semibold" style={{ color: C.ink }}>Bài các em tự nộp dù cô không giao, và lời hứa các em tự đặt. Không tính vào bài tập, không cộng ⭐.</p>
      </div>
      {waiting.length > 0 && (
        <div className="space-y-2">
          <h3 className="font-extrabold" style={{ color: C.ink }}>📬 Chưa xem ({waiting.length})</h3>
          {waiting.map((w) => <ReviewCard key={w.id} w={w} classId={classId} />)}
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {students.length > 0 && <Btn kind="ghost" size="sm" aria-expanded={goalsOpen} onClick={() => setGoalsOpen((v) => !v)}>🤝 {goalsOpen ? 'Ẩn' : 'Xem'} lời hứa của {students.length} em</Btn>}
        {seen.length > 0 && <Btn kind="ghost" size="sm" aria-expanded={seenOpen} onClick={() => setSeenOpen((v) => !v)}>👀 {seenOpen ? 'Ẩn' : 'Xem lại'} {seen.length} bài đã xem</Btn>}
      </div>
      {goalsOpen && students.length > 0 && <GoalList students={students} classId={classId} today={today} />}
      {seenOpen && seen.map((w) => <ReviewCard key={w.id} w={w} classId={classId} />)}
    </section>
  )
}

function GoalList({ students, classId, today }: { students: ClassGoals['students']; classId: string; today: string }) {
  return (
    <ul className="space-y-2" data-testid="class-goals">
      {students.map((s) => (
        <li key={s.studentId} className="space-y-2 rounded-2xl p-3" style={{ background: C.white }}>
          <div className="flex flex-wrap items-center gap-2">
            <Link to={`/app/classes/${classId}/students/${s.studentId}`} className="font-extrabold underline-offset-2 hover:underline" style={{ color: C.ink }} title="Mở hồ sơ học tập">{s.name}</Link>
            <PromiseBadge streak={s.streak} small />
            {s.settled > 0 && <span className="text-sm font-semibold" style={{ color: C.muted }}>giữ lời {s.kept}/{s.settled} ngày</span>}
          </div>
          {s.goals.map((g) => (
            <div key={g.id} className="space-y-1.5">
              <p className="text-sm font-bold" style={{ color: C.ink }}>{g.name} <span style={{ color: C.muted }}>· {g.when} · {goalStatus(g, today).text}</span></p>
              {g.kind === 'dailyWords' && <DayMarks goal={g} small />}
            </div>
          ))}
        </li>
      ))}
    </ul>
  )
}

/** Look only ("Đã xem"), or with a comment and / or a score: both are the teacher's choice. */
function ReviewCard({ w, classId }: { w: ClassSelfWork; classId: string }) {
  const qc = useQueryClient()
  const [score, setScore] = useState(w.score != null ? String(w.score) : '')
  const [comment, setComment] = useState(w.comment)
  const [saved, setSaved] = useState(false)
  const { run, busy, error, setError } = useSubmit()
  const save = (e: FormEvent) => {
    e.preventDefault()
    const n = score.trim() === '' ? null : Number(score.replace(',', '.'))
    const issue = reviewProblem(n)
    if (issue) { setError(issue); return }
    setSaved(false)
    void run(async () => {
      await selfStudyService.review(w.id, n, comment)
      setSaved(true)
      await qc.invalidateQueries({ queryKey: ['class-self-works', classId] })
    })
  }
  const plain = !score.trim() && !comment.trim()
  return (
    <div className="space-y-3 rounded-2xl p-4" style={{ background: C.white }} data-testid="self-work">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="text-lg font-black" style={{ color: C.ink }}>{w.studentName}</span>
        <span className="font-bold" style={{ color: C.brand, overflowWrap: 'anywhere' }}>{w.title}</span>
        <span className="text-sm font-semibold" style={{ color: C.muted }}>nộp lúc {timeAndDay(w.submittedAt)}</span>
        {w.reviewedAt && <span className="rounded-full px-2 py-0.5 text-xs font-extrabold" style={{ background: C.mintSoft, color: C.mintInk }}>{reviewText(w).replace('Cô đã', 'Đã')}</span>}
      </div>
      <WorkContent w={w} studentName={w.studentName} />
      <form onSubmit={save} className="space-y-2">
        <div className="grid gap-2 sm:grid-cols-[9rem_1fr]">
          <Field label="Điểm (nếu muốn)" inputMode="decimal" value={score} onChange={(e) => { setScore(e.target.value); setSaved(false) }} />
          <TextArea label="Lời nhắn cho em (nếu muốn)" rows={2} value={comment} maxLength={HOMEWORK_LIMITS.comment} onChange={(e) => { setComment(e.target.value); setSaved(false) }} />
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Btn type="submit" disabled={busy}>{busy ? 'Đang lưu...' : w.reviewedAt ? 'Lưu lại' : plain ? '👀 Đã xem' : 'Gửi cho em'}</Btn>
          {saved && <span className="font-bold" style={{ color: C.mintInk }}>✓ Đã lưu</span>}
        </div>
        {error && <Alert>{error}</Alert>}
      </form>
    </div>
  )
}

