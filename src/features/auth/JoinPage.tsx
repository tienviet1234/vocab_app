import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Alert, AuthShell, Btn, Field } from '@/components/ui'
import { C } from '@/constants/colors'
import {
  JOIN_CODE_LENGTH, isJoinCodeShape, normalizeJoinCode, normalizeUsername, passwordProblem, suggestUsername, usernameProblem,
} from '@/business/accountRules'
import { classService, authService } from '@/lib/services'
import { useSubmit } from '@/lib/useSubmit'
import { useAuthStore } from '@/store/authStore'

interface Preview { code: string; className: string; teacherName: string }

/** Students join a class with the code the teacher gives them (or the join link ?code=). */
export function JoinPage() {
  const [params] = useSearchParams()
  const [code, setCode] = useState(params.get('code') ?? '')
  const [preview, setPreview] = useState<Preview | null>(null)
  const check = useSubmit()

  const lookUp = (raw: string) => check.run(async () => {
    const normalized = normalizeJoinCode(raw)
    if (!isJoinCodeShape(normalized)) {
      check.setError(`Mã lớp gồm ${JOIN_CODE_LENGTH} ký tự, VD: KX7P2M.`)
      return
    }
    const p = await classService.previewCode(normalized)
    setPreview({ code: normalized, ...p })
  })

  // Opened from a join link: look the code up straight away.
  const initial = params.get('code')
  useEffect(() => {
    if (initial) void lookUp(initial)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (!preview) {
    return (
      <AuthShell title="Vào lớp" subtitle="Nhập mã lớp cô giáo đưa cho em.">
        <form onSubmit={(e) => { e.preventDefault(); void lookUp(code) }} className="space-y-4">
          <Field
            label="Mã lớp" autoFocus autoCapitalize="characters" autoComplete="off" placeholder="VD: KX7P2M"
            value={code} onChange={(e) => setCode(e.target.value)}
            className="text-center text-2xl font-black tracking-[0.3em] uppercase" required
          />
          {check.error && <Alert>{check.error}</Alert>}
          <Btn type="submit" size="lg" className="w-full" disabled={check.busy}>{check.busy ? 'Đang tìm lớp...' : 'Tiếp tục'}</Btn>
        </form>
        <p className="text-center text-sm" style={{ color: C.muted }}>
          Đã có tài khoản? <Link to="/login" className="font-extrabold" style={{ color: C.brand }}>Đăng nhập</Link>
        </p>
      </AuthShell>
    )
  }
  return <JoinStep preview={preview} onBack={() => setPreview(null)} />
}

function ClassBanner({ preview }: { preview: Preview }) {
  return (
    <div className="rounded-2xl p-4 text-center" style={{ background: C.sunSoft }}>
      <div className="text-sm font-bold" style={{ color: C.muted }}>Em sắp vào lớp</div>
      <div className="text-2xl font-black" style={{ color: C.ink }}>{preview.className}</div>
      {preview.teacherName && <div className="font-semibold" style={{ color: C.muted }}>của {preview.teacherName}</div>}
    </div>
  )
}

function JoinStep({ preview, onBack }: { preview: Preview; onBack: () => void }) {
  const user = useAuthStore((s) => s.user)
  const navigate = useNavigate()
  const { run, busy, error } = useSubmit()

  if (user?.role === 'teacher') {
    return (
      <AuthShell title="Vào lớp">
        <ClassBanner preview={preview} />
        <Alert kind="info">Bạn đang đăng nhập tài khoản giáo viên. Mã lớp dành cho học sinh.</Alert>
        <Btn kind="ghost" className="w-full" onClick={() => navigate('/app')}>Về trang của tôi</Btn>
      </AuthShell>
    )
  }

  if (user?.role === 'student') {
    return (
      <AuthShell title={`Chào ${user.name}!`}>
        <ClassBanner preview={preview} />
        {error && <Alert>{error}</Alert>}
        <Btn
          size="lg" className="w-full" disabled={busy}
          onClick={() => run(async () => { await classService.join(preview.code); navigate('/app', { replace: true }) })}
        >
          {busy ? 'Đang vào lớp...' : 'Vào lớp này'}
        </Btn>
        <Btn kind="ghost" className="w-full" onClick={onBack}>Nhập mã khác</Btn>
      </AuthShell>
    )
  }

  return <StudentSignUp preview={preview} onBack={onBack} />
}

function StudentSignUp({ preview, onBack }: { preview: Preview; onBack: () => void }) {
  const [name, setName] = useState('')
  const [username, setUsername] = useState('')
  const [usernameEdited, setUsernameEdited] = useState(false)
  const [password, setPassword] = useState('')
  const [password2, setPassword2] = useState('')
  const [touched, setTouched] = useState(false)
  const { run, busy, error } = useSubmit()
  const signIn = useAuthStore((s) => s.signIn)
  const navigate = useNavigate()

  const shownUsername = usernameEdited ? username : suggestUsername(name)
  const unError = touched ? usernameProblem(normalizeUsername(shownUsername)) : null
  const pwError = touched ? passwordProblem(password, 'student') : null
  const pw2Error = touched && password2 !== password ? 'Hai mật khẩu chưa giống nhau.' : null

  const submit = (e: FormEvent) => {
    e.preventDefault()
    setTouched(true)
    const u = normalizeUsername(shownUsername)
    if (usernameProblem(u) || passwordProblem(password, 'student') || password !== password2) return
    void run(async () => {
      signIn(await authService.registerStudent({ name, username: u, password, joinCode: preview.code }))
      navigate('/app', { replace: true })
    })
  }

  return (
    <AuthShell title="Tạo tài khoản học sinh">
      <ClassBanner preview={preview} />
      <form onSubmit={submit} className="space-y-4">
        <Field label="Họ tên của em" placeholder="VD: Nguyễn Bảo Anh" value={name} onChange={(e) => setName(e.target.value)} required autoFocus />
        <Field
          label="Tên đăng nhập" autoCapitalize="none" autoComplete="username"
          hint="Viết không dấu, dùng để đăng nhập lần sau. Nhớ ghi lại nhé!"
          value={shownUsername} error={unError}
          onChange={(e) => { setUsernameEdited(true); setUsername(e.target.value) }} required
        />
        <Field
          label="Mật khẩu" type="password" autoComplete="new-password" hint="Ít nhất 6 ký tự."
          value={password} onChange={(e) => setPassword(e.target.value)} error={pwError} required
        />
        <Field
          label="Nhập lại mật khẩu" type="password" autoComplete="new-password"
          value={password2} onChange={(e) => setPassword2(e.target.value)} error={pw2Error} required
        />
        {error && <Alert>{error}</Alert>}
        <Btn type="submit" size="lg" className="w-full" disabled={busy}>{busy ? 'Đang tạo...' : 'Tạo tài khoản và vào lớp'}</Btn>
      </form>
      <div className="flex justify-between text-sm" style={{ color: C.muted }}>
        <button type="button" onClick={onBack} className="font-bold">← Nhập mã khác</button>
        <Link to={`/login?next=${encodeURIComponent(`/join?code=${preview.code}`)}`} className="font-extrabold" style={{ color: C.brand }}>
          Đã có tài khoản?
        </Link>
      </div>
    </AuthShell>
  )
}
