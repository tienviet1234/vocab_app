import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Alert, AuthShell, Btn, Field } from '@/components/ui'
import { C } from '@/constants/colors'
import { authService } from '@/lib/services'
import { useSubmit } from '@/lib/useSubmit'
import { useAuthStore } from '@/store/authStore'
import { safeNext } from '@/business/safeNext'

export function LoginPage() {
  const [identifier, setIdentifier] = useState('')
  const [password, setPassword] = useState('')
  const { run, busy, error } = useSubmit()
  const signIn = useAuthStore((s) => s.signIn)
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const target = safeNext(params.get('next'))

  const submit = (e: FormEvent) => {
    e.preventDefault()
    void run(async () => {
      signIn(await authService.login(identifier, password))
      navigate(target, { replace: true })
    })
  }

  return (
    <AuthShell title="Đăng nhập" subtitle="Học sinh dùng tên đăng nhập, giáo viên dùng email.">
      <form onSubmit={submit} className="space-y-4">
        <Field
          label="Tên đăng nhập hoặc email" autoComplete="username" autoCapitalize="none" autoFocus
          value={identifier} onChange={(e) => setIdentifier(e.target.value)} required
        />
        <Field
          label="Mật khẩu" type="password" autoComplete="current-password"
          value={password} onChange={(e) => setPassword(e.target.value)} required
        />
        {error && <Alert>{error}</Alert>}
        <Btn type="submit" size="lg" className="w-full" disabled={busy}>{busy ? 'Đang đăng nhập...' : 'Đăng nhập'}</Btn>
      </form>
      <div className="space-y-2 border-t pt-4 text-center text-sm" style={{ borderColor: C.line, color: C.muted }}>
        <p>Có thẻ đăng nhập, hoặc cô đang chiếu mã kiểm tra?</p>
        <Link to="/thi" className="block"><Btn kind="soft" className="w-full">📷 Quét mã ngay tại đây</Btn></Link>
        <p>Học sinh mới? <Link to="/join" className="font-extrabold" style={{ color: C.brand }}>Phụ huynh đăng ký bằng mã lớp</Link></p>
        <p>Quên mật khẩu? Nhờ cô giáo đặt lại trong lớp.</p>
        <p><Link to="/register" className="font-bold" style={{ color: C.muted }}>Giáo viên đăng ký tài khoản</Link></p>
      </div>
    </AuthShell>
  )
}
