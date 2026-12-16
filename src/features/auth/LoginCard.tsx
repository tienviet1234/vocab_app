import { useEffect, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { C } from '@/constants/colors'
import { Btn, Logo } from '@/components/ui'
import { QrCode } from '@/components/QrCode'
import { cardUrl } from '../../../server/src/utils/familyRules'

/** The address a card's QR opens, on this app's own origin. */
export const cardLink = (token: string) => cardUrl(window.location.origin, token)

/**
 * One login card, bank-card size when printed (86 × 54 mm): the child's short name big,
 * full name + class small, the QR. The secret animal is NEVER printed.
 */
export function LoginCardFace({ shortName, fullName, className, token }: { shortName: string; fullName: string; className: string; token: string }) {
  return (
    <div className="login-card flex items-center gap-3 rounded-[18px] p-3" style={{ background: C.white, border: `2px solid ${C.ink}` }} data-testid="login-card">
      <QrCode value={cardLink(token)} size={128} label={`Mã QR đăng nhập của ${fullName}`} testId="card-qr" />
      <div className="min-w-0 flex-1 space-y-1">
        <Logo size={22} />
        <div className="text-2xl leading-tight font-black" style={{ color: C.ink, overflowWrap: 'anywhere' }}>{shortName}</div>
        <div className="text-xs font-bold" style={{ color: C.muted, overflowWrap: 'anywhere' }}>{fullName} · {className}</div>
        <div className="text-xs font-extrabold" style={{ color: C.brand }}>Quét mã → chọn con vật bí mật của em</div>
      </div>
    </div>
  )
}

/**
 * Full-screen sheet over the app for printing: on paper only this sheet shows (index.css
 * `.print-sheet`). Closing it drops the tokens from memory — they cannot be shown again.
 */
export function PrintSheet({ title, note, onClose, children }: { title: string; note?: ReactNode; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [onClose])
  return createPortal(
    <div className="print-sheet fixed inset-0 z-50 overflow-y-auto" style={{ background: C.bg }} role="dialog" aria-modal="true" aria-label={title}>
      <div className="mx-auto max-w-3xl space-y-4 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
          <h2 className="text-xl font-black" style={{ color: C.ink }}>{title}</h2>
          <div className="flex gap-2">
            <Btn onClick={() => window.print()}>🖨 In</Btn>
            <Btn kind="ghost" onClick={onClose}>Đóng</Btn>
          </div>
        </div>
        {note && <div className="print:hidden">{note}</div>}
        {children}
      </div>
    </div>,
    document.body,
  )
}
