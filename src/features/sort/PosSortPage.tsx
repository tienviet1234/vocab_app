import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Btn, Card, Spinner, PageError } from '@/components/ui'
import { C } from '@/constants/colors'
import { TodayStars } from '@/features/points/DailyGoalCard'
import { errorMessage } from '@/lib/api'
import { posSortService } from '@/lib/posSortService'
import { enqueueReview, newAnswerId } from '@/lib/reviewQueue'
import { useReviewQueue } from '@/lib/useReviewQueue'
import { useAuthStore } from '@/store/authStore'
import { longDayLabel } from '@/business/lessonDays'
import {
  answerSort, currentSortStep, isSortFinished, nextSort, sortProgress, sortSummary, startSort,
  type SortItem, type SortState,
} from '@/business/posSortSession'
import { IpaLine } from '@/features/vocab/WordDetails'
import { SaveStatus, useEnter } from '@/features/study/SaveStatus'
import { SpeakButtons } from '@/features/study/SpeakButtons'
import { useSpeech } from '@/lib/speech'
import { POS_INFO, type PosCode } from '../../../server/src/utils/dictionaryRules'

/** Box colours by position (the teacher picks 2–4 boxes). */
const BOX_COLORS = [
  { fg: C.brand, bg: C.brandSoft }, { fg: C.mint, bg: C.mintSoft }, { fg: C.coral, bg: C.coralSoft }, { fg: C.ink, bg: C.sunSoft },
]
const posNames = (list: readonly PosCode[]) => list.map((p) => `${POS_INFO[p].label} (${POS_INFO[p].abbr})`).join(' hoặc ')

/** /app/classes/:id/sort?date=YYYY-MM-DD | ?mode=mistakes — "Xếp loại từ" for a student. */
export function PosSortPage() {
  const { id = '' } = useParams()
  const [params] = useSearchParams()
  const date = params.get('date')
  const mistakes = params.get('mode') === 'mistakes'
  const round = useQuery({
    queryKey: ['pos-sort-items', id, mistakes ? 'mistakes' : date],
    queryFn: () => posSortService.items(id, mistakes ? { mode: 'mistakes' } : { date: date ?? '' }),
    staleTime: Infinity, refetchOnMount: 'always', gcTime: 0,
  })

  if (round.isLoading) return <Spinner label="Đang chuẩn bị bài..." />
  if (round.isError || !round.data) return <PageError>{errorMessage(round.error, 'Không mở được bài xếp loại từ.')}</PageError>
  const title = mistakes ? '🧩 Luyện lại từ em hay xếp sai' : `🧩 Xếp loại từ ${date ? longDayLabel(date) : ''}`
  if (!round.data.items.length) {
    return (
      <Card className="space-y-3 py-10 text-center">
        <div className="text-6xl">{mistakes ? '🎉' : '🧩'}</div>
        <h1 className="text-2xl font-black" style={{ color: C.ink }}>
          {mistakes ? 'Em không còn từ nào xếp sai!' : 'Ngày này chưa có từ nào để xếp loại.'}
        </h1>
        {!mistakes && round.data.skipped > 0 && (
          <p style={{ color: C.muted }}>{round.data.skipped} từ chưa có loại từ phù hợp với các hộp của lớp.</p>
        )}
        <Link to={`/app/classes/${id}`}><Btn className="mt-2">Về lớp</Btn></Link>
      </Card>
    )
  }
  return <Round key={`${id}-${mistakes ? 'm' : date}`} classId={id} title={title} boxes={round.data.boxes} items={round.data.items} skipped={mistakes ? 0 : round.data.skipped} />
}

function Round({ classId, title, boxes, items, skipped }: { classId: string; title: string; boxes: PosCode[]; items: SortItem[]; skipped: number }) {
  const [state, setState] = useState<SortState>(() => startSort(items))
  const userId = useAuthStore((s) => s.user?.id) ?? ''
  const queue = useReviewQueue()
  const qc = useQueryClient()
  const navigate = useNavigate()
  const startedAt = useRef(Date.now())
  const step = currentSortStep(state)
  const finished = isSortFinished(state)
  const speech = useSpeech()
  useEffect(() => { if (state.phase === 'question') startedAt.current = Date.now() }, [state.phase, state.index])
  useEffect(() => {
    if (finished) void qc.invalidateQueries({ queryKey: ['pos-sort-items', classId, 'mistakes'] })
  }, [finished, qc, classId])

  const choose = (box: PosCode) => {
    if (!step || state.phase !== 'question') return
    const { state: nextState, send } = answerSort(state, box, boxes)
    if (send) enqueueReview({ kind: 'sort', answerId: newAnswerId(), userId, wordId: step.item.id, chosen: box, msSpent: Date.now() - startedAt.current, answeredAt: Date.now() })
    setState(nextState)
  }
  // Number keys 1–4 = boxes.
  useEffect(() => {
    if (state.phase !== 'question') return
    const onKey = (e: KeyboardEvent) => {
      const i = Number(e.key) - 1
      if (i >= 0 && i < boxes.length) choose(boxes[i])
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })
  useEnter(() => setState(nextSort), state.phase === 'feedback')

  const leave = () => {
    if (!finished && state.index > 0 && !window.confirm('Dừng bài? Các từ em đã xếp vẫn được lưu.')) return
    navigate(`/app/classes/${classId}`)
  }

  return (
    <div className="mx-auto max-w-xl space-y-4">
      <div className="flex items-center gap-3">
        <Btn kind="ghost" size="sm" onClick={leave}>← Thoát</Btn>
        <div className="flex-1">
          <div className="text-sm font-extrabold" style={{ color: C.muted }}>{title}</div>
          <div className="mt-1 h-3 overflow-hidden rounded-full" style={{ background: C.line }} role="progressbar" aria-valuenow={Math.round(sortProgress(state) * 100)} aria-valuemin={0} aria-valuemax={100}>
            <div className="h-full rounded-full transition-all" style={{ width: `${sortProgress(state) * 100}%`, background: C.mint }} />
          </div>
        </div>
      </div>
      <SaveStatus pending={queue.pending} flushing={queue.flushing} dropped={queue.dropped} onRetry={() => void queue.retry()} />

      {finished ? (
        <Finished state={state} classId={classId} saved={queue.pending === 0} onAgain={(missed) => setState(startSort(missed))} />
      ) : step ? (
        <Card className="space-y-5 py-8">
          <div className="space-y-2 text-center">
            <div className="font-extrabold" style={{ color: step.retry ? C.coral : C.muted }}>
              {step.retry ? 'Thử lại từ này nhé — ' : ''}Từ này thuộc loại nào?
            </div>
            <div className="text-4xl font-black break-words" style={{ color: C.ink }} data-testid="sort-word">{step.item.word}</div>
            <div className="flex justify-center"><IpaLine ipaUS={step.item.ipaUS} ipaUK={step.item.ipaUK} /></div>
            {speech.available && <SpeakButtons word={step.item.word} speak={speech.speak} />}
            {step.item.meaning && <div className="text-lg font-bold" style={{ color: C.muted }}>{step.item.meaning}</div>}
          </div>

          <div className={`grid gap-3 ${boxes.length === 2 ? 'grid-cols-2' : boxes.length === 3 ? 'grid-cols-3' : 'grid-cols-2'}`} role="group" aria-label="Các hộp loại từ">
            {boxes.map((b, i) => {
              const color = BOX_COLORS[i % BOX_COLORS.length]
              const picked = state.phase === 'feedback' && state.last?.chosen === b
              const right = state.phase === 'feedback' && state.last?.expected.includes(b)
              const border = picked ? (state.last?.correct ? C.mint : C.danger) : right ? C.mint : color.fg
              return (
                <button
                  key={b} type="button" onClick={() => choose(b)} disabled={state.phase !== 'question'}
                  aria-label={`${POS_INFO[b].label} (${POS_INFO[b].abbr})`}
                  className="flex min-h-28 flex-col items-center justify-center gap-1 rounded-2xl px-2 py-3 text-center transition hover:brightness-[0.97] disabled:cursor-default"
                  style={{ background: color.bg, color: color.fg, border: `3px ${right || picked ? 'solid' : 'dashed'} ${border}` }}
                >
                  <span className="text-2xl" aria-hidden>📦</span>
                  <span className="text-lg font-black leading-tight">{POS_INFO[b].label}</span>
                  <span className="text-sm font-extrabold">({POS_INFO[b].abbr}) · {state.placed[b] ?? 0} từ</span>
                  <span className="text-xs font-bold opacity-70" aria-hidden>phím {i + 1}</span>
                </button>
              )
            })}
          </div>

          {state.phase === 'feedback' && state.last && (
            <div className="space-y-3 rounded-2xl p-4 text-center" style={{ background: state.last.correct ? C.mintSoft : C.dangerSoft }} role="status">
              <div className="text-2xl font-black" style={{ color: state.last.correct ? C.mint : C.danger }}>
                {state.last.correct ? 'Đúng rồi! 🎉' : 'Chưa đúng rồi'}
              </div>
              <div className="text-lg" style={{ color: C.ink }}>
                <b>“{step.item.word}”</b> là {posNames(state.last.expected)}.
              </div>
              {!state.last.correct && !step.retry && <div className="text-sm font-semibold" style={{ color: C.muted }}>Từ này sẽ quay lại cuối bài.</div>}
              <Btn size="lg" onClick={() => setState(nextSort)} autoFocus>Tiếp →</Btn>
            </div>
          )}
        </Card>
      ) : null}
      {skipped > 0 && !finished && (
        <p className="text-center text-xs" style={{ color: C.muted }}>{skipped} từ của ngày này chưa có loại từ phù hợp với các hộp nên không có trong bài.</p>
      )}
    </div>
  )
}

function Finished({ state, classId, saved, onAgain }: { state: SortState; classId: string; saved: boolean; onAgain: (missed: SortItem[]) => void }) {
  const s = sortSummary(state)
  return (
    <Card className="space-y-4 py-8 text-center">
      <div className="text-6xl">{s.rightFirstTime === s.total ? '🏆' : '🧩'}</div>
      <h1 className="text-3xl font-black" style={{ color: C.ink }}>Xong bài xếp loại từ!</h1>
      <p className="text-lg font-bold" style={{ color: C.muted }}>Đúng ngay lần đầu: {s.rightFirstTime}/{s.total} từ</p>
      <TodayStars saved={saved} />
      {s.mistakes.length > 0 && (
        <div className="mx-auto max-w-md space-y-1 rounded-2xl p-3 text-left" style={{ background: C.bg }}>
          <div className="font-extrabold" style={{ color: C.ink }}>Các từ em xếp nhầm:</div>
          <ul className="space-y-1" aria-label="Các từ em xếp nhầm">
            {s.mistakes.map((m) => (
              <li key={m.item.id} className="text-sm" style={{ color: C.ink }}>
                <b>{m.item.word}</b>: em chọn {POS_INFO[m.chosen].label}, đúng là <b style={{ color: C.mint }}>{posNames(m.expected)}</b>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="flex flex-wrap justify-center gap-3">
        {s.mistakes.length > 0 && <Btn size="lg" onClick={() => onAgain(s.mistakes.map((m) => m.item))}>Luyện lại {s.mistakes.length} từ sai</Btn>}
        <Link to={`/app/classes/${classId}`}><Btn size="lg" kind="ghost">Về lớp</Btn></Link>
      </div>
    </Card>
  )
}
