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
