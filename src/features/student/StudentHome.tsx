import { useState, type FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, Btn, Card, Field, Spinner } from '@/components/ui'
import { C } from '@/constants/colors'
import { errorMessage } from '@/lib/api'
import { classService } from '@/lib/services'
import { useSubmit } from '@/lib/useSubmit'
import { useAuthStore } from '@/store/authStore'

export function StudentHome() {
  const user = useAuthStore((s) => s.user)
  const classes = useQuery({ queryKey: ['classes'], queryFn: classService.listForStudent })

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-black" style={{ color: C.ink }}>Chào {user?.name}! 👋</h1>
        <p style={{ color: C.muted }}>Hôm nay mình học từ mới nhé.</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Card className="space-y-1" >
          <div className="text-4xl">📖</div>
          <div className="text-xl font-black" style={{ color: C.ink }}>Từ vựng hôm nay</div>
          <p className="text-sm" style={{ color: C.muted }}>Sắp có: từ cô đưa lên theo từng buổi học, và sổ từ riêng của em.</p>
        </Card>
        <Card className="space-y-1">
          <div className="text-4xl">🎁</div>
          <div className="text-xl font-black" style={{ color: C.ink }}>Hộp mù</div>
          <p className="text-sm" style={{ color: C.muted }}>Sắp có: thuộc đủ từ là được bóc hộp, sưu tầm linh vật.</p>
        </Card>
      </div>

      <section className="space-y-3">
        <h2 className="text-xl font-black" style={{ color: C.ink }}>Lớp của em</h2>
        {classes.isLoading && <Spinner />}
        {classes.isError && <Alert>{errorMessage(classes.error)}</Alert>}
        {classes.data?.length === 0 && <p style={{ color: C.muted }}>Em chưa ở lớp nào. Nhập mã lớp bên dưới nhé.</p>}
        <div className="grid gap-3 sm:grid-cols-2">
          {classes.data?.map((c) => (
            <Card key={c.id}>
              <div className="text-lg font-black" style={{ color: C.ink }}>{c.name}</div>
              <div className="font-semibold" style={{ color: C.muted }}>{c.teacherName}</div>
            </Card>
          ))}
        </div>
        <JoinAnotherClass />
      </section>
    </div>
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
