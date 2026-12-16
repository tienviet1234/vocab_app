import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Alert, Btn, Card, Spinner, PageError } from '@/components/ui'
import { C } from '@/constants/colors'
import { errorMessage, isNotFound } from '@/lib/api'
import { classService } from '@/lib/services'
import { studyService, type MyProgress, type WordStatus } from '@/lib/studyService'
import { KIND_INFO, STUDENT_KINDS, vocabService, type StudentVocabKind, type VocabWord } from '@/lib/vocabService'
import { AddWordsPanel } from '@/features/vocab/AddWordsPanel'
import { DayPicker } from '@/features/vocab/DayPicker'
import { WordList } from '@/features/vocab/WordList'
import { useVocabDay } from '@/features/vocab/useVocabDay'
import { AccentPicker, FillDetailsButton } from '@/features/vocab/WordDetails'
import { posSortService } from '@/lib/posSortService'
import { useReviewQueue } from '@/lib/useReviewQueue'
import { isSortable, posBoxesOf } from '../../../server/src/utils/posSortRules'
import { SPEED_ROUND } from '../../../server/src/utils/speedRules'
import { useSpeech } from '@/lib/speech'
import { DailyGoalCard } from '@/features/points/DailyGoalCard'
import { ClassHomework } from '@/features/homework/StudentHomework'
import { ClassTests } from '@/features/tests/ClassTests'
import { PromiseCard } from '@/features/self/PromiseCard'
import { AnimIcon } from '@/components/AnimIcon'

/** Student: today's review, the teacher's words of each lesson day, and their own notebook. */
export function StudentClassPage() {
  const { id = '' } = useParams()
  const cls = useQuery({ queryKey: ['class', id], queryFn: () => classService.getForStudent(id) })
  const progress = useQuery({ queryKey: ['my-progress', id], queryFn: () => studyService.myProgress(id) })
  const { today, date, setDate, days, words, refresh: refreshWords } = useVocabDay(id)
  const [kind, setKind] = useState<StudentVocabKind>('assigned')
  const classWords = useMemo(() => (words.data ?? []).filter((w) => w.scope === 'class'), [words.data])
  const mine = useMemo(() => (words.data ?? []).filter((w) => w.scope === 'student'), [words.data])
  const statusById = useMemo(() => new Map((progress.data?.words ?? []).map((w) => [w.wordId, w.status])), [progress.data])
  const statusOf = (w: VocabWord): WordStatus => statusById.get(w.id) ?? 'new'
  // Words the student last sorted wrong — the "luyện lại" button shows only when there are some.
  const sortMistakes = useQuery({ queryKey: ['pos-sort-items', id, 'mistakes'], queryFn: () => posSortService.items(id, { mode: 'mistakes' }) })
  // Answers of a round just finished may still be on their way: count again once all are saved.
  const { pending } = useReviewQueue()
  const refetchMistakes = sortMistakes.refetch
  useEffect(() => { if (pending === 0) void refetchMistakes() }, [pending, refetchMistakes])
  const refresh = () => Promise.all([refreshWords(), progress.refetch()])
  const speech = useSpeech()

  if (cls.isLoading || days.isLoading) return <Spinner />
  if (cls.isError) {
    return <PageError hint={isNotFound(cls.error) ? 'Nếu cô vừa cho em ra khỏi lớp hoặc đổi mã lớp, em hỏi cô mã lớp rồi nhập ở trang chính để vào lại. Sao và hộp mù của em vẫn còn nguyên.' : undefined}>{errorMessage(cls.error, 'Không mở được lớp này.')}</PageError>
  }
  if (days.isError) return <PageError>{errorMessage(days.error)}</PageError>

  const dayTotal = classWords.length + mine.length
  const boxes = posBoxesOf(cls.data ?? {})
  const sortableCount = [...classWords, ...mine].filter((w) => isSortable(w.pos, boxes)).length
  const toRetry = sortMistakes.data?.items.length ?? 0
  const dayStats = progress.data?.byDate.find((d) => d.date === date)
  const difficult = progress.data?.summary.difficult ?? 0
  const studied = (progress.data?.summary.learning ?? 0) + (progress.data?.summary.mastered ?? 0)

  return (
    <div className="space-y-5">
      <div>
        <Link to="/app" className="text-sm font-bold" style={{ color: C.muted }}>← Trang chủ</Link>
        <h1 className="text-3xl font-black" style={{ color: C.ink }}>{cls.data?.name}</h1>
        <p className="font-semibold" style={{ color: C.muted }}>{cls.data?.teacherName}</p>
      </div>

      <ClassTests classId={id} />
      <ClassHomework classId={id} />
      <DailyGoalCard classId={id} leaderboardOn={cls.data?.leaderboardOn !== false} />
      <PromiseCard classId={id} days={days.data ?? []} canListen={speech.available} />
      <ReviewCard classId={id} data={progress.data} error={progress.isError ? errorMessage(progress.error) : null} />

      <div className="flex flex-wrap gap-2">
        <Link to={`/app/classes/${id}/groups`}><Btn kind="soft">📂 Nhóm từ của em</Btn></Link>
        {studied >= SPEED_ROUND.minWords && <Link to={`/app/classes/${id}/speed`}><Btn kind="soft">⚡ Ôn nhanh {SPEED_ROUND.seconds} giây</Btn></Link>}
        {difficult > 0 && <Link to={`/app/classes/${id}/study?mode=difficult`}><Btn kind="soft">😣 Luyện {difficult} từ khó</Btn></Link>}
        {toRetry > 0 && <Link to={`/app/classes/${id}/sort?mode=mistakes`}><Btn kind="soft">🧩 Luyện lại {toRetry} từ em xếp sai</Btn></Link>}
      </div>

      <DayPicker days={days.data ?? []} selected={date} today={today} onSelect={setDate} countOf={(d) => d.classCount + d.notebookCount} />
      {words.isError && <Alert>{errorMessage(words.error)}</Alert>}

      {dayTotal > 0 && (
        <div className="flex flex-wrap items-center gap-3">
          <Link to={`/app/classes/${id}/study?date=${date}`}><Btn size="lg">▶ Học {dayTotal} từ của ngày này</Btn></Link>
          {/* Only where the device can read English aloud. */}
          {speech.available && <Link to={`/app/classes/${id}/study?date=${date}&listen=1`}><Btn size="lg" kind="soft"><AnimIcon name="speaker" size={28} />Nghe & gõ</Btn></Link>}
          {sortableCount > 0 && <Link to={`/app/classes/${id}/sort?date=${date}`}><Btn size="lg" kind="soft">🧩 Xếp loại từ ({sortableCount} từ)</Btn></Link>}
          {dayStats && <span className="font-bold" style={{ color: C.muted }}>🟢 Đã thuộc {dayStats.mastered}/{dayStats.total}</span>}
        </div>
      )}

      <Card className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xl font-black" style={{ color: C.ink }}>📚 Từ cô dạy ({classWords.length})</h2>
          <AccentPicker />
        </div>
        {words.isLoading ? <Spinner /> : (
          <WordList words={classWords} canEdit={() => false} onChanged={refresh} statusOf={statusOf} emptyText="Cô chưa đưa từ của buổi này lên." />
        )}
      </Card>

      <Card className="space-y-4">
        <div>
          <h2 className="text-xl font-black" style={{ color: C.ink }}>📒 Sổ từ của em ({mine.length})</h2>
          <p className="text-sm" style={{ color: C.muted }}>Ghi lại những từ em cần học thêm của buổi này. Từ có nhãn "Cô ghi" là cô thêm cho em.</p>
        </div>
        {/* Only words the student wrote: the teacher's entries stay the teacher's. */}
        <FillDetailsButton key={`fill-${date}`} classId={id} date={date} onDone={refresh} words={mine.filter((w) => !w.addedByTeacher)} />
        {STUDENT_KINDS.map((k) => {
          const list = mine.filter((w) => w.kind === k)
          if (!list.length) return null
          return (
            <section key={k}>
              <h3 className="font-extrabold" style={{ color: C.brand }}>{KIND_INFO[k].emoji} {KIND_INFO[k].studentLabel} ({list.length})</h3>
              {/* Words the teacher put into the notebook are read-only for the student. */}
              <WordList words={list} canEdit={(w) => !w.addedByTeacher} onChanged={refresh} statusOf={statusOf} emptyText="" />
            </section>
          )
        })}

        <div className="space-y-2">
          <div className="font-extrabold" style={{ color: C.ink }}>Em ghi từ vào sổ vì sao?</div>
          <div className="grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Ghi vào sổ vì">
            {STUDENT_KINDS.map((k) => (
              <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => setKind(k)}
                className="rounded-2xl px-3 py-3 text-left font-extrabold transition"
                style={{ background: kind === k ? C.brandSoft : C.white, color: kind === k ? C.brand : C.ink, border: `2px solid ${kind === k ? C.brand : C.line}` }}
              >
                <span className="mr-1 text-xl">{KIND_INFO[k].emoji}</span>{KIND_INFO[k].studentLabel}
              </button>
            ))}
          </div>
          <AddWordsPanel
            key={date}
            existingWords={mine.map((w) => w.word)}
            onSave={async (items) => {
              const r = await vocabService.create({ classId: id, date, scope: 'student', kind, items })
              await refresh()
              return r
            }}
          />
        </div>
      </Card>
    </div>
  )
}

function ReviewCard({ classId, data, error }: { classId: string; data?: MyProgress; error: string | null }) {
  if (error) return <Alert>{error}</Alert>
  if (!data) return null
  const { summary } = data
  if (!summary.total) return null
  const fresh = Math.min(summary.new, 10)
  const todo = summary.dueToday + fresh
  return (
    <Card className="flex flex-wrap items-center justify-between gap-4" >
      <div className="flex items-start gap-3">
        <AnimIcon name={todo ? 'book' : 'check'} size={52} />
        <div>
        <div className="text-xl font-black" style={{ color: C.ink }}>Ôn tập hôm nay</div>
        <p className="font-semibold" style={{ color: C.muted }}>
          {todo ? `${summary.dueToday} từ đến hạn ôn${fresh ? `, ${fresh} từ mới` : ''}.` : 'Em đã ôn xong hôm nay! 🎉'}
        </p>
        <p className="text-sm font-bold" style={{ color: C.muted }}>
          🟢 Đã thuộc {summary.mastered} · 🟡 Đang học {summary.learning} · ⚪ Mới {summary.new} (tổng {summary.total} từ)
        </p>
        </div>
      </div>
      {todo > 0 && <Link to={`/app/classes/${classId}/study`}><Btn size="lg" hop>Bắt đầu ôn</Btn></Link>}
    </Card>
  )
}
