import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, Btn, Card, Spinner, PageError } from '@/components/ui'
import { C } from '@/constants/colors'
import { TodayStars } from '@/features/points/DailyGoalCard'
import { errorMessage } from '@/lib/api'
import { studyService } from '@/lib/studyService'
import { enqueueReview, newAnswerId } from '@/lib/reviewQueue'
import { useReviewQueue } from '@/lib/useReviewQueue'
import { boxService } from '@/lib/boxService'
import { BoxArt } from '@/features/boxes/BoxArt'
import { IpaLine, PosChips } from '@/features/vocab/WordDetails'
import { WordPicture } from '@/features/vocab/WordPicture'
import { SaveStatus, useEnter } from './SaveStatus'
import { useAuthStore } from '@/store/authStore'
import { longDayLabel } from '@/business/lessonDays'
import { buildQuestion, isTypedCorrect, typingHint, type ListenMode, type PoolWord, type Question, type StudyItem } from '@/business/quiz'
import {
  answer, currentStep, isFinished, next, progressRatio, showQuestion, startSession, summary, type SessionState, type Step,
} from '@/business/studySession'
import { useSpeech } from '@/lib/speech'
import { SpeakButtons, type Speak } from './SpeakButtons'

/**
 * /app/classes/:id/study[?date=YYYY-MM-DD | ?group= | ?mode=difficult][&listen=1] — one study
 * session for a student. `listen=1` ("🎧 Nghe & gõ"): every question is a listening one.
 */
export function StudyPage() {
  const { id = '' } = useParams()
  const [params] = useSearchParams()
  const date = params.get('date') ?? undefined
  const groupId = params.get('group') ?? undefined
  const difficult = params.get('mode') === 'difficult'
  const listenOnly = params.get('listen') === '1'
  const set = useQuery({
    queryKey: ['study-items', id, groupId ? `group-${groupId}` : difficult ? 'difficult' : date ?? 'review'],
    queryFn: () => studyService.items(id, { date, groupId, difficult }),
    staleTime: Infinity, refetchOnMount: 'always', gcTime: 0,
  })

  if (set.isLoading) return <Spinner label="Đang chuẩn bị bài học..." />
  if (set.isError || !set.data) return <PageError>{errorMessage(set.error, 'Không mở được bài học.')}</PageError>
  const base = set.data.group ? `${set.data.group.emoji} Học nhóm "${set.data.group.name}"`
    : difficult ? '😣 Luyện từ khó' : date ? `Học từ ${longDayLabel(date)}` : 'Ôn tập hôm nay'
  return (
    <Session key={`${id}-${groupId ?? (difficult ? 'difficult' : date)}-${listenOnly}`} classId={id} title={listenOnly ? `🎧 ${base} · nghe & gõ` : base}
      items={set.data.items} pool={set.data.pool} listenOnly={listenOnly}
      emptyText={difficult ? 'Em không còn từ khó nào! Từ em hay sai mà nay đã trả lời đúng nhiều lần sẽ tự rời danh sách.' : undefined} />
  )
}

function Session({ classId, title, items, pool, listenOnly, emptyText }: {
  classId: string; title: string; items: StudyItem[]; pool: PoolWord[]; listenOnly: boolean; emptyText?: string
}) {
  const [state, setState] = useState<SessionState>(() => startSession(items))
  const userId = useAuthStore((s) => s.user?.id) ?? ''
  const queue = useReviewQueue()
  const qc = useQueryClient()
  const navigate = useNavigate()
  const step = currentStep(state)
  const startedAt = useRef(Date.now())
  const speech = useSpeech()
  // "Em không nghe được lúc này" (noisy class, no headphones): no more listening this session.
  const [listenOff, setListenOff] = useState(false)
  const listen: ListenMode = listenOff || !speech.available ? 'off' : listenOnly ? 'only' : 'mix'

  // One question per step, fixed while the step is on screen — also when the device's
  // voices arrive late. Only "Em không nghe được" asks the same word again another way.
  const questions = useRef(new WeakMap<Step, Question>())
  let question: Question | null = step ? questions.current.get(step) ?? null : null
  if (step && !question) {
    question = buildQuestion(step.item, pool, Math.random, { retry: step.retry, listen })
    questions.current.set(step, question)
  }
  const cantListen = () => {
    if (step) questions.current.delete(step)
    setListenOff(true)
  }
  useEffect(() => { if (state.phase === 'question') startedAt.current = Date.now() }, [state.phase, state.index])

  const finished = isFinished(state)
  useEffect(() => {
    if (finished) void qc.invalidateQueries({ queryKey: ['my-progress', classId] })
  }, [finished, qc, classId])

  const submit = (correct: boolean, given = '') => {
    if (!question || state.phase !== 'question') return
    // `given` + `answeredAt` are kept as evidence (server/src/utils/evidenceRules.ts).
    enqueueReview({
      answerId: newAnswerId(), userId, wordId: question.item.id,
      mode: question.kind, correct, msSpent: Date.now() - startedAt.current, given, answeredAt: Date.now(),
    })
    setState((s) => answer(s, correct))
  }

  const leave = () => {
    if (!finished && state.index > 0 && !window.confirm('Dừng buổi học? Các câu em đã trả lời vẫn được lưu.')) return
    navigate(`/app/classes/${classId}`)
  }

  if (!items.length) {
    return (
      <Card className="space-y-3 py-10 text-center">
        <div className="text-6xl">🎉</div>
        <h1 className="text-2xl font-black" style={{ color: C.ink }}>Không có từ nào cần học lúc này!</h1>
        <p style={{ color: C.muted }}>{emptyText ?? 'Em đã ôn hết từ đến hạn. Quay lại vào ngày mai nhé.'}</p>
        <Link to={`/app/classes/${classId}`}><Btn className="mt-2">Về lớp</Btn></Link>
      </Card>
    )
  }

  return (
    <div className="mx-auto max-w-xl space-y-4">
      <div className="flex items-center gap-3">
        <Btn kind="ghost" size="sm" onClick={leave}>← Thoát</Btn>
        <div className="flex-1">
          <div className="text-sm font-extrabold" style={{ color: C.muted }}>{title}</div>
          <div className="mt-1 h-3 overflow-hidden rounded-full" style={{ background: C.line }} role="progressbar" aria-valuenow={Math.round(progressRatio(state) * 100)} aria-valuemin={0} aria-valuemax={100}>
            <div className="h-full rounded-full transition-all" style={{ width: `${progressRatio(state) * 100}%`, background: C.mint }} />
          </div>
        </div>
      </div>
      <SaveStatus pending={queue.pending} flushing={queue.flushing} dropped={queue.dropped} onRetry={() => void queue.retry()} />
      {listenOnly && !speech.available && (
        <Alert kind="info">Máy này chưa đọc được tiếng Anh thành tiếng, nên buổi này hỏi như bình thường (không có câu nghe).</Alert>
      )}

      {finished ? (
        <Finished state={state} pending={queue.pending} onAgain={(missed) => setState(startSession(missed.map((m) => ({ ...m, progress: m.progress ?? null }))))} classId={classId} />
      ) : state.phase === 'card' && step ? (
        <Flashcard item={step.item} retry={step.retry} onNext={() => setState(showQuestion)} speak={speech.available ? speech.speak : null} />
      ) : question ? (
        <QuestionView key={`${state.index}-${question.kind}`} question={question} phase={state.phase} lastCorrect={state.lastCorrect}
          onAnswer={submit} onNext={() => setState(next)} speak={speech.available ? speech.speak : null} onCantListen={cantListen} />
      ) : null}
    </div>
  )
}


function Flashcard({ item, retry, onNext, speak }: { item: StudyItem; retry: boolean; onNext: () => void; speak: Speak | null }) {
  useEnter(onNext, true)
  return (
    <Card className="space-y-5 py-10 text-center">
      <div className="text-sm font-extrabold uppercase tracking-wide" style={{ color: retry ? C.coral : C.brand }}>
        {retry ? 'Xem lại từ này nhé' : '✨ Từ mới'}
      </div>
      <WordPicture emoji={item.emoji} imageUrl={item.imageUrl} size={144} label="" className="pic-in mx-auto" />
      <div className="text-5xl font-black break-words" style={{ color: C.ink }}>{item.word}</div>
      <WordSound item={item} big />
      {speak && <SpeakButtons word={item.word} speak={speak} />}
      {item.meaning && <div className="text-2xl font-bold" style={{ color: C.muted }}>{item.meaning}</div>}
      {item.example && <div className="italic" style={{ color: C.muted }}>“{item.example}”</div>}
      <Btn size="lg" onClick={onNext} autoFocus>Em nhớ rồi, kiểm tra thôi →</Btn>
    </Card>
  )
}

function QuestionView({ question, phase, lastCorrect, onAnswer, onNext, speak, onCantListen }: {
  question: Question; phase: SessionState['phase']; lastCorrect: boolean | null
  onAnswer: (correct: boolean, given?: string) => void; onNext: () => void
  speak: Speak | null; onCantListen: () => void
}) {
  const [picked, setPicked] = useState<string | null>(null)
  const [typed, setTyped] = useState('')
  const answered = phase === 'feedback'
  const listening = question.kind === 'listenChoose' || question.kind === 'listenType'
  const typing = question.kind === 'typing' || question.kind === 'listenType'
  useEnter(onNext, answered)

  // A listening question reads the word once by itself (the student opened it with a tap,
  // so the browser lets it speak); "🔊 Nghe lại" reads it again.
  const word = question.item.word
  const spokenOnce = useRef(false)
  useEffect(() => {
    if (!listening || !speak || spokenOnce.current) return
    spokenOnce.current = true
    speak(word)
  }, [listening, speak, word])

  // Number keys 1–4 pick an option.
  useEffect(() => {
    if (answered || !('options' in question)) return
    const onKey = (e: KeyboardEvent) => {
      const i = Number(e.key) - 1
      if (i >= 0 && i < question.options.length) choose(question.options[i])
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const choose = (opt: string) => {
    if (answered || !('options' in question)) return
    setPicked(opt)
    onAnswer(opt === question.answer, opt)
  }
  const check = (e: FormEvent) => {
    e.preventDefault()
    if (answered || !typed.trim()) return
    onAnswer(isTypedCorrect(typed, question.item.word), typed)
  }

  const { item } = question
  return (
    <Card className="space-y-5 py-8">
      {question.kind === 'meaningToWord' && <Prompt label="Từ nào có nghĩa là" big={item.meaning} />}
      {/* Pronunciation only where the English word is already on screen — under a meaning it gives the answer away. */}
      {question.kind === 'wordToMeaning' && <Prompt label="Nghĩa của từ" big={item.word} sound={item} />}
      {question.kind === 'typing' && <Prompt label="Gõ từ tiếng Anh có nghĩa là" big={item.meaning} />}
      {question.kind === 'selfGrade' && <Prompt label="Em có nhớ từ này nghĩa là gì không?" big={item.word} sub={item.example} sound={item} />}
      {question.kind === 'pictureChoose' && (
        <div className="space-y-3 text-center">
          <div className="font-extrabold" style={{ color: C.muted }}>👀 Nhìn hình, chọn từ đúng</div>
          {/* Neutral label: the word itself would give the answer away. */}
          <span className="pic-in mx-auto flex w-fit items-center justify-center rounded-3xl p-3" style={{ background: C.bg }}>
            <WordPicture emoji={item.emoji} imageUrl={item.imageUrl} size={176} label="Hình minh họa của từ cần chọn" />
          </span>
        </div>
      )}
      {listening && speak && (
        <div className="space-y-3 text-center">
          <div className="font-extrabold" style={{ color: C.muted }}>
            {question.kind === 'listenChoose' ? '🎧 Nghe và chọn nghĩa đúng' : '🎧 Nghe và gõ từ em nghe được'}
          </div>
          <SpeakButtons word={item.word} speak={speak} big />
        </div>
      )}

      {'options' in question && (
        <div className="grid gap-3 sm:grid-cols-2">
          {question.options.map((opt, i) => {
            const isAnswer = opt === question.answer
            const style = !answered
              ? { background: C.white, borderColor: C.line, color: C.ink }
              : isAnswer
                ? { background: C.mintSoft, borderColor: C.mint, color: C.mint }
                : opt === picked
                  ? { background: C.dangerSoft, borderColor: C.danger, color: C.danger }
                  : { background: C.white, borderColor: C.line, color: C.muted }
            return (
              <button
                key={opt} type="button" disabled={answered} onClick={() => choose(opt)}
                className="flex items-center gap-3 rounded-2xl px-4 py-4 text-left text-lg font-extrabold transition hover:brightness-[0.97] disabled:cursor-default"
                style={{ ...style, borderWidth: 3, borderStyle: 'solid' }}
              >
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-sm" style={{ background: C.bg, color: C.muted }}>{i + 1}</span>
                <span className="break-words">{opt}</span>
              </button>
            )
          })}
        </div>
      )}

      {typing && (
        <form onSubmit={check} className="space-y-3">
          <div className="text-center font-mono text-xl tracking-widest" style={{ color: C.muted }} aria-label="Gợi ý">{typingHint(item.word)}</div>
          <input
            value={typed} onChange={(e) => setTyped(e.target.value)} disabled={answered} autoFocus
            autoCapitalize="none" autoComplete="off" autoCorrect="off" spellCheck={false} aria-label={listening ? 'Gõ từ em nghe được' : 'Gõ từ tiếng Anh'}
            className="w-full rounded-2xl px-4 py-4 text-center text-2xl font-black outline-none"
            style={{ border: `3px solid ${answered ? (lastCorrect ? C.mint : C.danger) : C.line}`, color: C.ink }}
          />
          {!answered && (
            <div className="flex gap-2">
              <Btn type="submit" size="lg" className="flex-1" disabled={!typed.trim()}>Kiểm tra</Btn>
              <Btn kind="ghost" size="lg" onClick={() => onAnswer(false)}>{listening ? 'Em không nghe ra' : 'Em không nhớ'}</Btn>
            </div>
          )}
        </form>
      )}

      {listening && !answered && (
        <div className="text-center">
          <button type="button" onClick={onCantListen} className="text-sm font-bold underline" style={{ color: C.muted }}>
            🔇 Em không nghe được lúc này
          </button>
        </div>
      )}

      {question.kind === 'selfGrade' && !answered && (
        <div className="grid grid-cols-2 gap-3">
          <Btn size="lg" kind="soft" onClick={() => onAnswer(true)}>😊 Em nhớ</Btn>
          <Btn size="lg" kind="ghost" onClick={() => onAnswer(false)}>😕 Chưa nhớ</Btn>
        </div>
      )}

      {answered && (
        <div className="space-y-3 rounded-2xl p-4 text-center" style={{ background: lastCorrect ? C.mintSoft : C.dangerSoft }} role="status">
          <div className="text-2xl font-black" style={{ color: lastCorrect ? C.mint : C.danger }}>
            {lastCorrect ? 'Đúng rồi! 🎉' : 'Chưa đúng rồi'}
          </div>
          <div className="flex items-center justify-center gap-3 text-lg" style={{ color: C.ink }}>
            {question.kind !== 'pictureChoose' && <WordPicture emoji={item.emoji} imageUrl={item.imageUrl} size={56} label="" tile />}
            <span><b>{item.word}</b>{item.meaning ? ` — ${item.meaning}` : ''}</span>
          </div>
          <WordSound item={item} />
          {speak && <SpeakButtons word={item.word} speak={speak} />}
          {!lastCorrect && <div className="text-sm font-semibold" style={{ color: C.muted }}>Từ này sẽ quay lại cuối buổi.</div>}
          <Btn size="lg" onClick={onNext} autoFocus>Tiếp →</Btn>
        </div>
      )}
    </Card>
  )
}

function Prompt({ label, big, sub, sound }: { label: string; big: string; sub?: string; sound?: StudyItem }) {
  return (
    <div className="space-y-2 text-center">
      <div className="font-extrabold" style={{ color: C.muted }}>{label}</div>
      <div className="text-4xl font-black break-words" style={{ color: C.ink }}>{big}</div>
      {sound && <WordSound item={sound} />}
      {sub && <div className="italic" style={{ color: C.muted }}>“{sub}”</div>}
    </div>
  )
}

/** Part of speech + pronunciation (in the accent chosen on this device); nothing when both are empty. */
function WordSound({ item, big = false }: { item: StudyItem; big?: boolean }) {
  const pos = item.pos ?? []
  const ipaUS = item.ipaUS ?? ''
  const ipaUK = item.ipaUK ?? ''
  if (!pos.length && !ipaUS && !ipaUK) return null
  return (
    <div className="flex flex-wrap items-center justify-center gap-2" data-testid="word-sound">
      <PosChips pos={pos} />
      <IpaLine ipaUS={ipaUS} ipaUK={ipaUK} big={big} />
    </div>
  )
}

function Finished({ state, pending, onAgain, classId }: {
  state: SessionState; pending: number; onAgain: (missed: StudyItem[]) => void; classId: string
}) {
  const s = summary(state)
  // Boxes are granted by the server as answers arrive: look only once everything is saved.
  const qc = useQueryClient()
  const saved = pending === 0
  useEffect(() => { if (saved) void qc.invalidateQueries({ queryKey: ['boxes'] }) }, [saved, qc])
  const boxes = useQuery({ queryKey: ['boxes'], queryFn: boxService.list, enabled: saved })
  const unopened = saved ? boxes.data?.unopened.length ?? 0 : 0
  return (
    <Card className="space-y-4 py-8 text-center">
      <div className="text-6xl">{s.rightFirstTime === s.total ? '🏆' : '🌟'}</div>
      <h1 className="text-3xl font-black" style={{ color: C.ink }}>Xong buổi học!</h1>
      <p className="text-xl font-bold" style={{ color: C.ink }}>Em đúng ngay lần đầu <span style={{ color: C.mint }}>{s.rightFirstTime}/{s.total}</span> từ</p>
      <p className="text-sm font-bold" style={{ color: pending ? C.coral : C.mint }}>
        {pending ? `⏳ Còn ${pending} câu đang lưu...` : '✓ Đã lưu hết kết quả'}
      </p>
      <TodayStars saved={saved} />
      {unopened > 0 && !boxes.isFetching && (
        <Link to="/app/boxes" className="block rounded-2xl p-4 transition hover:brightness-[0.97]" style={{ background: C.sunSoft }}>
          <div className="flex items-center justify-center gap-3">
            <BoxArt tier={boxes.data!.unopened[0].tier} size={64} className="box-wiggle" />
            <div className="text-left">
              <div className="text-lg font-black" style={{ color: C.ink }}>🎁 Em có {unopened} hộp chưa bóc!</div>
              <div className="font-extrabold" style={{ color: C.brand }}>Bóc ngay →</div>
            </div>
          </div>
        </Link>
      )}
      {s.missed.length > 0 && (
        <div className="space-y-2 rounded-2xl p-4 text-left" style={{ background: C.bg }}>
          <div className="font-extrabold" style={{ color: C.ink }}>Từ cần ôn thêm:</div>
          <ul className="space-y-1">
            {s.missed.map((m) => <li key={m.id}><b>{m.word}</b>{m.meaning ? <span style={{ color: C.muted }}> — {m.meaning}</span> : null}</li>)}
          </ul>
        </div>
      )}
      <div className="flex flex-wrap justify-center gap-2">
        {s.missed.length > 0 && <Btn onClick={() => onAgain(s.missed)}>Học lại {s.missed.length} từ sai</Btn>}
        <Link to={`/app/classes/${classId}`}><Btn kind="ghost">Về lớp</Btn></Link>
      </div>
    </Card>
  )
}
