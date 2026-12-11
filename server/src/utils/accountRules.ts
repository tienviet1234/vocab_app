/**
 * Account + class-joining rules — pure functions, unit tested (accountRules.test.ts).
 *
 * Students are young children: they log in with a USERNAME (no email needed),
 * teachers with an email. Join codes avoid look-alike characters (0/O, 1/I/L)
 * because children copy them from a whiteboard or a parent's phone.
 */

export const JOIN_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
export const JOIN_CODE_LENGTH = 6

/** `randomInt(n)` must return an integer in [0, n) — pass crypto.randomInt in production. */
export function generateJoinCode(randomInt: (n: number) => number): string {
  let code = ''
  for (let i = 0; i < JOIN_CODE_LENGTH; i++) code += JOIN_CODE_ALPHABET[randomInt(JOIN_CODE_ALPHABET.length)]
  return code
}

/** What the user typed → canonical code ("abc 23-4x" → "ABC234X"). */
export function normalizeJoinCode(input: string): string {
  return input.toUpperCase().replace(/[\s\-_.]/g, '')
}

export function isJoinCodeShape(code: string): boolean {
  return code.length === JOIN_CODE_LENGTH && [...code].every((ch) => JOIN_CODE_ALPHABET.includes(ch))
}

export function normalizeUsername(input: string): string {
  return input.trim().toLowerCase()
}

/** null = OK, otherwise the message to show (Vietnamese, shown to children/parents). */
export function usernameProblem(username: string): string | null {
  if (username.length < 3) return 'Tên đăng nhập cần ít nhất 3 ký tự.'
  if (username.length > 30) return 'Tên đăng nhập tối đa 30 ký tự.'
  if (!/^[a-z0-9][a-z0-9._]*$/.test(username)) {
    return 'Tên đăng nhập chỉ gồm chữ không dấu, số, dấu chấm hoặc gạch dưới (VD: bao.anh2016).'
  }
  return null
}

export function normalizeEmail(input: string): string {
  return input.trim().toLowerCase()
}

export const MIN_PASSWORD = { student: 6, teacher: 8 } as const

export function passwordProblem(password: string, role: 'student' | 'teacher'): string | null {
  const min = MIN_PASSWORD[role]
  if (password.length < min) return `Mật khẩu cần ít nhất ${min} ký tự.`
  if (password.length > 100) return 'Mật khẩu quá dài.'
  return null
}

/** Login box accepts either: anything with "@" is an email (teacher), otherwise a username. */
export function loginLookup(identifier: string): { email: string } | { username: string } {
  const trimmed = identifier.trim()
  return trimmed.includes('@') ? { email: normalizeEmail(trimmed) } : { username: normalizeUsername(trimmed) }
}

/**
 * Key for the "too many failed logins FOR THIS ACCOUNT" limit — same normalisation as
 * loginLookup, so "BaoAnh" and " baoanh " count together. Needed because on the live
 * hosting chain (Vercel → Cloudflare → Render) a caller can make the server see any IP
 * they like (measured 04/12/2026: about half of Vercel's nodes pass a self-written
 * X-Forwarded-For through), so a per-IP limit alone does not stop password guessing.
 */
export function loginAttemptKey(identifier: unknown): string {
  if (typeof identifier !== 'string' || !identifier.trim()) return 'login:invalid'
  const lookup = loginLookup(identifier.slice(0, 200))
  return 'email' in lookup ? `login:email:${lookup.email}` : `login:user:${lookup.username}`
}

/**
 * A refresh token is single-use, but its REPLY can be lost (weak signal, the child taps to
 * another page while the app is renewing): the device then still holds the token just
 * rotated, and would be signed out. So a rotated token stays usable for REFRESH_GRACE_MS
 * after its first use. Signing out or a password reset ends that grace at once.
 */
export const REFRESH_GRACE_MS = 60_000

export function refreshTokenUsable(t: { revokedAt?: Date | null; graceUntil?: Date | null; expiresAt: Date }, now: number): boolean {
  if (t.expiresAt.getTime() <= now) return false
  if (!t.revokedAt) return true
  return !!t.graceUntil && t.graceUntil.getTime() > now
}
