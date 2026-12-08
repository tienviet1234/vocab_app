/**
 * Addresses of word pictures (server only — uses node:crypto, never imported by the app).
 * An <img> cannot send the login header, so the address carries a signature instead:
 * only someone who was given the word (through a checked request) has a working address,
 * and ids cannot be guessed into pictures. A picture never changes (a new one gets a new
 * id), so the address is cached for good.
 */
import crypto from 'node:crypto'
import { env } from '../config/env.js'

const sign = (imageId: string) =>
  crypto.createHmac('sha256', env.JWT_ACCESS_SECRET).update(`word-image:${imageId}`).digest('base64url').slice(0, 32)

/** '' when the word has no picture. */
export function imageUrlOf(imageId: unknown): string {
  if (!imageId) return ''
  const id = String(imageId)
  return `/api/word-images/${id}?s=${sign(id)}`
}

export function isValidImageSignature(imageId: string, signature: unknown): boolean {
  if (typeof signature !== 'string') return false
  const expected = Buffer.from(sign(imageId))
  const given = Buffer.from(signature)
  return given.length === expected.length && crypto.timingSafeEqual(given, expected)
}
