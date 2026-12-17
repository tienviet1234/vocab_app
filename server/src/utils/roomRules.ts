/**
 * "📺 Kiểm tra tại lớp" (đợt 14.1): the teacher projects a code, students scan (or type) it,
 * pick their name + secret animal and wait; the teacher starts everybody at once.
 * Pure, unit tested (roomRules.test.ts); shared with the client: no package imports.
 *
 * - The code changes every 30 s and the previous one still works: a photo of the board sent
 *   to somebody at home is worthless within a minute. QR and typed code are the same 6 digits.
 * - The test ends for everybody `minutes` after the teacher started it: coming in late (or
 *   "my phone does not work") means less time, never more.
 * - The teacher can let a child in by hand (borrowed device, broken camera).
 * - Somebody who guesses a classmate's animal must not own the account: 3 wrong animals rest
 *   the login, and a login from the board lasts a few hours only.
 */

export const ROOM_CODE_MS = 30_000
/** How many older codes still work (the child scanned just before it changed). */
export const ROOM_CODE_OLDER = 1
/** A room nobody started closes by itself. */
export const ROOM_WAIT_MS = 4 * 3600_000
/** After the scan: time to pick the name and the animal. */
export const ROOM_TICKET_MS = 10 * 60_000
export const ROOM_PICTURE_MAX_FAILS = 3
/** A login made from the board (no card, no password) ends after this long. */
export const ROOM_SESSION_MS = 3 * 3600_000

export const ROOM_CODE_LENGTH = 6
export const isRoomCode = (c: unknown): c is string => typeof c === 'string' && /^\d{6}$/.test(c)
/** "482 913", "482-913" → "482913"; null when it is not a code. */
export function cleanRoomCode(text: string): string | null {
  const c = text.replace(/[\s.\-–]/g, '')
  return isRoomCode(c) ? c : null
}
export const roomCodeText = (c: string) => `${c.slice(0, 3)} ${c.slice(3)}`

/** The number of the 30-second step `now` is in: the code is worked out from it + the room's secret. */
export const roomStep = (now: number) => Math.floor(now / ROOM_CODE_MS)
export const roomCodeMsLeft = (now: number) => ROOM_CODE_MS - (now % ROOM_CODE_MS)
/** Steps whose code is accepted now, newest first. */
export const acceptedSteps = (now: number) => Array.from({ length: ROOM_CODE_OLDER + 1 }, (_, i) => roomStep(now) - i)
/** 6 digits out of a keyed hash (hex). */
export const codeFromDigest = (hex: string) => String(parseInt(hex.slice(0, 12), 16) % 1_000_000).padStart(ROOM_CODE_LENGTH, '0')

/** The address in the QR. The code goes after "#": never sent to a server by the browser. */
export const roomUrl = (origin: string, code: string) => `${origin.replace(/\/+$/, '')}/thi#${code}`
export const codeFromHash = (hash: string) => cleanRoomCode(hash.replace(/^#/, ''))

export type RoomState = 'waiting' | 'running' | 'closed'
export function roomState(t: { closesAt: number; roomStartedAt: number | null }, now: number): RoomState {
  if (now >= t.closesAt) return 'closed'
  return t.roomStartedAt == null ? 'waiting' : 'running'
}

/** Why a student cannot start the paper yet (null = go). Not for tests without a room. */
export function roomStartProblem(r: { joined: boolean; state: RoomState }): { code: string; message: string } | null {
  if (r.state === 'closed') return { code: 'TEST_CLOSED', message: 'Bài kiểm tra đã đóng.' }
  if (!r.joined) return { code: 'ROOM_NOT_JOINED', message: 'Em quét mã cô chiếu trên bảng để vào phòng kiểm tra.' }
  if (r.state === 'waiting') return { code: 'ROOM_WAITING', message: 'Cô chưa bấm bắt đầu. Em đợi một chút nhé.' }
  return null
}

// ─── What the teacher sees of each student right now ─────────────────────────

export type LiveState = 'absent' | 'notStarted' | 'waiting' | 'working' | 'away' | 'offline' | 'stuck' | 'done'
/** The open page reports every 30 s; a phone with the screen off is slower. */
export const OFFLINE_AFTER_MS = 80_000
export const STUCK_AFTER_MS = 90_000

export interface LiveInput {
  room: boolean
  joined: boolean
  /** The teacher pressed "Bắt đầu" (a room). */
  started?: boolean
  attempt: null | {
    finished: boolean
    startedAt: number
    lastSeenAt: number | null
    lastAnswerAt: number | null
    /** When the child left the screen and has not come back yet. */
    awaySince: number | null
  }
}
/** `since` = how long it has been like this (away / offline / stuck), for "rời màn hình 25 giây". */
export function liveState(i: LiveInput, now: number): { state: LiveState; since: number | null } {
  const a = i.attempt
  if (!a) return { state: i.joined ? (i.started ? 'notStarted' : 'waiting') : i.room ? 'absent' : 'notStarted', since: null }
  if (a.finished) return { state: 'done', since: null }
  if (a.awaySince != null) return { state: 'away', since: a.awaySince }
  if (a.lastSeenAt != null && now - a.lastSeenAt > OFFLINE_AFTER_MS) return { state: 'offline', since: a.lastSeenAt }
  const last = a.lastAnswerAt ?? a.startedAt
  if (now - last > STUCK_AFTER_MS) return { state: 'stuck', since: last }
  return { state: 'working', since: null }
}
export const LIVE_LABEL: Record<LiveState, string> = {
  absent: 'Chưa vào',
  notStarted: 'Chưa làm',
  waiting: 'Trong phòng chờ',
  working: 'Đang làm',
  away: 'Rời màn hình',
  offline: 'Mất kết nối',
  stuck: 'Lâu chưa trả lời',
  done: 'Xong',
}
