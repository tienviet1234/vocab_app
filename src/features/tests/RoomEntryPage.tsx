import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { isAxiosError } from 'axios'
import { Alert, AuthShell, Btn, Field, Spinner } from '@/components/ui'
import { QrScanner } from '@/components/QrScanner'
import { C } from '@/constants/colors'
import { testService, type RoomTicket } from '@/lib/testService'
import { useSubmit } from '@/lib/useSubmit'
import { readScan } from '@/business/scan'
import { useAuthStore } from '@/store/authStore'
import { PicturePicker } from '@/features/auth/PicturePicker'
import { cleanRoomCode, codeFromHash } from '../../../server/src/utils/roomRules'

/**
 * /thi#482913 — what the code on the board opens. Code → "Em là ai?" → secret animal → the
 * waiting room. A child already logged in on this device only confirms who they are.
 * The page reads the code itself (QrScanner): no Zalo, no scanning app needed.
 */
export function RoomEntryPage() {
  const user = useAuthStore((s) => s.user)
  const signIn = useAuthStore((s) => s.signIn)
  const signOut = useAuthStore((s) => s.signOut)
  const qc = useQueryClient()
  const navigate = useNavigate()
  const [typed, setTyped] = useState('')
  const [room, setRoom] = useState<RoomTicket | null>(null)
  const [who, setWho] = useState<string | null>(null)
  const [scanning, setScanning] = useState(false)
  const { run, busy, error, setError } = useSubmit()

  const open = useCallback((code: string) => run(async () => {
    setWho(null); setRoom(null)
    setRoom(await testService.openTicket(code))
  }), [run])

  // The digits are read once and wiped from the address; a new scan on the open page only changes "#…".
  useEffect(() => {
    const read = () => {
      const code = codeFromHash(window.location.hash)
      if (window.location.hash) window.history.replaceState(window.history.state, '', window.location.pathname)
      if (code) void open(code)
    }
    read()
    window.addEventListener('hashchange', read)
    return () => window.removeEventListener('hashchange', read)
  }, [open])

  const onText = (text: string) => {
    const s = readScan(text, window.location.origin)
    if (!s) return 'Đây không phải mã trên bảng. Em đưa mã cô đang chiếu vào khung.'
    setScanning(false)
    if (s.kind === 'room') void open(s.code)
    else navigate(s.to)
    return null
  }
  const toTest = (r: { classId: string; testId: string }) => navigate(`/app/classes/${r.classId}/tests/${r.testId}`, { replace: true })

  if (!room) {
    const code = cleanRoomCode(typed)
    return (
      <AuthShell title="📺 Vào phòng kiểm tra" subtitle="Quét mã cô chiếu trên bảng ngay tại đây, không cần Zalo hay app nào khác.">
        {busy && !typed ? <Spinner label="Đang đọc mã..." /> : (
          <>
            {scanning ? <QrScanner onText={onText} onClose={() => setScanning(false)} />
              : <Btn size="lg" hop className="min-h-16 w-full" disabled={busy} onClick={() => { setError(null); setScanning(true) }}>📷 Quét mã trên bảng</Btn>}
            <form className="space-y-4 border-t pt-4" style={{ borderColor: C.line }} onSubmit={(e) => { e.preventDefault(); if (code) void open(code) }}>
            <Field label="Hoặc gõ 6 số trên bảng" value={typed} onChange={(e) => setTyped(e.target.value)} inputMode="numeric" autoComplete="off" maxLength={9}
              placeholder="482 913" className="text-center text-3xl font-black tracking-widest" />
            {error && <Alert>{error}</Alert>}
            <Btn type="submit" size="lg" kind={code ? 'primary' : 'soft'} className="w-full" disabled={!code || busy}>{busy ? 'Đang mở...' : 'Vào phòng'}</Btn>
            </form>
          </>
        )}
      </AuthShell>
    )
  }

  const rescan = <button type="button" className="w-full text-center text-sm font-bold underline" style={{ color: C.muted }} onClick={() => { setRoom(null); setTyped(''); setError(null) }}>Nhập mã khác</button>

  // Somebody is logged in on this device: straight in if it is a child of this class, else ask.
  if (user) {
    const mine = room.students.some((s) => s.id === user.id)
    return (
      <AuthShell title={mine ? `Em là ${user.name}?` : `Máy này đang là ${user.name}`} subtitle={`${room.title} · ${room.className}`}>
        {error && <Alert>{error}</Alert>}
        {mine ? (
          <Btn size="lg" className="w-full" disabled={busy} onClick={() => void run(async () => {
            const r = await testService.joinRoom(room.ticket)
            await qc.invalidateQueries({ queryKey: ['my-tests', r.classId] })
            toTest(r)
          })}>Đúng rồi, vào phòng</Btn>
        ) : <Alert kind="info">Tài khoản này không ở trong lớp {room.className}. Em đăng xuất rồi chọn đúng tên mình.</Alert>}
        <Btn kind="ghost" className="w-full" disabled={busy} onClick={() => void run(async () => { await signOut(); qc.clear() })}>{mine ? 'Không phải em, đổi người' : 'Đăng xuất để chọn tên'}</Btn>
        {rescan}
      </AuthShell>
    )
  }

  const me = room.students.find((s) => s.id === who)
  if (!me) {
    return (
      <AuthShell title="Em là ai?" subtitle={`${room.title} · ${room.className}`}>
        <ul className="grid gap-2 sm:grid-cols-2" data-testid="room-names">
          {room.students.map((s) => (
            <li key={s.id}>
              <button type="button" onClick={() => { setWho(s.id); setError(null) }}
                className="flex min-h-14 w-full items-center justify-between gap-2 rounded-2xl px-4 py-3 text-left text-lg font-extrabold transition hover:brightness-[0.97]"
                style={{ background: C.white, color: C.ink, border: `3px solid ${C.line}` }}>
                <span style={{ overflowWrap: 'anywhere' }}>{s.name}</span>
                {s.joined && <span className="shrink-0 text-sm" style={{ color: C.mintInk }}>✓ đã vào</span>}
              </button>
            </li>
          ))}
        </ul>
        <p className="text-sm font-semibold" style={{ color: C.muted }}>
          Không thấy tên em? Em mới vào lớp thì <Link className="font-extrabold underline" style={{ color: C.brand }} to={`/join?code=${room.joinCode}`}>mở tài khoản</Link> cùng bố mẹ, rồi quét lại mã trên bảng.
        </p>
        {rescan}
      </AuthShell>
    )
  }

  return (
    <AuthShell title={`Chào ${me.name}!`} subtitle="Chọn con vật bí mật của em.">
      {me.hasPicture ? (
        <div className="space-y-3" data-testid="room-login">
          <PicturePicker label="Con vật bí mật của em" disabled={busy} onPick={(picture) => void run(async () => {
            try {
              const r = await testService.roomLogin(room.ticket, me.id, picture)
              qc.clear()
              signIn(r)
              toTest(r)
            } catch (e) {
              // Took too long to choose: the code on the board is a new one by now.
              if (isAxiosError(e) && e.response?.data?.code === 'ROOM_TICKET') setRoom(null)
              throw e
            }
          })} />
          {error && <Alert>{error}</Alert>}
          {busy && <p className="text-center font-bold" style={{ color: C.muted }}>Đang vào...</p>}
        </div>
      ) : (
        <div className="space-y-3">
          <Alert kind="info">Em chưa có con vật bí mật. Em nhờ cô đặt, hoặc đăng nhập bằng mật khẩu rồi quét lại mã.</Alert>
          <Link to="/login?next=%2Fthi" className="block"><Btn kind="soft" className="w-full">Đăng nhập bằng mật khẩu</Btn></Link>
        </div>
      )}
      <Btn kind="ghost" className="w-full" disabled={busy} onClick={() => { setWho(null); setError(null) }}>← Không phải em</Btn>
    </AuthShell>
  )
}
