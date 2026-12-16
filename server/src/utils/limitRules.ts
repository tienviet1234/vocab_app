/**
 * The general limit on /api/auth (sign-ups, logins, card logins) per IP and 15 minutes.
 * 300 on the real app: a whole class on one school wifi still gets in. Only a NON-production
 * server may raise it (AUTH_RATE_LIMIT) — the browser scenarios run ~18 scenarios from one
 * IP and pass 300 (16/12). Production always keeps 300, whatever the variable says.
 */
export const AUTH_RATE_LIMIT = 300

export function authRateLimit(value: string | undefined, isProd: boolean): number {
  if (isProd || !value) return AUTH_RATE_LIMIT
  const n = Number(value)
  return Number.isInteger(n) && n >= AUTH_RATE_LIMIT ? n : AUTH_RATE_LIMIT
}
