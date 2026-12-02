/**
 * Answers waiting to reach the server. Kept in localStorage until the server
 * confirms, so a lost connection, a closed tab or a reload in the middle of a
 * session loses nothing. Every answer carries its own answerId, so sending it
 * again is safe (the server recognises it and does not count it twice).
 */
import type { AxiosError } from 'axios'
import { api } from './api'

export interface PendingReview {
  answerId: string
  userId: string
  wordId: string
  mode: 'meaningToWord' | 'wordToMeaning' | 'typing' | 'selfGrade'
  correct: boolean
  msSpent: number
}

const KEY = 'vocab:pendingReviews'
const listeners = new Set<() => void>()
let items: PendingReview[] = load()
/** Answers the server refused for good (word deleted, student left the class). */
let dropped = 0
let flushing: Promise<void> | null = null

function load(): PendingReview[] {
  try {
    const raw = localStorage.getItem(KEY)
    return raw ? (JSON.parse(raw) as PendingReview[]) : []
  } catch {
    return []
  }
}
function persist() {
  try {
    localStorage.setItem(KEY, JSON.stringify(items))
  } catch {
    // Storage full / private mode: answers still live in memory and are sent now.
  }
  listeners.forEach((fn) => fn())
}

export function newAnswerId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `a${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`
}

export function enqueueReview(r: PendingReview): void {
  items = [...items, r]
  persist()
  void flushReviews(r.userId)
}

/** A refusal that will never succeed on retry. */
function isPermanent(err: unknown): boolean {
  const status = (err as AxiosError)?.response?.status
  return status !== undefined && status >= 400 && status < 500 && status !== 401 && status !== 408 && status !== 429
}

/** Send this user's waiting answers, one at a time, oldest first. One flush at a time. */
export function flushReviews(userId: string): Promise<void> {
  if (flushing) return flushing
  flushing = (async () => {
    // Re-read the queue each time: answers given while sending are picked up in the same flush.
    for (let r = items.find((i) => i.userId === userId); r; r = items.find((i) => i.userId === userId)) {
      try {
        const { userId: _u, ...body } = r
        await api.post('/reviews', body)
      } catch (err) {
        if (!isPermanent(err)) return // offline / server down: keep everything, try later
        dropped += 1
      }
      items = items.filter((i) => i.answerId !== r.answerId)
      persist()
    }
  })().finally(() => {
    flushing = null
    listeners.forEach((fn) => fn())
  })
  return flushing
}

export function subscribe(fn: () => void): () => void {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

export function pendingCount(userId: string): number {
  return items.filter((i) => i.userId === userId).length
}
export function droppedCount(): number {
  return dropped
}
export function isFlushing(): boolean {
  return flushing !== null
}
