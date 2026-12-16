import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { isAxiosError } from 'axios'
import { Alert, AuthShell, Btn, Spinner } from '@/components/ui'
import { C } from '@/constants/colors'
import { errorMessage } from '@/lib/api'
import { familyService } from '@/lib/familyService'
import { useAuthStore } from '@/store/authStore'
import { tokenFromHash, type PictureId } from '../../../server/src/utils/familyRules'
import { PicturePicker } from './PicturePicker'

/**
 * /the#<token> — what a login card's QR opens. The token is read once from the address and
 * wiped from it at once (shared tablets: the next child must not find it in the history).
 * Then: "Chào Bảo Anh! Chọn con vật bí mật của em" → logged in.
 */
export function CardLoginPage() {
  const [token, setToken] = useState(() => tokenFromHash(window.location.hash))
  const user = useAuthStore((s) => s.user)
  const signOut = useAuthStore((s) => s.signOut)
  const signIn = useAuthStore((s) => s.signIn)
  const qc = useQueryClient()
  const navigate = useNavigate()
  const [card, setCard] = useState<{ id: string; name: string; lockMinutes: number; hasPicture: boolean } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [wrong, setWrong] = useState<string | null>(null)

  // Wipe the token from the address now. A card scanned while this page is already open only
  // changes the part after "#" (no page load): read that card instead of staying on the old one.
  useEffect(() => {
    const wipe = () => window.history.replaceState(window.history.state, '', window.location.pathname)
    if (window.location.hash) wipe()
    const onHash = () => {
      if (!window.location.hash) return
      const next = tokenFromHash(window.location.hash)
      wipe()
      setToken(next); setCard(null); setError(null); setWrong(null); setBusy(false)
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  useEffect(() => {
    if (!token) return
    // A reply for a card scanned before this one must not show up on the new card.
    let live = true
    familyService.lookupCard(token).then((c) => { if (live) setCard(c) }, (e) => { if (live) setError(errorMessage(e, 'Không đọc được thẻ.')) })
    return () => { live = false }
  }, [token])

  if (!token) {
    return (
      <AuthShell title="Thẻ không đọc được">
        <Alert>Mã trên thẻ không đúng. Em quét lại thẻ, hoặc nhờ cô cấp thẻ mới.</Alert>
        <Link to="/login" className="block"><Btn kind="ghost" className="w-full">Đăng nhập cách khác</Btn></Link>
      </AuthShell>
    )
  }
  if (error) return <AuthShell title="Thẻ không dùng được"><Alert>{error}</Alert><Link to="/login" className="block"><Btn kind="ghost" className="w-full">Đăng nhập cách khác</Btn></Link></AuthShell>
  if (!card) return <AuthShell title="Đang đọc thẻ..."><Spinner label="Đang đọc thẻ..." /></AuthShell>

  // Shared tablet still logged in as someone else: switch only when asked.
  if (user && user.id !== card.id) {
    return (
      <AuthShell title={`Thẻ của ${card.name}`}>
        <Alert kind="info">Máy này đang đăng nhập tài khoản {user.name}.</Alert>
        <Btn size="lg" className="w-full" onClick={() => void signOut().then(() => qc.clear())}>Đăng xuất để {card.name} vào học</Btn>
        <Btn kind="ghost" className="w-full" onClick={() => navigate('/app')}>Ở lại tài khoản {user.name}</Btn>
      </AuthShell>
    )
  }

  const pick = (picture: PictureId) => {
    if (busy) return
    setBusy(true); setWrong(null)
    familyService.cardLogin(token, picture).then((s) => {
      qc.clear()
      signIn(s)
      navigate('/app', { replace: true })
    }, (e) => {
      setBusy(false)
      if (isAxiosError(e) && e.response?.data?.code === 'CARD_RESTING') setCard({ ...card, lockMinutes: e.response.data.lockMinutes ?? 15 })
      setWrong(errorMessage(e, 'Chưa vào được — kiểm tra mạng rồi thử lại.'))
    })
  }

  return (
    <AuthShell title={`Chào ${card.name}!`} subtitle="Chọn con vật bí mật của em.">
      {card.lockMinutes > 0 ? (
        <Alert>Em chọn sai nhiều lần. Đợi {card.lockMinutes} phút rồi quét lại thẻ, hoặc nhờ cô.</Alert>
      ) : !card.hasPicture ? (
        <Alert kind="info">Cô chưa đặt con vật bí mật cho em. Em mang thẻ đến cô nhé.</Alert>
      ) : (
        <div className="space-y-3" data-testid="card-login">
          <PicturePicker onPick={pick} disabled={busy} label="Con vật bí mật của em" />
          {wrong && <Alert>{wrong}</Alert>}
          {busy && <p className="text-center font-bold" style={{ color: C.muted }}>Đang vào...</p>}
        </div>
      )}
    </AuthShell>
  )
}
