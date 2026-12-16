import { useRef, useState, type ChangeEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, Btn, Card, Field, PageError, Spinner, TextArea } from '@/components/ui'
import { C } from '@/constants/colors'
import { errorMessage } from '@/lib/api'
import { EVIDENCE_SHRINK, PHOTO_SHRINK, shrinkPicture } from '@/lib/imageShrink'
import { newAnswerId } from '@/lib/reviewQueue'
import { selfStudyService, type SelfWork } from '@/lib/selfStudyService'
import { useSubmit } from '@/lib/useSubmit'
import { pictureSrc } from '@/lib/vocabService'
import { timeAndDay } from '@/business/homeworkView'
import { reviewText } from '@/business/selfStudyView'
import { EVIDENCE_KEEP_DAYS } from '../../../server/src/utils/evidenceRules'
import { HOMEWORK_LIMITS } from '../../../server/src/utils/homeworkRules'
import { SELF_WORK_LIMITS, selfWorkProblem } from '../../../server/src/utils/promiseRules'

const TITLES = ['Vở bài tập', 'Đặt câu với từ mới', 'Bài làm thêm']

/** /app/classes/:id/self-work — hand in a photo or some writing the teacher did not ask for. */
export function SelfWorkPage() {
  const { id = '' } = useParams()
  const q = useQuery({ queryKey: ['my-self-works', id], queryFn: () => selfStudyService.myWorks(id) })
  if (q.isLoading) return <Spinner />
  if (!q.data) return <PageError>{errorMessage(q.error, 'Không mở được trang này.')}</PageError>
  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <Link to={`/app/classes/${id}`} className="text-sm font-bold" style={{ color: C.muted }}>← Về lớp</Link>
      <header>
        <h1 className="text-2xl font-black sm:text-3xl" style={{ color: C.ink }}>📤 Tự nộp bài cho cô</h1>
        <p className="font-semibold" style={{ color: C.muted }}>Em làm thêm ở nhà? Gửi cho cô xem nhé, không cần đợi cô giao.</p>
      </header>
      <SelfWorkForm classId={id} works={q.data} />
      {q.data.length > 0 && (
        <section className="space-y-3" aria-labelledby="my-works">
          <h2 id="my-works" className="text-xl font-black" style={{ color: C.ink }}>Bài em đã tự nộp ({q.data.length})</h2>
          {q.data.map((w) => <WorkCard key={w.id} w={w} />)}
        </section>
      )}
    </div>
  )
}

interface Picked { key: string; data: string; type: string; evidence?: string }

function SelfWorkForm({ classId, works }: { classId: string; works: SelfWork[] }) {
  const qc = useQueryClient()
  // One id per hand-in: pressed twice, or sent again after a lost answer, it is still one.
  const [clientId, setClientId] = useState(newAnswerId)
  const [title, setTitle] = useState('')
  const [text, setText] = useState('')
  const [photos, setPhotos] = useState<Picked[]>([])
  const [done, setDone] = useState(false)
  const pick = useSubmit()
  const send = useSubmit()
  const fileInput = useRef<HTMLInputElement>(null)

  /** The student changed something: the last message (what was missing, or "sent") is about the old form. */
  const edited = () => { setDone(false); send.setError(null) }

  const addPhotos = (e: ChangeEvent<HTMLInputElement>) => {
    const files = [...(e.target.files ?? [])].slice(0, HOMEWORK_LIMITS.photos - photos.length)
    e.target.value = ''
    if (!files.length) return
    edited()
    void pick.run(async () => {
      try {
        for (const file of files) {
          const full = await shrinkPicture(file, PHOTO_SHRINK)
          // The evidence copy is best effort: a device that cannot make it still sends the photo.
          const small = await shrinkPicture(file, EVIDENCE_SHRINK).catch(() => null)
          setPhotos((p) => [...p, { key: newAnswerId(), data: full.base64, type: full.type, evidence: small?.base64 }])
        }
      } catch (err) {
        pick.setError(err instanceof Error ? err.message : 'Không đọc được ảnh này. Thử ảnh khác nhé.')
      }
    })
  }
  const submit = () => {
    const issue = selfWorkProblem({ title, text, photos: photos.length }, { today: 0, waiting: works.filter((w) => !w.reviewedAt).length })
    if (issue) { send.setError(issue); return }
    void send.run(async () => {
      await selfStudyService.handIn(classId, { clientId, title, text, photos: photos.map((p) => ({ data: p.data, ...(p.evidence ? { evidence: p.evidence } : {}) })) })
      setClientId(newAnswerId())
      setTitle(''); setText(''); setPhotos([]); setDone(true)
      await qc.invalidateQueries({ queryKey: ['my-self-works', classId] })
    })
  }

  return (
    <Card className="space-y-4">
      <div className="space-y-2">
        <Field label="Đây là bài gì?" value={title} maxLength={SELF_WORK_LIMITS.title} placeholder="Ví dụ: Vở bài tập trang 12" onChange={(e) => { setTitle(e.target.value); edited() }} />
        <div className="flex flex-wrap gap-2" aria-label="Chọn nhanh tên bài">
          {TITLES.map((t) => (
            <button key={t} type="button" onClick={() => { setTitle(t); edited() }} className="rounded-full px-3 py-1.5 text-sm font-bold transition hover:brightness-[0.97]" style={{ background: C.brandSoft, color: C.brand }}>{t}</button>
          ))}
        </div>
      </div>

      <div className="space-y-2">
        <h2 className="text-sm font-bold" style={{ color: C.ink }}>📷 Ảnh bài làm ({photos.length}/{HOMEWORK_LIMITS.photos})</h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {photos.map((p, i) => (
            <figure key={p.key} className="relative overflow-hidden rounded-2xl" style={{ border: `2px solid ${C.line}` }}>
              <img src={`data:${p.type};base64,${p.data}`} alt={`Ảnh ${i + 1}`} className="aspect-[3/4] w-full object-cover" />
              <button type="button" disabled={send.busy} onClick={() => setPhotos((l) => l.filter((x) => x.key !== p.key))}
                className="absolute top-2 right-2 rounded-full px-2.5 py-1 text-sm font-extrabold transition hover:brightness-[0.95]"
                style={{ background: C.white, color: C.danger, border: `2px solid ${C.dangerSoft}` }} aria-label={`Bỏ ảnh ${i + 1}`}>✕ Bỏ</button>
            </figure>
          ))}
          {photos.length < HOMEWORK_LIMITS.photos && (
            <button type="button" onClick={() => fileInput.current?.click()} disabled={pick.busy || send.busy}
              className="flex aspect-[3/4] flex-col items-center justify-center gap-1 rounded-2xl text-center font-extrabold transition hover:brightness-[0.97] disabled:opacity-60"
              style={{ background: C.brandSoft, color: C.brand, border: `2px dashed ${C.brand}` }}>
              <span className="text-4xl" aria-hidden="true">📷</span>
              <span>{pick.busy ? 'Đang mở ảnh...' : photos.length ? 'Thêm ảnh' : 'Chụp / chọn ảnh'}</span>
            </button>
          )}
        </div>
        <input ref={fileInput} type="file" accept="image/*" multiple hidden onChange={addPhotos} data-testid="self-photo-input" />
        {pick.error && <Alert>{pick.error}</Alert>}
      </div>

      <TextArea label="Hoặc viết bài / lời nhắn cho cô" rows={4} value={text} maxLength={HOMEWORK_LIMITS.text} placeholder="Viết vào đây..." onChange={(e) => { setText(e.target.value); edited() }} />

      <div className="space-y-2">
        <Btn size="lg" onClick={submit} disabled={send.busy || pick.busy}>{send.busy ? 'Đang nộp...' : '📤 Nộp cho cô'}</Btn>
        <p className="text-sm font-semibold" style={{ color: C.muted }}>Em xem lại kỹ rồi hãy nộp: nộp rồi thì bài được giữ nguyên, không sửa được.</p>
      </div>
      {send.error && <Alert>{send.error}</Alert>}
      {done && <Alert kind="success">🎉 Đã gửi cho cô! Cô xem xong em sẽ thấy ở bên dưới.</Alert>}
    </Card>
  )
}

function WorkCard({ w }: { w: SelfWork }) {
  return (
    <Card className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2" data-testid="my-self-work">
        <div className="min-w-0">
          <h3 className="text-lg font-black" style={{ color: C.ink, overflowWrap: 'anywhere' }}>{w.title}</h3>
          <p className="text-sm font-semibold" style={{ color: C.muted }}>Nộp lúc {timeAndDay(w.submittedAt)}</p>
        </div>
        <span className="rounded-full px-3 py-1 text-sm font-extrabold" style={{ background: w.reviewedAt ? C.mintSoft : C.bg, color: w.reviewedAt ? C.mintInk : C.muted }}>{reviewText(w)}</span>
      </div>
      {w.comment && <p className="rounded-2xl px-4 py-3 font-semibold whitespace-pre-wrap" style={{ background: C.sunSoft, color: C.ink, overflowWrap: 'anywhere' }}>💬 {w.comment}</p>}
      <WorkContent w={w} />
    </Card>
  )
}

/** Photos + writing of a self-made hand-in (the student's page and the teacher's card). */
export function WorkContent({ w, studentName = '' }: { w: SelfWork; studentName?: string }) {
  return (
    <>
      {w.photosDeletedAt ? (
        <p className="text-sm font-semibold" style={{ color: C.muted }}>Ảnh đã tự xóa sau {EVIDENCE_KEEP_DAYS} ngày lưu trữ.</p>
      ) : w.photos.length > 0 && (
        <div className="grid grid-cols-3 gap-2">
          {w.photos.map((p, i) => (
            <a key={p.id} href={pictureSrc(p.url)} target="_blank" rel="noopener noreferrer" className="block overflow-hidden rounded-xl" style={{ border: `2px solid ${C.line}` }}>
              <img src={pictureSrc(p.url)} alt={`Ảnh ${i + 1}${studentName ? ` bài của ${studentName}` : ''}`} className="aspect-[3/4] w-full object-cover" loading="lazy" />
            </a>
          ))}
        </div>
      )}
      {w.text && <p className="rounded-xl px-3 py-2 whitespace-pre-wrap" style={{ background: C.bg, color: C.ink, overflowWrap: 'anywhere' }}>{w.text}</p>}
    </>
  )
}
