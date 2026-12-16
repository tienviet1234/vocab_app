import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { isAxiosError } from 'axios'
import { Alert, AuthShell, Btn, Field } from '@/components/ui'
import { C } from '@/constants/colors'
import { errorMessage } from '@/lib/api'
import { familyService, type FamilySignUpResult } from '@/lib/familyService'
import { useSubmit } from '@/lib/useSubmit'
import { useAuthStore } from '@/store/authStore'
import { normalizeUsername, passwordProblem, usernameProblem } from '@/business/accountRules'
import { familySignUpProblem, type PictureId } from '../../../server/src/utils/familyRules'
import { PicturePicker } from './PicturePicker'
import { LoginCardFace, PrintSheet } from './LoginCard'

export interface ClassPreview { code: string; className: string; teacherName: string }

/**
 * A PARENT opens the child's account from the class QR (15/12): child's name + a secret animal
 * picked with the child (no consent step — owner's decision). Then the child's login card, to
 * print or keep — the only time it is shown.
 */
export function FamilySignUp({ preview, onBack }: { preview: ClassPreview; onBack: () => void }) {
  const [done, setDone] = useState<{ result: FamilySignUpResult; picture: PictureId } | null>(null)
  if (done) return <CardReady {...done} onAnother={() => setDone(null)} />
  return <SignUpForm preview={preview} onBack={onBack} onDone={(result, picture) => setDone({ result, picture })} />
}

function SignUpForm({ preview, onBack, onDone }: { preview: ClassPreview; onBack: () => void; onDone: (r: FamilySignUpResult, p: PictureId) => void }) {
  const [childName, setChildName] = useState('')
  const [picture, setPicture] = useState<PictureId | null>(null)
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [sameName, setSameName] = useState<string | null>(null)
  const [touched, setTouched] = useState(false)
  const { run, busy, error, setError } = useSubmit()

  const ownLogin = !!(username || password)
  const loginProblem = ownLogin ? usernameProblem(normalizeUsername(username)) ?? passwordProblem(password, 'student') : null
  const problem = familySignUpProblem({ childName, picture: picture ?? '' }) ?? loginProblem

  const send = (sameNameOk: boolean) => run(async () => {
    try {
      const result = await familyService.signUp({
        joinCode: preview.code, childName,
        picture: picture!, ...(ownLogin ? { username: normalizeUsername(username), password } : {}), sameNameOk,
      })
      onDone(result, picture!)
    } catch (e) {
      if (isAxiosError(e) && e.response?.data?.code === 'SAME_NAME') { setSameName(errorMessage(e)); return }
      throw e
    }
  })
  const submit = (e: FormEvent) => {
    e.preventDefault()
    setTouched(true)
    setSameName(null)
    if (problem) { setError(problem); return }
    void send(false)
  }

  return (
    <AuthShell title="Phụ huynh đăng ký cho con" subtitle="Phụ huynh điền giúp con. Chỉ mất 1 phút.">
      <div className="rounded-2xl p-4 text-center" style={{ background: C.sunSoft }}>
        <div className="text-sm font-bold" style={{ color: C.muted }}>Con sẽ vào lớp</div>
        <div className="text-2xl font-black" style={{ color: C.ink }}>{preview.className}</div>
        {preview.teacherName && <div className="font-semibold" style={{ color: C.muted }}>của {preview.teacherName}</div>}
      </div>
      <form onSubmit={submit} className="space-y-5" noValidate>
        <Field label="Họ tên của con" placeholder="VD: Nguyễn Bảo Anh" value={childName} onChange={(e) => setChildName(e.target.value)} autoComplete="off" required />
        <div className="space-y-2">
          <div className="font-black" style={{ color: C.ink }}>Chọn cùng con một con vật bí mật</div>
          <p className="text-sm" style={{ color: C.muted }}>Mỗi lần quét thẻ, con bấm đúng con vật này mới vào được. Dặn con đừng nói cho bạn khác.</p>
          <PicturePicker value={picture} onPick={setPicture} label="Con vật bí mật của con" />
        </div>

        <details className="rounded-2xl p-3" style={{ border: `2px solid ${C.line}` }}>
          <summary className="cursor-pointer font-extrabold" style={{ color: C.ink }}>Con lớn, muốn thêm tên đăng nhập + mật khẩu? (không bắt buộc)</summary>
          <div className="mt-3 space-y-3">
            <Field label="Tên đăng nhập của con" autoCapitalize="none" autoComplete="off" hint="Viết không dấu, VD: bao.anh2016" value={username} onChange={(e) => setUsername(e.target.value)}
              error={touched && ownLogin ? usernameProblem(normalizeUsername(username)) : null} />
            <Field label="Mật khẩu của con" type="password" autoComplete="new-password" hint="Ít nhất 6 ký tự." value={password} onChange={(e) => setPassword(e.target.value)}
              error={touched && ownLogin ? passwordProblem(password, 'student') : null} />
          </div>
        </details>

        {error && <Alert>{error}</Alert>}
        {sameName && (
          <div className="space-y-2">
            <Alert kind="info">{sameName}</Alert>
            <Btn kind="soft" className="w-full" disabled={busy} onClick={() => void send(true)}>Đây là em khác trùng tên — vẫn đăng ký</Btn>
          </div>
        )}
        <Btn type="submit" size="lg" className="w-full" disabled={busy}>{busy ? 'Đang tạo...' : 'Tạo thẻ cho con'}</Btn>
        <p className="text-center text-xs font-semibold" style={{ color: C.muted }} data-testid="terms-line">
          Bấm "Tạo thẻ cho con" là phụ huynh đồng ý với{' '}
          <a href="/dieu-khoan" target="_blank" rel="noopener" className="font-extrabold underline" style={{ color: C.brand }}>Điều khoản sử dụng</a> của app.
        </p>
      </form>
      <div className="flex justify-between text-sm" style={{ color: C.muted }}>
        <button type="button" onClick={onBack} className="font-bold">← Nhập mã lớp khác</button>
        <Link to={`/login?next=${encodeURIComponent(`/join?code=${preview.code}`)}`} className="font-extrabold" style={{ color: C.brand }}>Con đã có tài khoản?</Link>
      </div>
    </AuthShell>
  )
}

function CardReady({ result, picture, onAnother }: { result: FamilySignUpResult; picture: PictureId; onAnother: () => void }) {
  const [printing, setPrinting] = useState(false)
  const { run, busy, error } = useSubmit()
  const signIn = useAuthStore((s) => s.signIn)
  const navigate = useNavigate()
  const card = <LoginCardFace shortName={result.child.shortName} fullName={result.child.name} className={result.joinedClass.name} token={result.cardToken} />
  return (
    <AuthShell title={`Xong! Đây là thẻ của ${result.child.shortName}`}>
      <div data-testid="card-ready" className="space-y-4">
        {card}
        <Alert kind="info">
          Giữ thẻ như chìa khóa: in ra hoặc chụp màn hình để lưu, đừng gửi cho người khác. Mất thẻ thì báo cô cấp thẻ mới — thẻ cũ hết tác dụng ngay.
        </Alert>
        {result.child.username && <p className="text-sm font-semibold" style={{ color: C.muted }}>Tên đăng nhập của con: <b style={{ color: C.ink }}>{result.child.username}</b></p>}
        {error && <Alert>{error}</Alert>}
        <Btn size="lg" hop className="w-full" disabled={busy}
          onClick={() => run(async () => { signIn(await familyService.cardLogin(result.cardToken, picture)); navigate('/app', { replace: true }) })}>
          {busy ? 'Đang vào...' : 'Cho con vào học ngay trên máy này'}
        </Btn>
        <div className="grid grid-cols-2 gap-2">
          <Btn kind="soft" onClick={() => setPrinting(true)}>🖨 In thẻ</Btn>
          <Btn kind="ghost" onClick={onAnother}>Đăng ký cho con khác</Btn>
        </div>
      </div>
      {printing && <PrintSheet title="In thẻ đăng nhập" onClose={() => setPrinting(false)}><div className="print-cards grid gap-3 sm:grid-cols-2">{card}</div></PrintSheet>}
    </AuthShell>
  )
}
