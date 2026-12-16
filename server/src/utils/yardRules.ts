/**
 * "Sân lớp" (owner 15/12, "4b+c, 5b"): the class as a yard of walking mascots — on the
 * classroom TV and in the app. Pure, no packages, shared with the app.
 *
 * Safety rules for young children (why it looks the way it does):
 * - Names are the last 2 words only (childName) — the full name never leaves the server.
 * - Speech bubbles are written by the APP from today's facts, never typed by a child:
 *   there is no chat, nothing a child can say to another.
 * - Only good news: nothing like "chưa học", no scores, no ranks. A child with nothing
 *   today just walks like everyone else — no sleeping/grey character to single them out.
 * - Students see it only while the teacher keeps the class board on (`leaderboardOn`).
 */
import { MASCOT_BY_ID } from './mascots.js'

/** The look of a child who has not opened a box yet: everyone starts as a little sprout. */
export const YARD_STARTER = 'mam-xanh'
/** "Đang học" = an answer in the last few minutes (TV during the lesson shows who is practising). */
export const STUDYING_NOW_MS = 3 * 60_000
/** At most this many bubbles per child (they take turns on screen). */
export const YARD_MAX_BUBBLES = 3
/** Streaks shorter than this are not worth a bubble. */
export const YARD_MIN_STREAK = 2

/** What the server worked out about one child today (Vietnam day). */
export interface YardFacts {
  /** Different words answered right today in this class. */
  wordsToday: number
  /** Today's ⭐ reached the child's own daily goal. */
  goalReached: boolean
  /** Study days in a row (rewardRules.currentStreak); counts only if the child studied today. */
  streak: number
  studiedToday: boolean
  /** Mascot of the latest box opened today, or null. */
  boxMascotId: string | null
  /** Homework of this class done on time today. */
  homeworkOnTime: number
  /** Timed tests of this class finished today (never the score). */
  testsFinished: number
  /** Answered something in this class in the last STUDYING_NOW_MS. */
  studyingNow: boolean
}

export interface YardKid {
  id: string
  /** Last 2 words of the name. */
  shortName: string
  /** Rarest mascot opened (pointsRules.avatarMascot), or null → YARD_STARTER. */
  mascotId: string | null
  frame: string | null
  facts: YardFacts
}

export const emptyFacts = (): YardFacts => ({
  wordsToday: 0, goalReached: false, streak: 0, studiedToday: false, boxMascotId: null, homeworkOnTime: 0, testsFinished: 0, studyingNow: false,
})

/** The mascot drawn for a child. */
export const yardMascotId = (mascotId: string | null | undefined): string =>
  (mascotId && MASCOT_BY_ID.has(mascotId) ? mascotId : YARD_STARTER)

/**
 * The child's bubbles, best news first, at most YARD_MAX_BUBBLES. Empty = nothing today
 * (the child walks without a bubble). "Đang học" is not a bubble: the yard shows it as a
 * small pencil above the head, so it never pushes good news off the screen.
 */
export function yardBubbles(f: YardFacts): string[] {
  const out: string[] = []
  const box = f.boxMascotId ? MASCOT_BY_ID.get(f.boxMascotId) : undefined
  if (box) out.push(`🎁 Vừa mở được ${box.name}!`)
  if (f.goalReached) out.push('🎯 Đạt mục tiêu hôm nay!')
  if (f.homeworkOnTime > 0) out.push(f.homeworkOnTime === 1 ? '✅ Xong bài tập đúng hạn' : `✅ Xong ${f.homeworkOnTime} bài tập đúng hạn`)
  if (f.testsFinished > 0) out.push('⏱️ Làm xong bài kiểm tra')
  if (f.studiedToday && f.streak >= YARD_MIN_STREAK) out.push(`🔥 ${f.streak} ngày học liền`)
  if (f.wordsToday > 0) out.push(`📚 Học ${f.wordsToday} từ hôm nay`)
  return out.slice(0, YARD_MAX_BUBBLES)
}

/** Something good today (the child hops a little higher). */
export const isCheerful = (f: YardFacts) => yardBubbles(f).length > 0
