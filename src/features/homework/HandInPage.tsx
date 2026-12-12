import { useRef, useState, type ChangeEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { isAxiosError } from 'axios'
import { Alert, Btn, Card, Spinner, TextArea } from '@/components/ui'
import { C } from '@/constants/colors'
import { errorMessage } from '@/lib/api'
import { homeworkService, type AssignmentDetail, type Submission } from '@/lib/homeworkService'
import { PHOTO_SHRINK, shrinkPicture } from '@/lib/imageShrink'
import { pictureSrc } from '@/lib/vocabService'
import { useSubmit } from '@/lib/useSubmit'
import { HOMEWORK_KIND_INFO, formatScore, taskText, timeAndDay } from '@/business/homeworkView'
import { longDayLabel } from '@/business/lessonDays'
import { HOMEWORK_LIMITS, PHOTO_KEEP_DAYS_AFTER_GRADING, dueLabel, handInProblem, urgencyOf } from '../../../server/src/utils/homeworkRules'
import { POINTS } from '../../../server/src/utils/pointsRules'
import { MY_POINTS_KEY } from '@/features/points/DailyGoalCard'
import { TONE, URGENCY } from './homeworkStyles'
import { useNow } from './useNow'

/**
 * /app/classes/:id/homework/:assignmentId — the student hands in a workbook photo (up to 3,
 * shrunk on the phone) or written sentences. Editable until the teacher grades it.
 */
export function HandInPage() {
  const { id = '', assignmentId = '' } = useParams()
  const q = useQuery({ queryKey: ['assignment', assignmentId], queryFn: () => homeworkService.get(assignmentId) })
  const now = useNow()

  if (q.isLoading) return <Spinner />
  if (!q.data) return <div className="space-y-4"><BackLink id={id} /><Alert>{errorMessage(q.error, 'Không mở được bài tập này.')}</Alert></div>
  const a = q.data
  const info = HOMEWORK_KIND_INFO[a.kind]
  const u = URGENCY[urgencyOf(a.dueAt, now)]
  const graded = !!a.submission?.gradedAt

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <BackLink id={id} />
      <header className="space-y-2">
        <div className="flex items-center gap-3">
          <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl text-3xl" style={{ background: C.brandSoft }} aria-hidden="true">{info.emoji}</span>
          <div className="min-w-0">
            <h1 className="text-2xl font-black sm:text-3xl" style={{ color: C.ink }}>{info.label}</h1>
            {a.title && <p className="text-lg font-black" style={{ color: C.brand }}>{a.title}</p>}
            <p className="font-semibold" style={{ color: C.muted }}>{a.className} · buổi {longDayLabel(a.date)}</p>
          </div>
        </div>
        <span className="inline-block rounded-full px-3 py-1 text-sm font-extrabold" style={{ background: u.background, color: u.color }}>
          ⏰ Hạn {dueLabel(a.dueAt, now)}{urgencyOf(a.dueAt, now) === 'overdue' ? ' — nộp muộn vẫn được' : ''}
        </span>
      </header>

      <Card className="space-y-2">
        <h2 className="text-lg font-black" style={{ color: C.ink }}>Đề bài</h2>
        <p className="text-lg font-semibold whitespace-pre-wrap" style={{ color: C.ink, overflowWrap: 'anywhere' }}>{a.instructions || taskText(a.kind, a.goal)}</p>
      </Card>

      {graded ? <GradedResult a={a} sub={a.submission!} /> : <HandInForm key={a.id} a={a} now={now} />}
    </div>
  )
}

function BackLink({ id }: { id: string }) {
  return <Link to={`/app/classes/${id}`} className="text-sm font-bold" style={{ color: C.muted }}>← Về lớp</Link>
}

function HandInForm({ a, now }: { a: AssignmentDetail; now: number }) {
  const qc = useQueryClient()
  const sub = a.submission ?? null
  const [text, setText] = useState(sub?.text ?? '')
  const [photoStep, setPhotoStep] = useState<string | null>(null)
  const [justHandedIn, setJustHandedIn] = useState(false)
  const [newBoxes, setNewBoxes] = useState(0)
  const photo = useSubmit()
  const send = useSubmit()
  const fileInput = useRef<HTMLInputElement>(null)
  const photos = sub?.photos ?? []
  const isPhoto = a.kind === 'photo'
  const handedIn = !!sub?.submittedAt
  const late = urgencyOf(a.dueAt, now) === 'overdue'

  const refresh = (next?: Submission) => {
    if (next) qc.setQueryData<AssignmentDetail>(['assignment', a.id], (old) => (old ? { ...old, submission: next } : old))
    return Promise.all([
      qc.invalidateQueries({ queryKey: ['assignment', a.id] }),
      qc.invalidateQueries({ queryKey: ['my-homework'] }),
      qc.invalidateQueries({ queryKey: MY_POINTS_KEY }),
    ])
  }

  const addPhotos = (e: ChangeEvent<HTMLInputElement>) => {
    const files = [...(e.target.files ?? [])].slice(0, HOMEWORK_LIMITS.photos - photos.length)
    e.target.value = ''
    if (!files.length) return
    void photo.run(async () => {
      try {
        for (const [i, file] of files.entries()) {
          setPhotoStep(files.length > 1 ? `Đang gửi ảnh ${i + 1}/${files.length}...` : 'Đang gửi ảnh...')
          const shrunk = await shrinkPicture(file, PHOTO_SHRINK)
          await refresh(await homeworkService.addPhoto(a.id, shrunk.base64))
        }
      } catch (err) {
        if (isAxiosError(err)) throw err
        photo.setError(err instanceof Error ? err.message : 'Không gửi được ảnh này. Thử ảnh khác nhé.')
      } finally {
        setPhotoStep(null)
      }
    })
  }
  const removePhoto = (photoId: string) => {
    if (!window.confirm('Bỏ ảnh này?')) return
    void photo.run(async () => { await refresh(await homeworkService.removePhoto(photoId)) })
  }
  const handIn = () => {
    const issue = handInProblem(a.kind, photos.length, text)
    if (issue) { send.setError(issue); return }
    void send.run(async () => {
      const r = await homeworkService.handIn(a.id, text)
      await Promise.all([refresh(r), qc.invalidateQueries({ queryKey: ['boxes'] })])
      setJustHandedIn(true)
      setNewBoxes(r.earnedBoxes.length)
    })
  }

  return (
    <Card className="space-y-4">
      {isPhoto && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-lg font-black" style={{ color: C.ink }}>📷 Ảnh bài làm ({photos.length}/{HOMEWORK_LIMITS.photos})</h2>
            <span className="text-sm" style={{ color: C.muted }}>Chụp thẳng, đủ sáng, rõ chữ.</span>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {photos.map((p, i) => (
              <figure key={p.id} className="relative overflow-hidden rounded-2xl" style={{ border: `2px solid ${C.line}` }}>
                <img src={pictureSrc(p.url)} alt={`Ảnh ${i + 1}`} className="aspect-[3/4] w-full object-cover" />
                <button type="button" onClick={() => removePhoto(p.id)} disabled={photo.busy}
                  className="absolute top-2 right-2 rounded-full px-2.5 py-1 text-sm font-extrabold transition hover:brightness-[0.95]"
                  style={{ background: C.white, color: C.danger, border: `2px solid ${C.dangerSoft}` }} aria-label={`Bỏ ảnh ${i + 1}`}>
                  ✕ Bỏ
                </button>
              </figure>
            ))}
            {photos.length < HOMEWORK_LIMITS.photos && (
              <button type="button" onClick={() => fileInput.current?.click()} disabled={photo.busy}
                className="flex aspect-[3/4] flex-col items-center justify-center gap-1 rounded-2xl text-center font-extrabold transition hover:brightness-[0.97] disabled:opacity-60"
                style={{ background: C.brandSoft, color: C.brand, border: `2px dashed ${C.brand}` }}>
                <span className="text-4xl" aria-hidden="true">📷</span>
                <span>{photoStep ?? (photos.length ? 'Thêm ảnh' : 'Chụp / chọn ảnh')}</span>
              </button>
            )}
          </div>
          <input ref={fileInput} type="file" accept="image/*" multiple hidden onChange={addPhotos} data-testid="photo-input" />
          {photos.length > 0 && !handedIn && <p className="text-sm font-semibold" style={{ color: C.ink }}>Ảnh đã lưu nháp — bấm “Nộp bài” để gửi cô.</p>}
          {photo.error && <Alert>{photo.error}</Alert>}
        </div>
      )}

      <TextArea
        label={isPhoto ? 'Lời nhắn cho cô (không bắt buộc)' : 'Bài của em'}
        rows={isPhoto ? 2 : 6} value={text} onChange={(e) => setText(e.target.value)} maxLength={HOMEWORK_LIMITS.text}
        placeholder={isPhoto ? '' : 'Viết bài vào đây...'}
        hint={!isPhoto && text.length > HOMEWORK_LIMITS.text - 300 ? `${text.length}/${HOMEWORK_LIMITS.text} ký tự` : undefined}
      />

      <div className="flex flex-wrap items-center gap-3">
        <Btn size="lg" onClick={handIn} disabled={send.busy || photo.busy}>
          {send.busy ? 'Đang nộp...' : handedIn ? '💾 Lưu bài đã sửa' : '📤 Nộp bài'}
        </Btn>
        {!handedIn && !late && <span className="font-bold" style={{ color: C.mintInk }}>Nộp đúng hạn: +{POINTS.homeworkOnTime}⭐</span>}
      </div>
      {send.error && <Alert>{send.error}</Alert>}
      {justHandedIn ? (
        <div className="space-y-2">
          <Alert kind="success">🎉 Đã nộp! Cô chấm xong em sẽ thấy điểm ở đây. Trước khi cô chấm, em vẫn sửa được bài.</Alert>
          {newBoxes > 0 && (
            <Link to="/app/boxes" className="goal-pop flex items-center gap-3 rounded-2xl px-4 py-3 font-extrabold transition hover:brightness-[0.97]" style={{ background: C.sun, color: C.ink }} data-testid="hw-box">
              <span className="text-3xl" aria-hidden="true">🎁</span>
              <span className="flex-1">Xong hết bài tập của buổi đúng hạn — em được {newBoxes} hộp mù!</span>
              <span>Bóc ngay →</span>
            </Link>
          )}
        </div>
      ) : handedIn && (
        <p className="rounded-2xl px-4 py-3 text-sm font-bold" style={TONE.waiting}>
          ✍️ Em đã nộp lúc {timeAndDay(sub!.submittedAt!)} — cô chưa chấm, em vẫn sửa được.
        </p>
      )}
    </Card>
  )
}

function GradedResult({ a, sub }: { a: AssignmentDetail; sub: Submission }) {
  const late = a.status?.late ?? false
  return (
    <Card className="space-y-4">
      <div className="flex flex-wrap items-center gap-4">
        <div className="goal-pop flex h-24 w-24 shrink-0 flex-col items-center justify-center rounded-3xl" style={{ background: C.sun }} data-testid="hw-score">
          <span className="text-4xl leading-none font-black" style={{ color: C.ink }}>{formatScore(sub.score ?? 0)}</span>
          <span className="text-sm font-extrabold" style={{ color: C.ink }}>điểm</span>
        </div>
        <div className="space-y-1">
          <h2 className="text-xl font-black" style={{ color: C.ink }}>Cô đã chấm bài của em</h2>
          <span className="inline-block rounded-full px-2.5 py-0.5 text-sm font-extrabold" style={TONE[late ? 'late' : 'done']}>
            {late ? '🕒 Nộp muộn' : `✅ Nộp đúng hạn · +${POINTS.homeworkOnTime}⭐`}
          </span>
        </div>
      </div>
      {sub.comment && (
        <p className="rounded-2xl px-4 py-3 font-semibold whitespace-pre-wrap" style={{ background: C.sunSoft, color: C.ink, overflowWrap: 'anywhere' }}>💬 {sub.comment}</p>
      )}
      {sub.photosDeletedAt ? (
        <p className="text-sm font-semibold" style={{ color: C.muted }}>Ảnh bài làm đã tự xóa sau {PHOTO_KEEP_DAYS_AFTER_GRADING} ngày, điểm vẫn giữ.</p>
      ) : sub.photos.length > 0 && (
        <div className="grid grid-cols-3 gap-2">
          {sub.photos.map((p, i) => <img key={p.id} src={pictureSrc(p.url)} alt={`Ảnh ${i + 1}`} className="aspect-[3/4] w-full rounded-xl object-cover" style={{ border: `2px solid ${C.line}` }} />)}
        </div>
      )}
      {sub.text && <p className="rounded-2xl px-4 py-3 whitespace-pre-wrap" style={{ background: C.bg, color: C.ink, overflowWrap: 'anywhere' }}>{sub.text}</p>}
    </Card>
  )
}
