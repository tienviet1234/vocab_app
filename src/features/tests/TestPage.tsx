import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { isAxiosError } from 'axios'
import { Alert, Btn, Card, PageError, Spinner } from '@/components/ui'
import { C } from '@/constants/colors'
import { errorMessage } from '@/lib/api'
import { testService, type Attempt, type StudentTest } from '@/lib/testService'
import { useSubmit } from '@/lib/useSubmit'
import { dateTimeLabel } from '@/business/recordView'
import { useAuthStore } from '@/store/authStore'
import { isRushing } from '../../../server/src/utils/askAgainRules'
import { usePresence, useScreenAwake } from './usePresence'
import { countdownText, handInWarning, isHurry, kindsText, msLeftOf, nextUnanswered, scoreText, statusLabel } from '@/business/testView'
import { useNow } from '@/features/homework/useNow'
import { AnimIcon, Confetti } from '@/components/AnimIcon'
import { clockPlay, resultCelebration } from '@/business/motion'
import { TEST_KIND_LABEL } from '../../../server/src/utils/testRules'

/** Student › one timed test: rules → one question at a time against the server's clock → score. */
export function TestPage() {
  const { id = '', testId = '' } = useParams()
  const list = useQuery({ queryKey: ['my-tests', id], queryFn: () => testService.forStudent(id),
    // In the waiting room: the teacher's "Bắt đầu" is noticed within 3 seconds.
    refetchInterval: (q) => { const x = q.state.data?.items.find((i) => i.id === testId); return x?.room && x.joined && !x.roomStartedAt && x.state === 'open' ? 3000 : false } })
  const t = list.data?.items.find((x) => x.id === testId)
  const [attempt, setAttemptState] = useState<Attempt | null>(null)
  const receivedAt = useRef(0)
  const [loadError, setLoadError] = useState<string | null>(null)
  const setAttempt = useCallback((a: Attempt) => { receivedAt.current = Date.now(); setAttemptState(a) }, [])

  const attemptId = t?.attemptId ?? null
  useEffect(() => {
    if (!attemptId || attempt) return
    testService.attempt(attemptId).then(setAttempt, (e) => setLoadError(errorMessage(e, 'Không mở được bài làm.')))
  }, [attemptId, attempt, setAttempt])

  const back = <Link to={`/app/classes/${id}`} className="text-sm font-bold" style={{ color: C.muted }}>← Về lớp</Link>
  if (list.isLoading) return <Spinner />
  if (!list.data) return <PageError>{errorMessage(list.error, 'Không mở được bài kiểm tra.')}</PageError>
  if (!t) return <PageError>Không tìm thấy bài kiểm tra này (có thể cô đã xóa).</PageError>
  if (loadError) return <div className="space-y-4">{back}<Alert>{loadError}</Alert></div>
  if (attemptId && !attempt) return <Spinner label="Đang mở bài làm..." />

  return (
    <div className="mx-auto max-w-xl space-y-4">
      {back}
      {!attempt ? (t.room && t.state === 'open' ? <Waiting t={t} onStarted={setAttempt} /> : <Intro t={t} onStarted={setAttempt} />)
        : attempt.finished ? <Result a={attempt} classId={id} />
          : <Quiz a={attempt} receivedAt={receivedAt.current} setAttempt={setAttempt} classId={id} />}
    </div>
  )
}

function Intro({ t, onStarted }: { t: StudentTest; onStarted: (a: Attempt) => void }) {
  const qc = useQueryClient()
  const { run, busy, error } = useSubmit()
  const start = () => {
    if (!window.confirm(`Bắt đầu tính giờ ${t.minutes} phút? Em chỉ được làm bài này 1 lần.`)) return
    void run(async () => {
      const a = await testService.start(t.id)
      onStarted(a)
      void qc.invalidateQueries({ queryKey: ['my-tests', t.classId] })
    })
  }
  return (
    <div data-testid="test-intro"><Card className="space-y-4">
      <div className="space-y-1 text-center">
        <AnimIcon name="clock" size={72} className="mx-auto block" />
        <h1 className="text-2xl font-black" style={{ color: C.ink, overflowWrap: 'anywhere' }}>{t.title}</h1>
        <p className="font-bold" style={{ color: C.brand }}>{t.questionCount} câu · {t.minutes} phút</p>
        <p className="text-sm font-semibold" style={{ color: C.muted }}>{kindsText(t.kinds)}</p>
      </div>
      {t.state === 'notOpen' ? <Alert kind="info">Bài chưa mở. Cô mở bài lúc {dateTimeLabel(t.opensAt)}.</Alert>
        : t.state === 'closed' ? <Alert kind="info">Bài đã đóng lúc {dateTimeLabel(t.closesAt)} — em không làm được nữa.</Alert>
          : (
            <>
              <ul className="space-y-2 rounded-2xl p-4 text-base font-semibold" style={{ background: C.bg, color: C.ink }}>
                <li>☝️ Em chỉ làm <b>1 lần</b>. Bấm Bắt đầu là đồng hồ chạy.</li>
                <li>🔒 Mỗi câu chọn xong bấm <b>Chốt</b> — chốt rồi không đổi được.</li>
                <li>🤫 Chưa biết đúng sai ngay. Cô mở đáp án sau khi bài đóng ({dateTimeLabel(t.closesAt)}).</li>
                <li>⏰ Hết giờ thì bài tự nộp. Câu bỏ trống tính sai.</li>
                <li>📶 Lỡ tắt máy / mất mạng: mở lại là làm tiếp, giờ vẫn chạy.</li>
                <li>👀 Ở yên trong bài nhé: cô thấy được khi em rời màn hình.</li>
              </ul>
              {error && <Alert>{error}</Alert>}
              <Btn size="lg" hop className="min-h-14 w-full" onClick={start} disabled={busy}>{busy ? 'Đang soạn đề...' : <><AnimIcon name="rocket" size={30} />Bắt đầu</>}</Btn>
            </>
          )}
    </Card></div>
  )
}

/** A test in class: the child is in (or still has to scan) and waits; the paper opens by itself when the teacher starts. */
function Waiting({ t, onStarted }: { t: StudentTest; onStarted: (a: Attempt) => void }) {
  const name = useAuthStore((s) => s.user?.name ?? '')
  const { run, busy, error } = useSubmit()
  const go = useCallback(() => void run(async () => { onStarted(await testService.start(t.id)) }), [run, onStarted, t.id])
  const ready = t.joined && !!t.roomStartedAt
  useScreenAwake(t.joined)
  useEffect(() => { if (ready) go() }, [ready, go])
  if (!t.joined) {
    return (
      <Card className="space-y-4 text-center">
        <AnimIcon name="lock" size={72} className="mx-auto block" />
        <h1 className="text-2xl font-black" style={{ color: C.ink, overflowWrap: 'anywhere' }}>{t.title}</h1>
        <p className="font-bold" style={{ color: C.ink }}>Bài này làm tại lớp. Em quét mã cô chiếu trên bảng để vào.</p>
        <Link to="/thi" className="block"><Btn size="lg" className="w-full">📷 Quét mã trên bảng</Btn></Link>
      </Card>
    )
  }
  return (
    <div data-testid="test-waiting"><Card className="space-y-4 text-center">
      <AnimIcon name={ready ? 'rocket' : 'clock'} size={84} play="loop" className="mx-auto block" />
      <h1 className="text-2xl font-black" style={{ color: C.ink }}>{ready ? 'Bắt đầu!' : `${name}, em đã vào phòng`}</h1>
      <p className="font-bold" style={{ color: C.brand, overflowWrap: 'anywhere' }}>{t.title} · {t.questionCount} câu · {t.minutes} phút</p>
      {error ? <><Alert>{error}</Alert><Btn size="lg" className="w-full" onClick={go} disabled={busy}>Thử lại</Btn></>
        : <p className="text-lg font-extrabold" style={{ color: C.ink }} role="status">{ready ? 'Đang soạn đề cho em...' : 'Đợi cô bấm bắt đầu. Bài sẽ tự mở.'}</p>}
      <ul className="space-y-2 rounded-2xl p-4 text-left text-base font-semibold" style={{ background: C.bg, color: C.ink }}>
        <li>🔒 Chọn xong bấm <b>Chốt</b>. Chốt rồi không đổi được.</li>
        <li>🎲 Đề mỗi bạn một khác, nhìn bài bạn không giúp được em.</li>
        <li>👀 Ở yên trong bài nhé: cô thấy được khi em rời màn hình.</li>
        <li>⏰ Hết giờ thì bài tự nộp. Câu bỏ trống tính sai.</li>
      </ul>
    </Card></div>
  )
}

const PROMPT_HINT = { wordToMeaning: 'Từ này nghĩa là gì?', meaningToWord: 'Từ tiếng Anh nào có nghĩa là:', typing: 'Gõ từ tiếng Anh có nghĩa là:' } as const

function Quiz({ a, receivedAt, setAttempt, classId }: { a: Attempt; receivedAt: number; setAttempt: (a: Attempt) => void; classId: string }) {
  const qc = useQueryClient()
  const deviceNow = useNow(500)
  const msLeft = msLeftOf(a.deadline, a.serverNow, receivedAt, deviceNow)
  const [index, setIndex] = useState(() => Math.max(0, nextUnanswered(a.questions)))
  const [choice, setChoice] = useState('')
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const shownAt = useRef(Date.now())
  const finishing = useRef(false)
  const lastAutoFinish = useRef(0)
  const q = a.questions[index]
  const unanswered = a.questions.filter((x) => !x.answered).length
  const name = useAuthStore((s) => s.user?.name ?? '')
  const [lastMs, setLastMs] = useState<number[]>([])
  usePresence(a.id, index)
  useScreenAwake(true)

  useEffect(() => { shownAt.current = Date.now(); setChoice(''); setSaveError(null) }, [index])

  const reload = useCallback(async () => { setAttempt(await testService.attempt(a.id)) }, [a.id, setAttempt])
  const finish = useCallback(async () => {
    if (finishing.current) return
    finishing.current = true
    try {
      setAttempt(await testService.finish(a.id))
      void qc.invalidateQueries({ queryKey: ['my-tests', classId] })
    } catch (e) {
      finishing.current = false
      setSaveError(errorMessage(e, 'Chưa nộp được bài — kiểm tra mạng rồi bấm Nộp bài lại.'))
    }
  }, [a.id, classId, qc, setAttempt])

  // The teacher may close early (the deadline moves): the server's view every 30 s.
  useEffect(() => {
    const timer = window.setInterval(() => { if (!finishing.current) void reload().catch(() => {}) }, 30_000)
    return () => window.clearInterval(timer)
  }, [reload])
  // Time is up: hand in once the answer on its way (if any) is through.
  useEffect(() => {
    // A failed hand-in (no network) is tried again every 5 s, not on every tick.
    if (msLeft > 0 || saving || Date.now() - lastAutoFinish.current < 5000) return
    lastAutoFinish.current = Date.now()
    void finish()
  }, [msLeft, saving, finish])

  const lock = async (e?: FormEvent) => {
    e?.preventDefault()
    const given = choice.trim()
    if (!given || saving || msLeft <= 0) return
    setSaving(true); setSaveError(null)
    try {
      const spent = Date.now() - shownAt.current
      const fresh = await testService.answer(a.id, index, given, spent)
      setLastMs((xs) => [...xs.slice(-2), spent])
      setAttempt(fresh)
      const after = fresh.questions.findIndex((x, i) => i > index && !x.answered)
      const next = after >= 0 ? after : nextUnanswered(fresh.questions)
      if (next >= 0) setIndex(next)
    } catch (err) {
      // 409 = already answered (a retry of a save that went through) or time is up: the server knows best.
      if (isAxiosError(err) && err.response?.status === 409) await reload().catch(() => {})
      else setSaveError(errorMessage(err, 'Chưa lưu được câu này — kiểm tra mạng rồi bấm Chốt lại.'))
    } finally { setSaving(false) }
  }

  const handIn = () => { if (window.confirm(handInWarning(unanswered))) void finish() }
  const hurry = isHurry(msLeft)

  return (
    // No copying into / translating by another app: text cannot be selected, the browser is asked not to translate.
    <div className="notranslate space-y-4 select-none" translate="no" onContextMenu={(e) => e.preventDefault()} onCopy={(e) => e.preventDefault()} data-testid="test-quiz">
      <div className="sticky top-0 z-10 flex items-center justify-between gap-3 rounded-2xl px-4 py-3 shadow-sm" style={{ background: hurry ? C.coralSoft : C.white, border: `2px solid ${hurry ? C.coral : C.line}` }}>
        <span className="font-extrabold" style={{ color: C.ink }}>Câu {index + 1}/{a.total}</span>
        <span className="flex items-center gap-1.5 text-[28px] leading-none font-black tabular-nums" style={{ color: hurry ? C.danger : C.brand }} role="timer" aria-live={hurry ? 'polite' : 'off'} data-testid="test-countdown">
          <AnimIcon name="clock" size={32} play={clockPlay(msLeft)} />{countdownText(msLeft)}
        </span>
        <span className="text-sm font-bold" style={{ color: C.muted }}>Đã chốt {a.answered}/{a.total}</span>
      </div>

      {/* Whose paper this is: the teacher walking past sees a swapped phone at once. */}
      <div className="text-center text-sm font-extrabold" style={{ color: C.muted }} data-testid="test-who">Bài của {name}</div>

      <nav className="flex flex-wrap gap-1.5" aria-label="Các câu">
        {a.questions.map((x, i) => (
          <button key={i} type="button" onClick={() => setIndex(i)} aria-current={i === index ? 'step' : undefined}
            aria-label={`Câu ${i + 1}${x.answered ? ', đã chốt' : ''}`}
            className="h-9 w-9 rounded-full text-sm font-black"
            style={{ background: x.answered ? C.brand : C.white, color: x.answered ? C.white : C.ink, border: `2px solid ${i === index ? C.ink : x.answered ? C.brand : C.line}` }}
          >{i + 1}</button>
        ))}
      </nav>

      <Card className="space-y-4">
        <p className="text-sm font-extrabold uppercase tracking-wide" style={{ color: C.muted }}>{TEST_KIND_LABEL[q.kind]}</p>
        <div className="space-y-1">
          <p className="font-bold" style={{ color: C.muted }}>{PROMPT_HINT[q.kind]}</p>
          <p className="text-3xl font-black" style={{ color: C.ink, overflowWrap: 'anywhere' }} lang={q.kind === 'wordToMeaning' ? 'en' : 'vi'} data-testid="test-prompt">{q.prompt}</p>
        </div>
        {q.answered ? (
          <Alert kind="success">🔒 Em đã chốt câu này. Đáp án sẽ có khi bài đóng.</Alert>
        ) : (
          <form onSubmit={lock} className="space-y-3">
            {q.kind === 'typing' ? (
              <input
                value={choice} onChange={(e) => setChoice(e.target.value)} aria-label="Từ tiếng Anh em gõ" lang="en" maxLength={60}
                autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false} autoFocus
                onPaste={(e) => e.preventDefault()} onDrop={(e) => e.preventDefault()}
                className="w-full rounded-2xl px-4 py-3 text-2xl font-bold outline-none focus:ring-4"
                style={{ border: `2px solid ${C.line}`, color: C.ink, background: C.white }}
              />
            ) : (
              <div className="grid gap-2" role="radiogroup" aria-label="Các đáp án">
                {q.options.map((o) => {
                  const on = choice === o
                  return (
                    <button key={o} type="button" role="radio" aria-checked={on} onClick={() => setChoice(o)}
                      className="min-h-15 rounded-2xl px-4 py-3 text-left text-lg font-extrabold transition"
                      style={{ background: on ? C.brandSoft : C.white, color: on ? C.brand : C.ink, border: `3px solid ${on ? C.brand : C.line}` }}
                      lang={q.kind === 'meaningToWord' ? 'en' : 'vi'}
                    >{o}</button>
                  )
                })}
              </div>
            )}
            {saveError && <Alert>{saveError}</Alert>}
            {isRushing(lastMs) && <Alert kind="info">🐢 Từ từ thôi, em đọc kỹ câu hỏi rồi hãy chọn nhé.</Alert>}
            <Btn type="submit" size="lg" className="min-h-14 w-full" disabled={!choice.trim() || saving || msLeft <= 0}>
              {saving ? 'Đang lưu...' : <><AnimIcon name="lock" size={28} play="still" ink={C.white} />Chốt câu này →</>}
            </Btn>
          </form>
        )}
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-bold" style={{ color: C.muted }}>{unanswered ? `Còn ${unanswered} câu chưa chốt` : '🎉 Em đã chốt hết các câu!'}</span>
        <Btn kind={unanswered ? 'ghost' : 'primary'} onClick={handIn} disabled={saving}>📨 Nộp bài</Btn>
      </div>
      {msLeft <= 0 && <Alert kind="info">Hết giờ — đang nộp bài...</Alert>}
    </div>
  )
}

function Result({ a, classId }: { a: Attempt; classId: string }) {
  const { icon, confetti } = resultCelebration(a.score)
  const great = confetti
  return (
    <div className="space-y-4" data-testid="test-result">
      <div className="relative overflow-hidden rounded-[28px]"><Card className="space-y-2 text-center">
        {confetti && <Confetti />}
        <AnimIcon name={icon} size={84} className="ai-pop mx-auto block" />
        <h1 className="text-xl font-black" style={{ color: C.ink, overflowWrap: 'anywhere' }}>{a.title}</h1>
        <p className="text-[88px] leading-none font-black tabular-nums" style={{ color: great ? C.mintInk : C.brand }} data-testid="test-score">
          {scoreText(a.score)}<span className="text-3xl" style={{ color: C.muted }}>/10</span>
        </p>
        <p className="font-bold" style={{ color: C.ink }}>Đúng {a.correct ?? 0}/{a.total} câu · {statusLabel(a.status)}</p>
        <p className="text-sm font-semibold" style={{ color: C.muted }}>{great ? 'Giỏi quá! Cô đã nhận được bài của em.' : 'Cô đã nhận được bài. Ôn lại các từ rồi lần sau làm tốt hơn nhé!'}</p>
      </Card></div>
      {a.resultsVisible ? (
        <Card className="space-y-2">
          <h2 className="text-lg font-black" style={{ color: C.ink }}>Xem lại từng câu</h2>
          <ol className="space-y-1.5" data-testid="test-review">
            {a.questions.map((q, i) => (
              <li key={i} className="rounded-2xl px-3 py-2" style={{ background: q.given == null ? C.bg : q.correct ? C.mintSoft : C.coralSoft }}>
                <div className="flex items-baseline gap-2">
                  <b className="tabular-nums" style={{ color: C.muted }}>{i + 1}.</b>
                  <span className="font-extrabold" style={{ color: C.ink, overflowWrap: 'anywhere' }}>{q.prompt}</span>
                  <span className="ml-auto font-black" style={{ color: q.correct ? C.mintInk : C.danger }}>{q.correct ? '✓' : '✗'}</span>
                </div>
                <div className="text-sm" style={{ color: C.ink }}>
                  Em: {q.given == null ? <i>bỏ trống</i> : <b>{q.given}</b>}
                  {!q.correct && <> · Đúng là: <b style={{ color: C.mintInk }}>{q.right}</b></>}
                </div>
              </li>
            ))}
          </ol>
        </Card>
      ) : (
        <Alert kind="info">🤫 Cô sẽ mở đáp án khi bài đóng lúc {dateTimeLabel(a.closesAt)}. Lúc đó quay lại đây để xem câu nào đúng, câu nào sai.</Alert>
      )}
      <Link to={`/app/classes/${classId}`} className="block"><Btn kind="soft" size="lg" className="w-full">← Về lớp</Btn></Link>
    </div>
  )
}
