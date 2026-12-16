import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Alert, AuthShell, Btn, Field } from '@/components/ui'
import { C } from '@/constants/colors'
import { JOIN_CODE_LENGTH, isJoinCodeShape, normalizeJoinCode } from '@/business/accountRules'
import { classService } from '@/lib/services'
import { FamilySignUp } from './FamilySignUp'
import { useSubmit } from '@/lib/useSubmit'
import { useAuthStore } from '@/store/authStore'

interface Preview { code: string; className: string; teacherName: string }

/**
 * The class code / class QR (?code=): a logged-in student joins another class; otherwise a
 * PARENT opens the child's account (FamilySignUp) — children do not sign up alone.
 */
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
      <AuthShell title="Vào lớp" subtitle="Quét mã QR của lớp, hoặc nhập mã lớp cô giáo đưa.">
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
          Con đã có tài khoản? <Link to="/login" className="font-extrabold" style={{ color: C.brand }}>Đăng nhập</Link>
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

  return <FamilySignUp preview={preview} onBack={onBack} />
}
