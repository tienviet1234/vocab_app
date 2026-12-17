/**
 * The app's own QR reader: what a scanned code means, and what to say when the camera does not
 * open. Pure, unit tested (scan.test.ts).
 */
import { cleanRoomCode, codeFromHash } from '../../server/src/utils/roomRules'
import { tokenFromHash } from '../../server/src/utils/familyRules'

export type Scanned = { kind: 'room'; code: string } | { kind: 'page'; to: string } | null

/**
 * The code on the board → its 6 digits. A login card or a class QR of THIS app → its page.
 * Anything else (a shop, another site) → null: a scanned address is never opened.
 */
export function readScan(text: string, origin: string): Scanned {
  const digits = cleanRoomCode(text)
  if (digits) return { kind: 'room', code: digits }
  let u: URL
  try { u = new URL(text) } catch { return null }
  if (u.origin !== origin) return null
  const code = u.pathname === '/thi' ? codeFromHash(u.hash) : null
  if (code) return { kind: 'room', code }
  const token = u.pathname === '/the' ? tokenFromHash(u.hash) : null
  if (token) return { kind: 'page', to: `/the#${token}` }
  const join = u.pathname === '/join' ? u.searchParams.get('code') : null
  if (join && /^[A-Za-z0-9]{4,12}$/.test(join)) return { kind: 'page', to: `/join?code=${join}` }
  return null
}

/** Why the camera did not open, always with the way in that needs no camera. */
export function cameraProblem(name: string | undefined): string {
  const type = 'Em gõ 6 số trên bảng vào ô bên dưới cũng vào được.'
  if (name === 'NotAllowedError' || name === 'SecurityError') return `Máy chưa cho app dùng camera. ${type}`
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return `Máy này không có camera. ${type}`
  if (name === 'NotReadableError' || name === 'AbortError') return `Camera đang bận ở app khác. Em tắt app đó rồi thử lại. ${type}`
  return `Trình duyệt này không mở được camera (hay gặp khi mở trang bên trong Zalo, Facebook). ${type}`
}
