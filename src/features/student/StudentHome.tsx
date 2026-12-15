import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, Btn, Card, Field, Spinner } from '@/components/ui'
import { C } from '@/constants/colors'
import { errorMessage } from '@/lib/api'
import { classService } from '@/lib/services'
import { studyService } from '@/lib/studyService'
import { boxService } from '@/lib/boxService'
import { useSubmit } from '@/lib/useSubmit'
import { useAuthStore } from '@/store/authStore'
import { DailyGoalCard } from '@/features/points/DailyGoalCard'
import { HomeworkDueCard } from '@/features/homework/StudentHomework'
import { AnimIcon } from '@/components/AnimIcon'

export function StudentHome() {
  const user = useAuthStore((s) => s.user)
  const classes = useQuery({ queryKey: ['classes'], queryFn: classService.listForStudent })

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-black" style={{ color: C.ink }}>Chào {user?.name}! 👋</h1>
        <p style={{ color: C.muted }}>Hôm nay mình học từ mới nhé.</p>
      </div>

      {/* Homework still to do, every class (nothing when all is done). */}
      <HomeworkDueCard />

      {/* ⭐ count across every class; the board link only with one class (which board otherwise?). */}
      <DailyGoalCard classId={classes.data?.length === 1 ? classes.data[0].id : undefined} leaderboardOn={classes.data?.[0]?.leaderboardOn !== false} />

      <div className="grid gap-4 sm:grid-cols-2">
        {classes.data?.[0] ? (
          <Link to={`/app/classes/${classes.data[0].id}`} className="block transition hover:-translate-y-0.5">
            <Card className="h-full space-y-1">
              <AnimIcon name="book" size={48} />
              <div className="text-xl font-black" style={{ color: C.ink }}>Từ vựng hôm nay</div>
              <p className="text-sm" style={{ color: C.muted }}>Xem từ cô dạy và ghi từ vào sổ của em{classes.data.length > 1 ? ` (lớp ${classes.data[0].name})` : ''}.</p>
            </Card>
          </Link>
        ) : (
          <Card className="space-y-1">
            <AnimIcon name="book" size={48} />
            <div className="text-xl font-black" style={{ color: C.ink }}>Từ vựng hôm nay</div>
            {/* While loading, do not tell a student who IS in a class to join one. */}
            <p className="text-sm" style={{ color: C.muted }}>{classes.isLoading ? 'Đang tải...' : 'Vào lớp bằng mã lớp để xem từ cô dạy.'}</p>
          </Card>
        )}
        <BoxesCard />
      </div>

      <section className="space-y-3">
        <h2 className="text-xl font-black" style={{ color: C.ink }}>Lớp của em</h2>
        {classes.isLoading && <Spinner />}
        {classes.isError && <Alert>{errorMessage(classes.error)}</Alert>}
        {classes.data?.length === 0 && <p style={{ color: C.muted }}>Em chưa ở lớp nào. Nhập mã lớp bên dưới nhé.</p>}
        <div className="grid gap-3 sm:grid-cols-2">
          {classes.data?.map((c) => <ClassCard key={c.id} id={c.id} name={c.name} teacherName={c.teacherName} />)}
        </div>
        <JoinAnotherClass />
      </section>
    </div>
  )
}

function BoxesCard() {
  const q = useQuery({ queryKey: ['boxes'], queryFn: boxService.list })
  const unopened = q.data?.unopened.length ?? 0
  const streak = q.data?.streak
  return (
    <Link to="/app/boxes" className="block transition hover:-translate-y-0.5">
      <Card className="h-full space-y-1">
        <AnimIcon name="gift" size={48} />
        <div className="text-xl font-black" style={{ color: C.ink }}>Hộp mù</div>
        <p className="text-sm font-semibold" style={{ color: unopened ? C.coral : C.muted }}>
          {unopened ? `Em có ${unopened} hộp chưa bóc!` : 'Học xong một buổi để nhận hộp.'}
        </p>
        {streak && <p className="flex items-center gap-1 text-sm font-bold" style={{ color: C.muted }}><AnimIcon name="flame" size={20} />Chuỗi {streak.days} ngày · {q.data?.collection.length ?? 0} linh vật</p>}
      </Card>
    </Link>
  )
}

function ClassCard({ id, name, teacherName }: { id: string; name: string; teacherName: string }) {
  const progress = useQuery({ queryKey: ['my-progress', id], queryFn: () => studyService.myProgress(id) })
  const s = progress.data?.summary
  const todo = s ? s.dueToday + Math.min(s.new, 10) : 0
  return (
    <Link to={`/app/classes/${id}`} className="block transition hover:-translate-y-0.5">
      <Card>
        <div className="text-lg font-black" style={{ color: C.ink }}>{name}</div>
        <div className="font-semibold" style={{ color: C.muted }}>{teacherName}</div>
        {s && s.total > 0 && (
          <div className="mt-1 text-sm font-bold" style={{ color: C.muted }}>🟢 Đã thuộc {s.mastered}/{s.total} từ</div>
        )}
        <div className="mt-2 text-sm font-extrabold" style={{ color: todo ? C.coral : C.brand }}>
          {todo ? `🎯 ${todo} từ cần ôn hôm nay →` : 'Mở sổ từ →'}
        </div>
      </Card>
    </Link>
  )
}

function JoinAnotherClass() {
  const [code, setCode] = useState('')
  const [joined, setJoined] = useState<string | null>(null)
  const { run, busy, error } = useSubmit()
  const qc = useQueryClient()

  const submit = (e: FormEvent) => {
    e.preventDefault()
    void run(async () => {
      const res = await classService.join(code)
      setJoined(res.alreadyMember ? `Em đã ở trong lớp ${res.name} rồi.` : `Đã vào lớp ${res.name}!`)
      setCode('')
      await qc.invalidateQueries({ queryKey: ['classes'] })
    })
  }

  return (
    <Card>
      <form onSubmit={submit} className="flex flex-wrap items-end gap-2">
        <div className="min-w-48 flex-1">
          <Field label="Vào thêm lớp khác" placeholder="Mã lớp" autoCapitalize="characters" value={code} onChange={(e) => { setCode(e.target.value); setJoined(null) }} className="uppercase tracking-widest" />
        </div>
        <Btn type="submit" disabled={busy || !code.trim()}>{busy ? 'Đang vào...' : 'Vào lớp'}</Btn>
      </form>
      <div className="mt-3 space-y-2">
        {joined && <Alert kind="success">{joined}</Alert>}
        {error && <Alert>{error}</Alert>}
      </div>
    </Card>
  )
}
