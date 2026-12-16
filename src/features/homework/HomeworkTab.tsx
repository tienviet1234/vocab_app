import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, Btn, Card, Field, Spinner, TextArea } from '@/components/ui'
import { C } from '@/constants/colors'
import { errorMessage } from '@/lib/api'
import { homeworkService, type AssignmentCounts, type GradingSubmission, type HomeworkBoard, type TeacherAssignment } from '@/lib/homeworkService'
import { pictureSrc } from '@/lib/vocabService'
import type { TeacherClassDetail } from '@/lib/services'
import { useSubmit } from '@/lib/useSubmit'
import { DayPicker } from '@/features/vocab/DayPicker'
import { useVocabDay } from '@/features/vocab/useVocabDay'
import { shortDayLabel } from '@/business/lessonDays'
import {
  HOMEWORK_KIND_INFO, HOMEWORK_KIND_ORDER, SET_EMOJI, boardColumns, cellView, columnCounts, countText, followUpLine, formatScore, fromLocalInput, partsSummary, pieceName, taskText, timeAndDay, toLocalInput, unitStatusFrom,
  type BoardColumn,
} from '@/business/homeworkView'
import {
  DAY_WORD_KINDS, GOALS, HOMEWORK_LIMITS, SET_MIN_PARTS, bundleProblem, defaultDueAt, dueLabel, isAutoKind, scoreProblem, setName, urgencyOf,
  type HomeworkKind,
} from '../../../server/src/utils/homeworkRules'
import { EVIDENCE_KEEP_DAYS, PHOTO_FULL_KEEP_DAYS } from '../../../server/src/utils/evidenceRules'
import { POINTS } from '../../../server/src/utils/pointsRules'
import { isSortable, posBoxesOf } from '../../../server/src/utils/posSortRules'
import { TONE, URGENCY } from './homeworkStyles'
import { HomeworkTv } from './HomeworkTv'
import { SelfStudyCard } from '@/features/self/TeacherSelfStudy'
import { useNow } from './useNow'

/**
 * Teacher › class › "📝 Bài tập": give homework for one lesson day, see the class's results
 * (students × assignments), grade photos / written work, and show the day on the TV.
 */
export function HomeworkTab({ cls }: { cls: TeacherClassDetail }) {
  const { today, date, setDate, days, words } = useVocabDay(cls.id)
  const [params, setParams] = useSearchParams()
  const tv = params.get('tv') === '1'
  const now = useNow()
  const qc = useQueryClient()
  const board = useQuery({
    queryKey: ['homework-board', cls.id, date],
    queryFn: () => homeworkService.board(cls.id, date),
    enabled: !!days.data,
    // On the TV the results follow the class live (children finishing during the lesson).
    refetchInterval: tv ? 60_000 : false,
  })
  const [grading, setGrading] = useState<{ assignmentId: string; studentId?: string } | null>(null)
  const refresh = useCallback(() => Promise.all([
    qc.invalidateQueries({ queryKey: ['homework-board', cls.id] }),
    qc.invalidateQueries({ queryKey: ['homework-followups', cls.id] }),
  ]), [qc, cls.id])

  const setTv = useCallback((on: boolean) => {
    setParams((prev) => {
      const next = new URLSearchParams(prev)
      if (on) next.set('tv', '1')
      else next.delete('tv')
      return next
    }, { replace: true })
    if (on) document.documentElement.requestFullscreen?.().catch(() => { /* the overlay still fills the window */ })
    else if (document.fullscreenElement) void document.exitFullscreen?.()
  }, [setParams])

  const classWords = (words.data ?? []).filter((w) => w.scope === 'class')
  const boxes = posBoxesOf(cls)
  const sortable = classWords.filter((w) => isSortable(w.pos, boxes)).length

  if (days.isLoading) return <Spinner />
  if (days.isError) return <Alert>{errorMessage(days.error)}</Alert>

  return (
    <div className="space-y-5">
      <FollowUpCard classId={cls.id} onOpenDay={(d) => { setDate(d); setGrading(null) }} />
      <SelfStudyCard classId={cls.id} />
      <DayPicker days={days.data ?? []} selected={date} today={today} onSelect={(d) => { setDate(d); setGrading(null) }} countOf={(d) => d.classCount} />
      {tv && board.data && <HomeworkTv board={board.data} updatedAt={board.dataUpdatedAt} onExit={() => setTv(false)} />}
      <GiveCard
        key={date} classId={cls.id} date={date} now={now}
        given={board.data?.assignments ?? []} dayWords={words.isLoading ? null : classWords.length} sortable={sortable}
        onGiven={refresh}
      />
      {board.isLoading ? <Spinner /> : board.isError && !board.data ? <Alert>{errorMessage(board.error, 'Không tải được kết quả bài tập.')}</Alert> : board.data && (
        <>
          <AssignmentList board={board.data} now={now} onChanged={refresh} onGrade={(assignmentId) => setGrading({ assignmentId })} />
          <ResultsBoard board={board.data} now={now} onGrade={(assignmentId, studentId) => setGrading({ assignmentId, studentId })} onTv={() => setTv(true)} />
        </>
      )}
      {grading && (
        <GradingCard
          key={grading.assignmentId} assignmentId={grading.assignmentId} focus={grading.studentId}
          onClose={() => setGrading(null)} onChanged={refresh}
        />
      )}
    </div>
  )
}

// ─── Follow-ups ──────────────────────────────────────────────────────────────

const FOLLOW_UP_SHOWN = 5

/** "🔔 Cần nhắc bài tập": who has past-due homework not done, or is often late. Hidden when nobody. */
function FollowUpCard({ classId, onOpenDay }: { classId: string; onOpenDay: (date: string) => void }) {
  const q = useQuery({ queryKey: ['homework-followups', classId], queryFn: () => homeworkService.followUps(classId) })
  const [all, setAll] = useState(false)
  const list = q.data?.students ?? []
  if (!list.length) return null
  const shown = all ? list : list.slice(0, FOLLOW_UP_SHOWN)
  return (
    <section className="space-y-3 rounded-3xl p-4" style={{ background: C.sunSoft, border: `2px solid ${C.sun}` }} data-testid="homework-followups" aria-labelledby="followups-title">
      <div>
        <h2 id="followups-title" className="text-lg font-black" style={{ color: C.ink }}>🔔 Cần nhắc bài tập ({list.length} em)</h2>
        <p className="text-sm font-semibold" style={{ color: C.muted }}>Bài đã hết hạn mà em chưa làm, hoặc em nộp muộn từ 2 lần, trong {q.data!.days} ngày qua.</p>
      </div>
      <ul className="space-y-2">
        {shown.map((f) => (
          <li key={f.studentId} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl px-3 py-2" style={{ background: C.white }}>
            <div className="min-w-0">
              <div className="font-extrabold" style={{ color: C.ink }}>{f.name}</div>
              <div className="text-sm font-semibold" style={{ color: C.muted }}>{followUpLine(f)}</div>
            </div>
            {f.overdue[0] && <Btn kind="ghost" size="sm" onClick={() => onOpenDay(f.overdue[0].date)}>Xem buổi {shortDayLabel(f.overdue[0].date)}</Btn>}
          </li>
        ))}
      </ul>
      {list.length > FOLLOW_UP_SHOWN && (
        <button type="button" className="text-sm font-bold underline" style={{ color: C.brand }} onClick={() => setAll((v) => !v)}>
          {all ? 'Thu gọn' : `Xem cả ${list.length} em`}
        </button>
      )}
    </section>
  )
}

// ─── Giving ──────────────────────────────────────────────────────────────────

/** One piece in the basket, as typed (goal kept as text while typing). */
interface Draft { key: number; kind: HomeworkKind; goal: string; title: string; instructions: string }

/**
 * "📝 Giao bài cho buổi này" — a basket ("giỏ bài", owner 12/12): tap kinds to add pieces
 * (several workbook photos / written pieces each with its own name; an app kind once per
 * day), one due time for all, one tap gives them all. Nothing is given unless every piece
 * is fine (bundleProblem — the server checks the same).
 */
function GiveCard({ classId, date, now, given, dayWords, sortable, onGiven }: {
  classId: string; date: string; now: number; given: TeacherAssignment[]
  /** Class words of the day; null while loading. */
  dayWords: number | null
  sortable: number
  onGiven: () => Promise<unknown>
}) {
  const [items, setItems] = useState<Draft[]>([])
  // "Bài nhiều phần" (owner 12/12): the basket given as ONE assignment. Only with 2+ pieces.
  const [asSet, setAsSet] = useState(false)
  const [setTitle, setSetTitle] = useState('')
  const isSet = asSet && items.length >= SET_MIN_PARTS
  const [due, setDue] = useState(() => toLocalInput(defaultDueAt(date, Date.now())))
  const [done, setDone] = useState<string | null>(null)
  const nextKey = useRef(0)
  const { run, busy, error, setError } = useSubmit()
  const givenKinds = given.map((a) => a.kind)
  const inBasket = new Set(items.map((i) => i.kind))
  const full = items.length >= HOMEWORK_LIMITS.perBundle || given.length + items.length >= HOMEWORK_LIMITS.perDay

  const blockedWhy = (k: HomeworkKind): string | null => {
    if (isAutoKind(k) && givenKinds.includes(k)) return 'Đã giao'
    if (isAutoKind(k) && inBasket.has(k)) return 'Đã có trong giỏ'
    if (DAY_WORD_KINDS.includes(k) && dayWords === 0) return 'Buổi chưa có từ'
    if (k === 'sortDay' && dayWords && !sortable) return 'Chưa có từ xếp loại được'
    if (full) return 'Giỏ đã đầy'
    return null
  }
  const add = (k: HomeworkKind) => {
    setItems((xs) => [...xs, { key: nextKey.current++, kind: k, goal: GOALS[k] ? String(GOALS[k].default) : '', title: '', instructions: '' }])
    setDone(null)
    setError(null)
  }
  const patch = (key: number, p: Partial<Draft>) => setItems((xs) => xs.map((x) => (x.key === key ? { ...x, ...p } : x)))
  const drop = (key: number) => { setItems((xs) => xs.filter((x) => x.key !== key)); setError(null) }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const dueAt = fromLocalInput(due)
    if (!dueAt) { setError('Chọn hạn nộp (ngày và giờ).'); return }
    if (new Date(dueAt).getTime() <= Date.now()) { setError('Hạn nộp phải ở sau lúc này.'); return }
    const pieces = items.map((i) => ({
      kind: i.kind,
      ...(GOALS[i.kind] ? { goal: Number(i.goal) } : {}),
      ...(i.title.trim() ? { title: i.title.trim() } : {}),
      ...(i.instructions.trim() ? { instructions: i.instructions.trim() } : {}),
    }))
    const set = isSet ? (setTitle.trim() ? { title: setTitle.trim() } : {}) : undefined
    // While the day's words load, leave those checks to the server.
    const issue = bundleProblem(pieces, { given: givenKinds, dayWords: dayWords ?? 1, sortableWords: dayWords == null ? 1 : sortable }, set)
    if (issue) { setError(issue); return }
    void run(async () => {
      const out = await homeworkService.give(classId, { date, dueAt, items: pieces, ...(set ? { set } : {}) })
      await onGiven()
      const names = out.map((a) => `"${pieceName(a)}"`).join(', ')
      setDone(set
        ? `Đã giao bài nhiều phần "${setName(set.title, date)}" (${out.length} phần), hạn ${dueLabel(dueAt, Date.now())}.`
        : `Đã giao ${out.length > 1 ? `${out.length} bài: ` : ''}${names}, hạn ${dueLabel(dueAt, Date.now())}.`)
      setItems([])
      setAsSet(false)
      setSetTitle('')
    })
  }

  return (
    <Card className="space-y-4">
      <div>
        <h2 className="text-xl font-black" style={{ color: C.ink }}>📝 Giao bài cho buổi này</h2>
        <p className="text-sm font-semibold" style={{ color: C.muted }}>
          Bấm loại bài để thêm vào giỏ, giao nhiều bài cùng lúc. Bài làm trong app tự ghi nhận, kể cả em làm trước khi cô giao. Xong đúng hạn: +{POINTS.homeworkOnTime}⭐.
        </p>
      </div>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3" data-testid="kind-tiles">
        {HOMEWORK_KIND_ORDER.map((k) => {
          const info = HOMEWORK_KIND_INFO[k]
          const why = blockedWhy(k)
          const count = items.filter((i) => i.kind === k).length
          return (
            <button
              key={k} type="button" disabled={!!why} onClick={() => add(k)}
              className="flex items-center gap-3 rounded-2xl px-3 py-3 text-left transition hover:brightness-[0.97] disabled:cursor-not-allowed disabled:opacity-55"
              style={{ background: count ? C.brandSoft : C.white, border: `2px solid ${count ? C.brand : C.line}` }}
            >
              <span className="text-3xl leading-none" aria-hidden="true">{info.emoji}</span>
              <span className="min-w-0 flex-1">
                <span className="block font-extrabold" style={{ color: count ? C.brand : C.ink }}>{info.label}</span>
                <span className="block text-sm" style={{ color: C.muted }}>{why ?? (info.auto ? 'App tự ghi nhận' : 'Em nộp, cô chấm')}</span>
              </span>
              {!why && (
                <span className="flex h-8 min-w-8 shrink-0 items-center justify-center rounded-full px-2 text-sm font-black" style={{ background: count ? C.brand : C.bg, color: count ? C.white : C.brand }} aria-hidden="true">
                  {count ? `${count} ＋` : '＋'}
                </span>
              )}
            </button>
          )
        })}
      </div>

      {items.length > 0 && (
        <form onSubmit={submit} className="space-y-3 rounded-2xl p-3 sm:p-4" style={{ background: C.bg }} data-testid="homework-basket">
          <h3 className="font-black" style={{ color: C.ink }}>{isSet ? `${SET_EMOJI} Bài nhiều phần · ${items.length} phần` : `🧺 Giỏ bài · ${items.length} bài`}</h3>
          {items.length >= SET_MIN_PARTS && (
            <SetChoice date={date} on={asSet} title={setTitle} onToggle={(v) => { setAsSet(v); setError(null) }} onTitle={setSetTitle} />
          )}
          <ol className="space-y-3">
            {items.map((it, i) => <BasketItem key={it.key} item={it} n={i + 1} asPart={isSet} onChange={(p) => patch(it.key, p)} onDrop={() => drop(it.key)} />)}
          </ol>
          <div className="max-w-sm">
            <Field
              label="Hạn nộp" type="datetime-local" value={due} onChange={(e) => setDue(e.target.value)}
              hint={<>Chung cho cả giỏ. Nhắc các em 1 ngày và 2 giờ trước hạn{fromLocalInput(due) ? <> · <b>{dueLabel(fromLocalInput(due), now)}</b></> : null}.</>}
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <Btn type="submit" disabled={busy}>{busy ? 'Đang giao...' : isSet ? `${SET_EMOJI} Giao 1 bài · ${items.length} phần` : `📝 Giao ${items.length} bài`}</Btn>
            <Btn kind="ghost" onClick={() => { setItems([]); setAsSet(false); setSetTitle(''); setError(null) }}>Bỏ giỏ</Btn>
          </div>
        </form>
      )}
      {error && <Alert>{error}</Alert>}
      {done && <Alert kind="success">{done}</Alert>}
    </Card>
  )
}

/**
 * "🎒 Gộp thành 1 bài nhiều phần" — the choice, what it means for the students, and the
 * set's name (empty = "Bài tập buổi dd/mm").
 */
function SetChoice({ date, on, title, onToggle, onTitle }: {
  date: string; on: boolean; title: string; onToggle: (on: boolean) => void; onTitle: (t: string) => void
}) {
  return (
    <div className="space-y-3 rounded-2xl p-3" style={{ background: on ? C.brandSoft : C.white, border: `2px solid ${on ? C.brand : C.line}` }} data-testid="set-choice">
      <label className="flex cursor-pointer items-start gap-3">
        <input type="checkbox" checked={on} onChange={(e) => onToggle(e.target.checked)} className="mt-1 h-5 w-5 shrink-0" style={{ accentColor: C.brand }} />
        <span className="min-w-0">
          <span className="block font-extrabold" style={{ color: on ? C.brand : C.ink }}>{SET_EMOJI} Gộp thành 1 bài nhiều phần</span>
          <span className="block text-sm" style={{ color: C.muted }}>
            Em thấy 1 bài, làm đủ các phần mới xong · đúng hạn +{POINTS.homeworkOnTime}⭐ một lần · có phần nộp bài thì cô chấm 1 điểm chung (tối đa 1 phần nộp bài).
          </span>
        </span>
      </label>
      {on && (
        <div className="max-w-sm">
          <Field
            label="Tên bài" value={title} maxLength={HOMEWORK_LIMITS.title} onChange={(e) => onTitle(e.target.value)}
            placeholder={setName('', date)} hint={`Để trống: “${setName('', date)}”.`}
          />
        </div>
      )}
    </div>
  )
}

function BasketItem({ item, n, asPart, onChange, onDrop }: { item: Draft; n: number; asPart: boolean; onChange: (p: Partial<Draft>) => void; onDrop: () => void }) {
  const info = HOMEWORK_KIND_INFO[item.kind]
  const spec = GOALS[item.kind]
  const handIn = !isAutoKind(item.kind)
  return (
    <li className="space-y-3 rounded-2xl p-3" style={{ background: C.white, border: `2px solid ${C.line}` }} data-testid="basket-item">
      <div className="flex items-start gap-3">
        <span className="flex h-8 min-w-8 shrink-0 items-center justify-center rounded-full px-2 text-sm font-black whitespace-nowrap" style={{ background: C.brandSoft, color: C.brand }}>{asPart ? `Phần ${n}` : n}</span>
        <div className="min-w-0 flex-1">
          <p className="font-extrabold" style={{ color: C.ink }}>{info.emoji} {info.label}</p>
          <p className="text-sm" style={{ color: C.muted }}>{taskText(item.kind, spec ? Number(item.goal) || spec.default : null)}</p>
          {item.kind === 'listenDay' && <p className="text-sm" style={{ color: C.muted }}>Cần máy đọc được tiếng Anh (điện thoại, máy tính bảng thường có sẵn).</p>}
        </div>
        <Btn kind="ghost" size="sm" onClick={onDrop} aria-label={`Bỏ ${asPart ? 'phần' : 'bài'} ${n} khỏi giỏ`}>✕ Bỏ</Btn>
      </div>
      {(spec || handIn) && (
        <div className="grid gap-3 sm:grid-cols-2">
          {spec && (
            <Field
              label={`Mục tiêu (${spec.unit})`} type="number" inputMode="numeric" min={spec.min} max={spec.max}
              value={item.goal} onChange={(e) => onChange({ goal: e.target.value })} hint={`Từ ${spec.min} đến ${spec.max}.`}
            />
          )}
          {handIn && (
            <Field
              label="Tên ngắn (hiện trên bảng)" value={item.title} maxLength={HOMEWORK_LIMITS.title}
              onChange={(e) => onChange({ title: e.target.value })} placeholder="VD: Bài 3 tr.12" hint="Không bắt buộc. Giúp phân biệt khi có nhiều bài cùng loại."
            />
          )}
        </div>
      )}
      <TextArea
        label={handIn ? 'Đề bài' : 'Lời dặn thêm (không bắt buộc)'} value={item.instructions} onChange={(e) => onChange({ instructions: e.target.value })}
        maxLength={HOMEWORK_LIMITS.instructions} rows={2}
        placeholder={item.kind === 'photo' ? 'VD: Làm bài 3 trang 12 trong vở bài tập, chụp rõ cả trang.' : item.kind === 'sentences' ? 'VD: Đặt 3 câu với từ mới của buổi.' : ''}
      />
    </li>
  )
}

// ─── The day's assignments ──────────────────────────────────────────────────

function DueChip({ dueAt, now }: { dueAt: string; now: number }) {
  const u = URGENCY[urgencyOf(dueAt, now)]
  return (
    <span className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-sm font-extrabold whitespace-nowrap" style={{ background: u.background, color: u.color }}>
      ⏰ {dueLabel(dueAt, now)}
    </span>
  )
}

function AssignmentList({ board, now, onChanged, onGrade }: {
  board: HomeworkBoard; now: number; onChanged: () => Promise<unknown>; onGrade: (assignmentId: string) => void
}) {
  if (!board.assignments.length) return null
  // A "bài nhiều phần" is one row with its parts (boardColumns): counted as one assignment.
  const columns = boardColumns(board.assignments)
  const studentIds = board.students.map((s) => s.id)
  const cell = (pieceId: string, studentId: string) => board.cells[pieceId]?.[studentId]
  return (
    <Card className="space-y-3">
      <h2 className="text-xl font-black" style={{ color: C.ink }}>Bài đã giao ({columns.length})</h2>
      <ul className="divide-y" style={{ borderColor: C.line }}>
        {columns.map((col) => col.isSet
          ? <SetRow key={col.id} col={col} counts={columnCounts(col, studentIds, cell)} now={now} onChanged={onChanged} onGrade={onGrade} />
          : <AssignmentRow key={col.id} a={col.parts[0]} now={now} onChanged={onChanged} onGrade={() => onGrade(col.parts[0].id)} />)}
      </ul>
    </Card>
  )
}

/**
 * One "bài nhiều phần": its name, due time and class count for the WHOLE set, then its parts.
 * Name and due time are changed for the set; deleting removes every part (the server refuses
 * once someone handed in or finished a part).
 */
function SetRow({ col, counts, now, onChanged, onGrade }: {
  col: BoardColumn<TeacherAssignment>; counts: AssignmentCounts; now: number; onChanged: () => Promise<unknown>; onGrade: (assignmentId: string) => void
}) {
  const first = col.parts[0]
  const [editing, setEditing] = useState(false)
  const [due, setDue] = useState(() => toLocalInput(col.dueAt))
  const [title, setTitle] = useState(first.setTitle)
  const { run, busy, error, setError } = useSubmit()

  const save = (e: FormEvent) => {
    e.preventDefault()
    const dueAt = fromLocalInput(due)
    if (!dueAt) { setError('Chọn hạn nộp (ngày và giờ).'); return }
    const body = {
      ...(due !== toLocalInput(col.dueAt) ? { dueAt } : {}),
      ...(title.trim() !== first.setTitle ? { setTitle: title.trim() } : {}),
    }
    if (!Object.keys(body).length) { setEditing(false); return }
    void run(async () => {
      await homeworkService.update(first.id, body)
      await onChanged()
      setEditing(false)
    })
  }
  const open = () => { setEditing((v) => !v); setDue(toLocalInput(col.dueAt)); setTitle(first.setTitle); setError(null) }
  const remove = () => {
    if (!window.confirm(`Xóa cả bài nhiều phần "${col.name}" (${col.parts.length} phần) của buổi này? Các em sẽ không thấy bài này nữa.`)) return
    void run(async () => { await homeworkService.remove(first.id); await onChanged() })
  }
  const hand = col.handIn

  return (
    <li className="space-y-3 py-3" style={{ borderColor: C.line }} data-testid="set-row">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-2xl" style={{ background: C.sunSoft }} aria-hidden="true">{SET_EMOJI}</span>
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-extrabold" style={{ color: C.ink, overflowWrap: 'anywhere' }}>{col.name}</span>
              <span className="rounded-full px-2 py-0.5 text-xs font-extrabold" style={{ background: C.brandSoft, color: C.brand }}>{col.parts.length} phần</span>
            </div>
            <div className="text-sm" style={{ color: C.muted }}>Làm đủ các phần mới xong · đúng hạn +{POINTS.homeworkOnTime}⭐ một lần{hand ? ' · 1 điểm chung' : ''}</div>
            <div className="flex flex-wrap items-center gap-2">
              <DueChip dueAt={col.dueAt} now={now} />
              <span className="text-sm font-bold" style={{ color: C.muted }}>
                {countText(counts)} cả bài{counts.late ? ` · ${counts.late} muộn` : ''}
              </span>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {hand && (
            <Btn size="sm" kind={hand.counts.waiting ? 'primary' : 'soft'} onClick={() => onGrade(hand.id)}>
              ✍️ {hand.counts.waiting ? `Chấm ${hand.counts.waiting} bài` : 'Xem bài nộp'}
            </Btn>
          )}
          <Btn size="sm" kind="ghost" onClick={open}>Sửa</Btn>
          <Btn size="sm" kind="danger" onClick={remove} disabled={busy}>Xóa cả bài</Btn>
        </div>
      </div>
      <ol className="space-y-2 sm:pl-14">
        {col.parts.map((p, i) => {
          const info = HOMEWORK_KIND_INFO[p.kind]
          return (
            <li key={p.id} className="flex items-start gap-3 rounded-2xl px-3 py-2" style={{ background: C.bg }} data-testid="set-part">
              <span className="shrink-0 rounded-full px-2 py-0.5 text-xs font-black whitespace-nowrap" style={{ background: C.white, color: C.brand }}>Phần {i + 1}</span>
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="font-extrabold" style={{ color: C.ink }}>
                  <span aria-hidden="true">{info.emoji}</span> {p.title ? <>{p.title} <span className="font-bold" style={{ color: C.muted }}>· {info.label}</span></> : info.label}
                </div>
                <div className="text-sm" style={{ color: C.muted }}>{taskText(p.kind, p.goal)} · {countText(p.counts)}</div>
                {p.instructions && <p className="text-sm whitespace-pre-wrap" style={{ color: C.ink, overflowWrap: 'anywhere' }}>{p.instructions}</p>}
              </div>
            </li>
          )
        })}
      </ol>
      {editing && (
        <form onSubmit={save} className="flex flex-wrap items-end gap-2">
          <div className="min-w-48"><Field label="Tên bài" value={title} maxLength={HOMEWORK_LIMITS.title} onChange={(e) => setTitle(e.target.value)} placeholder={setName('', col.date)} /></div>
          <div className="min-w-56"><Field label="Hạn nộp mới (cả bài)" type="datetime-local" value={due} onChange={(e) => setDue(e.target.value)} /></div>
          <Btn type="submit" disabled={busy}>Lưu</Btn>
        </form>
      )}
      {error && <Alert>{error}</Alert>}
    </li>
  )
}

function AssignmentRow({ a, now, onChanged, onGrade }: { a: TeacherAssignment; now: number; onChanged: () => Promise<unknown>; onGrade: () => void }) {
  const info = HOMEWORK_KIND_INFO[a.kind]
  const [editing, setEditing] = useState(false)
  const [due, setDue] = useState(() => toLocalInput(a.dueAt))
  const [title, setTitle] = useState(a.title)
  const { run, busy, error, setError } = useSubmit()
  const handIn = !isAutoKind(a.kind)

  const save = (e: FormEvent) => {
    e.preventDefault()
    const dueAt = fromLocalInput(due)
    if (!dueAt) { setError('Chọn hạn nộp (ngày và giờ).'); return }
    // Only what changed: an unchanged due time of a piece already past due must not be re-checked.
    const body = {
      ...(due !== toLocalInput(a.dueAt) ? { dueAt } : {}),
      ...(handIn && title.trim() !== a.title ? { title: title.trim() } : {}),
    }
    if (!Object.keys(body).length) { setEditing(false); return }
    void run(async () => {
      await homeworkService.update(a.id, body)
      await onChanged()
      setEditing(false)
    })
  }
  const open = () => { setEditing((v) => !v); setDue(toLocalInput(a.dueAt)); setTitle(a.title); setError(null) }
  const remove = () => {
    if (!window.confirm(`Xóa bài "${pieceName(a)}" của buổi này? Các em sẽ không thấy bài này nữa.`)) return
    void run(async () => { await homeworkService.remove(a.id); await onChanged() })
  }

  return (
    <li className="space-y-2 py-3" style={{ borderColor: C.line }}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span className="text-3xl leading-none" aria-hidden="true">{info.emoji}</span>
          <div className="min-w-0 space-y-1">
            <div className="font-extrabold" style={{ color: C.ink }}>
              {a.title ? <>{a.title} <span className="font-bold" style={{ color: C.muted }}>· {info.label}</span></> : info.label}
            </div>
            <div className="text-sm" style={{ color: C.muted }}>{taskText(a.kind, a.goal)}</div>
            {a.instructions && <p className="text-sm whitespace-pre-wrap" style={{ color: C.ink, overflowWrap: 'anywhere' }}>{a.instructions}</p>}
            <div className="flex flex-wrap items-center gap-2">
              <DueChip dueAt={a.dueAt} now={now} />
              <span className="text-sm font-bold" style={{ color: C.muted }}>
                {countText(a.counts)}{a.counts.late ? ` · ${a.counts.late} muộn` : ''}
              </span>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {!isAutoKind(a.kind) && (
            <Btn size="sm" kind={a.counts.waiting ? 'primary' : 'soft'} onClick={onGrade}>
              ✍️ {a.counts.waiting ? `Chấm ${a.counts.waiting} bài` : 'Xem bài nộp'}
            </Btn>
          )}
          <Btn size="sm" kind="ghost" onClick={open}>{handIn ? 'Sửa' : 'Đổi hạn'}</Btn>
          <Btn size="sm" kind="danger" onClick={remove} disabled={busy}>Xóa</Btn>
        </div>
      </div>
      {editing && (
        <form onSubmit={save} className="flex flex-wrap items-end gap-2">
          {handIn && <div className="min-w-48"><Field label="Tên ngắn (hiện trên bảng)" value={title} maxLength={HOMEWORK_LIMITS.title} onChange={(e) => setTitle(e.target.value)} placeholder="VD: Bài 3 tr.12" /></div>}
          <div className="min-w-56"><Field label="Hạn nộp mới" type="datetime-local" value={due} onChange={(e) => setDue(e.target.value)} /></div>
          <Btn type="submit" disabled={busy}>{handIn ? 'Lưu' : 'Lưu hạn'}</Btn>
        </form>
      )}
      {error && <Alert>{error}</Alert>}
    </li>
  )
}

// ─── Results board ──────────────────────────────────────────────────────────

function ResultsBoard({ board, now, onGrade, onTv }: {
  board: HomeworkBoard; now: number; onGrade: (assignmentId: string, studentId: string) => void; onTv: () => void
}) {
  const { assignments, students, cells } = board
  // One column per assignment as the students see it: a "bài nhiều phần" is ONE column.
  const columns = boardColumns(assignments)
  const studentIds = students.map((s) => s.id)
  const cellOf = (pieceId: string, studentId: string) => cells[pieceId]?.[studentId]
  const statusOf = (col: BoardColumn<TeacherAssignment>, studentId: string) => unitStatusFrom(col, (p) => cellOf(p.id, studentId))
  return (
    <Card className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-black" style={{ color: C.ink }}>📋 Kết quả cả lớp</h2>
        {assignments.length > 0 && students.length > 0 && <Btn kind="soft" onClick={onTv}>📺 Chiếu lên TV</Btn>}
      </div>
      {!assignments.length ? (
        <p className="font-semibold" style={{ color: C.muted }}>Buổi này chưa giao bài nào. Chọn một loại bài ở trên để giao.</p>
      ) : !students.length ? (
        <p className="font-semibold" style={{ color: C.muted }}>Lớp chưa có học sinh nào.</p>
      ) : (
        <>
          <Legend />
          <div className="overflow-x-auto rounded-2xl" style={{ border: `2px solid ${C.line}` }}>
            <table className="w-full border-separate border-spacing-0 text-sm" data-testid="homework-board">
              <thead>
                <tr style={{ background: C.bg }}>
                  <th scope="col" className="sticky left-0 z-10 px-3 py-2 text-left font-extrabold" style={{ background: C.bg, color: C.ink }}>Học sinh</th>
                  {columns.map((col) => (
                    <th key={col.id} scope="col" className="px-2 py-2 text-center font-extrabold whitespace-nowrap" style={{ color: C.ink }}
                      title={col.isSet ? `${col.name}: ${col.parts.map((p) => pieceName(p)).join(' + ')}` : col.name}>
                      <span className="mr-1" aria-hidden="true">{col.emoji}</span>{col.label}
                      <div className="text-xs font-bold" style={{ color: C.muted }}>{col.isSet ? `${col.parts.length} phần · ` : ''}{countText(columnCounts(col, studentIds, cellOf))}</div>
                    </th>
                  ))}
                  <th scope="col" className="px-3 py-2 text-center font-extrabold" style={{ color: C.ink }}>Xong</th>
                </tr>
              </thead>
              <tbody>
                {students.map((s) => {
                  const finished = columns.filter((col) => (statusOf(col, s.id)?.state ?? 'missing') !== 'missing').length
                  return (
                    <tr key={s.id}>
                      <th scope="row" className="sticky left-0 z-10 px-3 py-1.5 text-left font-extrabold whitespace-nowrap" style={{ background: C.white, color: C.ink, borderTop: `1px solid ${C.line}` }}>{s.name}</th>
                      {columns.map((col) => {
                        const status = statusOf(col, s.id)
                        if (!status) return <td key={col.id} style={{ borderTop: `1px solid ${C.line}` }} />
                        const v = cellView(status, col.kind, new Date(col.dueAt).getTime() <= now)
                        // The handed-in part opens grading (a set's one score is given there).
                        const hand = col.handIn ? cellOf(col.handIn.id, s.id) : undefined
                        const canOpen = !!col.handIn && !!hand?.submissionId && hand.state !== 'missing'
                        const parts = col.isSet ? partsSummary(col.parts, col.parts.map((p) => cellOf(p.id, s.id))) : ''
                        const body = <><span aria-hidden="true">{v.icon}</span> {v.text}</>
                        return (
                          <td key={col.id} className="px-1.5 py-1.5 text-center" style={{ borderTop: `1px solid ${C.line}` }} title={parts || undefined}>
                            {canOpen ? (
                              <button type="button" onClick={() => onGrade(col.handIn!.id, s.id)} aria-label={`${v.text}${parts ? ` (${parts})` : ''} — mở bài ${col.label} của ${s.name}`}
                                className="w-full rounded-xl px-2 py-1 font-bold whitespace-nowrap transition hover:brightness-[0.95]" style={TONE[v.tone]}>
                                {body}
                              </button>
                            ) : (
                              <span className="block rounded-xl px-2 py-1 font-bold whitespace-nowrap" style={TONE[v.tone]} aria-label={parts ? `${v.text} (${parts})` : undefined}>{body}</span>
                            )}
                          </td>
                        )
                      })}
                      <td className="px-3 py-1.5 text-center font-black" style={{ borderTop: `1px solid ${C.line}`, color: finished === columns.length ? C.mintInk : C.muted }}>
                        {finished}/{columns.length}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </Card>
  )
}

function Legend() {
  const items = [
    { tone: 'done' as const, text: '✅ Đúng hạn' },
    { tone: 'late' as const, text: '🕒 Muộn' },
    { tone: 'waiting' as const, text: '✍️ Chờ cô chấm' },
    { tone: 'missing' as const, text: '⬜ Chưa xong' },
    { tone: 'overdue' as const, text: '⬜ Quá hạn' },
  ]
  return (
    <div className="flex flex-wrap gap-2 text-sm">
      {items.map((i) => <span key={i.tone} className="rounded-full px-2.5 py-0.5 font-bold" style={TONE[i.tone]}>{i.text}</span>)}
    </div>
  )
}

// ─── Grading ────────────────────────────────────────────────────────────────

function GradingCard({ assignmentId, focus, onClose, onChanged }: {
  assignmentId: string; focus?: string; onClose: () => void; onChanged: () => Promise<unknown>
}) {
  const q = useQuery({ queryKey: ['homework-submissions', assignmentId], queryFn: () => homeworkService.submissions(assignmentId) })
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => { ref.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }, [])
  const a = q.data?.assignment
  return (
    <div ref={ref} className="scroll-mt-4">
      <Card className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-xl font-black" style={{ color: C.ink }}>✍️ Chấm bài{a ? `: ${a.setId ? `${SET_EMOJI} ${setName(a.setTitle, a.date)}` : pieceName(a)}` : ''}</h2>
            {a?.setId && (
              <p className="text-sm font-bold" style={{ color: C.brand }}>Phần nộp bài: {pieceName(a)} — điểm này là điểm chung của cả bài nhiều phần.</p>
            )}
            {a?.instructions && <p className="text-sm whitespace-pre-wrap" style={{ color: C.muted, overflowWrap: 'anywhere' }}>{a.instructions}</p>}
          </div>
          <Btn kind="ghost" size="sm" onClick={onClose}>Đóng</Btn>
        </div>
        {q.isLoading ? <Spinner /> : q.isError ? <Alert>{errorMessage(q.error)}</Alert> : !q.data?.submissions.length ? (
          <p className="font-semibold" style={{ color: C.muted }}>Chưa em nào nộp bài này.</p>
        ) : (
          <div className="space-y-3">
            {q.data.submissions.map((s) => (
              <SubmissionCard key={s.id} s={s} focused={s.studentId === focus} assignmentId={assignmentId} onChanged={onChanged} />
            ))}
          </div>
        )}
        <p className="text-sm" style={{ color: C.muted }}>
          Ảnh bài nộp giữ nguyên {PHOTO_FULL_KEEP_DAYS} ngày sau khi chấm, rồi giữ bản nhỏ làm bằng chứng tới đủ {EVIDENCE_KEEP_DAYS} ngày; điểm và lời nhận xét luôn được giữ.
        </p>
      </Card>
    </div>
  )
}

const QUICK_SCORES = [10, 9, 8, 7, 6, 5]

function SubmissionCard({ s, focused, assignmentId, onChanged }: {
  s: GradingSubmission; focused: boolean; assignmentId: string; onChanged: () => Promise<unknown>
}) {
  const qc = useQueryClient()
  const [score, setScore] = useState(s.score != null ? String(s.score) : '')
  const [comment, setComment] = useState(s.comment)
  const [saved, setSaved] = useState(false)
  const { run, busy, error, setError } = useSubmit()
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => { if (focused) ref.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }) }, [focused])

  const save = (e: FormEvent) => {
    e.preventDefault()
    const n = Number(score.replace(',', '.'))
    const issue = score.trim() === '' ? 'Nhập điểm trước khi lưu.' : scoreProblem(n)
    if (issue) { setError(issue); return }
    setSaved(false)
    void run(async () => {
      await homeworkService.grade(s.id, n, comment)
      await Promise.all([qc.invalidateQueries({ queryKey: ['homework-submissions', assignmentId] }), onChanged()])
      setSaved(true)
    })
  }

  const at = s.submittedAt ? timeAndDay(s.submittedAt) : ''
  return (
    <div ref={ref} className="space-y-3 rounded-2xl p-4" style={{ background: C.white, border: `2px solid ${focused ? C.brand : C.line}` }} data-testid="submission">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-lg font-black" style={{ color: C.ink }}>{s.studentName}</span>
        <span className="text-sm font-semibold" style={{ color: C.muted }}>nộp lúc {at}</span>
        {s.late && <span className="rounded-full px-2 py-0.5 text-xs font-extrabold" style={TONE.late}>🕒 Muộn</span>}
        {s.gradedAt && s.score != null && <span className="rounded-full px-2 py-0.5 text-xs font-extrabold" style={TONE.done}>✓ Đã chấm {formatScore(s.score)} điểm</span>}
      </div>
      {s.photosDeletedAt ? (
        <p className="text-sm font-semibold" style={{ color: C.muted }}>Ảnh đã tự xóa sau {EVIDENCE_KEEP_DAYS} ngày lưu trữ.</p>
      ) : s.photos.length > 0 && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {s.photos.map((p, i) => (
            <a key={p.id} href={pictureSrc(p.url)} target="_blank" rel="noopener noreferrer" className="block overflow-hidden rounded-xl" style={{ border: `2px solid ${C.line}` }}>
              <img src={pictureSrc(p.url)} alt={`Ảnh ${i + 1} bài của ${s.studentName}`} className="aspect-[3/4] w-full object-cover" loading="lazy" />
            </a>
          ))}
        </div>
      )}
      {s.text && <p className="rounded-xl px-3 py-2 whitespace-pre-wrap" style={{ background: C.bg, color: C.ink, overflowWrap: 'anywhere' }}>{s.text}</p>}
      <form onSubmit={save} className="space-y-2">
        <div className="flex flex-wrap items-end gap-2">
          <div className="w-28"><Field label="Điểm (0–10)" inputMode="decimal" value={score} onChange={(e) => { setScore(e.target.value); setSaved(false) }} /></div>
          <div className="flex flex-wrap gap-1.5" aria-label="Chọn nhanh điểm">
            {QUICK_SCORES.map((n) => (
              <button key={n} type="button" onClick={() => { setScore(String(n)); setSaved(false) }}
                className="h-11 w-11 rounded-xl font-black transition hover:brightness-[0.95]"
                style={{ background: score === String(n) ? C.brand : C.brandSoft, color: score === String(n) ? C.white : C.brand }}>
                {n}
              </button>
            ))}
          </div>
        </div>
        <TextArea label="Lời nhận xét cho em" rows={2} value={comment} onChange={(e) => { setComment(e.target.value); setSaved(false) }} maxLength={HOMEWORK_LIMITS.comment} />
        <div className="flex flex-wrap items-center gap-3">
          <Btn type="submit" disabled={busy}>{busy ? 'Đang lưu...' : s.gradedAt ? 'Lưu điểm mới' : 'Lưu điểm'}</Btn>
          {saved && <span className="font-bold" style={{ color: C.mintInk }}>✓ Đã lưu</span>}
        </div>
        {error && <Alert>{error}</Alert>}
      </form>
    </div>
  )
}
