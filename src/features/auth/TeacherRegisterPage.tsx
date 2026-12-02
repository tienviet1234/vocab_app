import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Alert, AuthShell, Btn, Field } from '@/components/ui'
import { C } from '@/constants/colors'
import { passwordProblem } from '@/business/accountRules'
import { authService } from '@/lib/services'
import { useSubmit } from '@/lib/useSubmit'
import { useAuthStore } from '@/store/authStore'

export function TeacherRegisterPage() {
  const [form, setForm] = useState({ name: '', email: '', password: '', inviteCode: '' })
  const [touched, setTouched] = useState(false)
  const { run, busy, error } = useSubmit()
  const signIn = useAuthStore((s) => s.signIn)
  const navigate = useNavigate()
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value })
  const pwError = touched ? passwordProblem(form.password, 'teacher') : null

  const submit = (e: FormEvent) => {
    e.preventDefault()
    setTouched(true)
    if (passwordProblem(form.password, 'teacher')) return
    void run(async () => {
      signIn(await authService.registerTeacher(form))
      navigate('/app', { replace: true })
    })
  }

  return (
    <AuthShell title="Đăng ký giáo viên" subtitle="Cần mã mời do trung tâm cấp.">
      <form onSubmit={submit} className="space-y-4">
        <Field label="Họ tên" placeholder="VD: Cô Lan" value={form.name} onChange={set('name')} required autoFocus />
        <Field label="Email" type="email" autoComplete="email" value={form.email} onChange={set('email')} required />
        <Field
          label="Mật khẩu" type="password" autoComplete="new-password" hint="Ít nhất 8 ký tự."
          value={form.password} onChange={set('password')} error={pwError} required
        />
        <Field label="Mã mời giáo viên" value={form.inviteCode} onChange={set('inviteCode')} required />
        {error && <Alert>{error}</Alert>}
        <Btn type="submit" size="lg" className="w-full" disabled={busy}>{busy ? 'Đang tạo...' : 'Tạo tài khoản'}</Btn>
      </form>
      <p className="text-center text-sm" style={{ color: C.muted }}>
        Đã có tài khoản? <Link to="/login" className="font-extrabold" style={{ color: C.brand }}>Đăng nhập</Link>
      </p>
    </AuthShell>
  )
}
