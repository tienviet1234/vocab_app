/**
 * Where to go after logging in, from a `?next=` link parameter. Only paths inside
 * this app — never another site ("//evil.com", "https://…"). Used by the login form
 * AND by the "guests only" wrapper: the wrapper used to send every freshly logged-in
 * user to /app, overriding `next` (03/12: "Đã có tài khoản?" on the join page and
 * deep links landed on the home page instead).
 */
export function safeNext(next: string | null | undefined, fallback = '/app'): string {
  if (!next || !next.startsWith('/') || next.startsWith('//') || next.startsWith('/\\')) return fallback
  return next
}
