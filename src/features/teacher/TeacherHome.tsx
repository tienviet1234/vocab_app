import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, Btn, Card, Field, Spinner } from '@/components/ui'
import { C } from '@/constants/colors'
import { errorMessage } from '@/lib/api'
import { classService } from '@/lib/services'
import { homeworkService } from '@/lib/homeworkService'
import { followUpBadge } from '@/business/homeworkView'
import { useSubmit } from '@/lib/useSubmit'
import { useAuthStore } from '@/store/authStore'
import { SlippingBadge } from './WeeklyCheck'
import { SelfWorkBadge } from '@/features/self/TeacherSelfStudy'

/** "🔔 2 em cần nhắc bài tập" on the class card (nothing when nobody). */
function FollowUpBadge({ classId }: { classId: string }) {
  const q = useQuery({ queryKey: ['homework-followups', classId], queryFn: () => homeworkService.followUps(classId) })
  const text = followUpBadge(q.data?.students.length ?? 0)
  if (!text) return null
  return <div className="mr-2 mt-2 inline-block rounded-full px-3 py-1 text-sm font-extrabold" style={{ background: C.sunSoft, color: C.ink }} data-testid="followup-badge">{text}</div>
}

export function TeacherHome() {
  const user = useAuthStore((s) => s.user)
  const classes = useQuery({ queryKey: ['classes'], queryFn: classService.listForTeacher })
  const [creating, setCreating] = useState(false)

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-black" style={{ color: C.ink }}>Chào {user?.name}!</h1>
          <p style={{ color: C.muted }}>Lớp của bạn. Mỗi lớp có 1 mã để học sinh tự vào.</p>
        </div>
        {!creating && <Btn onClick={() => setCreating(true)}>+ Tạo lớp mới</Btn>}
      </div>

      {creating && <CreateClassCard onDone={() => setCreating(false)} />}

      {classes.isLoading && <Spinner />}
      {classes.isError && <Alert>{errorMessage(classes.error)}</Alert>}
      {classes.data?.length === 0 && !creating && (
        <Card className="py-12 text-center">
          <div className="text-5xl">🏫</div>
          <p className="mt-3 text-lg font-extrabold" style={{ color: C.ink }}>Chưa có lớp nào</p>
          <p style={{ color: C.muted }}>Tạo lớp đầu tiên rồi đưa mã lớp cho học sinh.</p>
          <Btn className="mt-4" onClick={() => setCreating(true)}>+ Tạo lớp mới</Btn>
        </Card>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        {classes.data?.map((c) => (
          <Link key={c.id} to={`/app/classes/${c.id}`} className="block transition hover:-translate-y-0.5">
            <Card className={c.archived ? 'opacity-60' : ''}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-xl font-black" style={{ color: C.ink }}>{c.name}</div>
                  <div className="font-semibold" style={{ color: C.muted }}>
                    {c.studentCount} học sinh{c.archived ? ' · Đã đóng' : ''}
                  </div>
                  <FollowUpBadge classId={c.id} />
                  <SelfWorkBadge classId={c.id} />
                  <SlippingBadge classId={c.id} />
                </div>
                <div className="rounded-xl px-3 py-1.5 text-center" style={{ background: C.brandSoft }}>
                  <div className="text-[10px] font-bold uppercase" style={{ color: C.muted }}>Mã lớp</div>
                  <div className="font-black tracking-widest" style={{ color: C.brand }}>{c.joinCode}</div>
                </div>
              </div>
            </Card>
          </Link>
        ))}
      </div>
    </div>
  )
}

function CreateClassCard({ onDone }: { onDone: () => void }) {
  const [name, setName] = useState('')
  const { run, busy, error } = useSubmit()
  const qc = useQueryClient()

  const submit = (e: FormEvent) => {
    e.preventDefault()
    void run(async () => {
      await classService.create(name.trim())
      await qc.invalidateQueries({ queryKey: ['classes'] })
      onDone()
    })
  }

  return (
    <Card>
      <form onSubmit={submit} className="space-y-3">
        <Field label="Tên lớp" placeholder="VD: Lớp 3A – Thứ 2/4/6" value={name} onChange={(e) => setName(e.target.value)} autoFocus required maxLength={80} />
        {error && <Alert>{error}</Alert>}
        <div className="flex gap-2">
          <Btn type="submit" disabled={busy || !name.trim()}>{busy ? 'Đang tạo...' : 'Tạo lớp'}</Btn>
          <Btn kind="ghost" onClick={onDone}>Hủy</Btn>
        </div>
      </form>
    </Card>
  )
}
