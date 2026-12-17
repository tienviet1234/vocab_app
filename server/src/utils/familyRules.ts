/**
 * Family sign-up + login card rules (15/12) — pure, no packages, shared with the app.
 *
 * Children as young as 6 use the app, so an account is opened by a PARENT, not the child:
 * the parent scans the class QR, types the child's name and picks with the child a
 * "secret animal" (no consent step — owner's decision 15/12). The app then gives the child
 * a personal QR card. Logging in = scan the card + tap the right animal: having the card
 * alone is not enough (a card left on a desk), knowing the animal alone is not enough.
 */
import { MASCOTS } from './mascots.js'

/**
 * The 9 "secret animals" a child picks from — distinct colours and shapes a 6-year-old
 * tells apart at a glance (collectible mascots, drawn by MascotArt). Never reorder/rename:
 * accounts store the id.
 */
export const PICTURE_IDS = ['meo-muop', 'tho-bong', 'coc-com', 'may-bong', 'cu-chu', 'rong-con', 'but-chi-chip', 'sao-bang', 'nhi-tiec-tung'] as const
export type PictureId = (typeof PICTURE_IDS)[number]
export const isPictureId = (x: unknown): x is PictureId => typeof x === 'string' && (PICTURE_IDS as readonly string[]).includes(x)
export const pictureName = (id: PictureId) => MASCOTS.find((m) => m.id === id)?.name ?? id

/** Wrong animals in a row before the card rests (another child trying to guess). */
export const PICTURE_MAX_FAILS = 5
export const PICTURE_LOCK_MS = 15 * 60 * 1000

export interface PictureGuard { pictureFails?: number; pictureLockedUntil?: Date | string | number | null }

/** Minutes left (rounded up) while the card is resting after too many wrong animals; 0 = open. */
export function pictureLockMinutes(g: PictureGuard, now: number): number {
  const until = g.pictureLockedUntil ? new Date(g.pictureLockedUntil).getTime() : 0
  return until > now ? Math.ceil((until - now) / 60_000) : 0
}

/** After a wrong animal: one more fail; the 5th rests the card for 15 minutes and starts the count again. */
export function afterWrongPicture(g: PictureGuard, now: number, maxFails: number = PICTURE_MAX_FAILS): { pictureFails: number; pictureLockedUntil: Date | null } {
  const fails = (g.pictureFails ?? 0) + 1
  return fails >= maxFails
    ? { pictureFails: 0, pictureLockedUntil: new Date(now + PICTURE_LOCK_MS) }
    : { pictureFails: fails, pictureLockedUntil: null }
}

/** Card tokens: 32 random bytes, base64url (43 characters). Anything else is refused before any lookup. */
export const CARD_TOKEN_LENGTH = 43
export const isCardTokenShape = (t: unknown): t is string => typeof t === 'string' && /^[A-Za-z0-9_-]{43}$/.test(t)

/**
 * The address the card's QR holds. The token goes AFTER "#": browsers never send that part
 * to a server, so it is not written into any hosting log on the way.
 */
export const cardUrl = (origin: string, token: string) => `${origin.replace(/\/+$/, '')}/the#${token}`

/** The token back from what the card page sees in its address ("#abc…" or "abc…"); null if not a token. */
export function tokenFromHash(hash: string): string | null {
  const t = hash.replace(/^#/, '').trim()
  return isCardTokenShape(t) ? t : null
}

const strip = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D')

/**
 * Username for an account a parent opened (the child logs in with the card, so nobody types
 * it; the teacher sees it next to the name): the given name without accents + 4 digits.
 * "Nguyễn Bảo Anh" → "baoanh4821". `randomInt(n)` returns [0, n) — crypto.randomInt in production.
 */
export function autoUsername(childName: string, randomInt: (n: number) => number): string {
  const words = strip(childName).toLowerCase().replace(/[^a-z0-9\s]/g, ' ').trim().split(/\s+/).filter(Boolean)
  const base = (words.length >= 3 ? words.slice(-2) : words).join('').slice(0, 20) || 'hocsinh'
  return `${base}${String(1000 + randomInt(9000))}`
}

export interface FamilySignUpInput {
  childName: string
  picture: string
}

/** null = OK; otherwise what to tell the parent (Vietnamese). */
export function familySignUpProblem(i: FamilySignUpInput): string | null {
  const child = i.childName.trim()
  if (child.length < 2) return 'Nhập họ tên của con.'
  if (child.length > 80) return 'Họ tên của con tối đa 80 ký tự.'
  if (!isPictureId(i.picture)) return 'Chọn con vật bí mật cùng con.'
  return null
}
