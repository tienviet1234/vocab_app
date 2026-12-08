/**
 * Addresses of word pictures (server only — uses node:crypto, never imported by the app).
 * An <img> cannot send the login header, so the address carries a signature instead:
 * only someone who was given the word (through a checked request) has a working address,
 * and ids cannot be guessed into pictures. A picture never changes (a new one gets a new
 * id), so the address is cached for good.
 */
import crypto from 'node:crypto'
import { env } from '../config/env.js'

type Kind = 'word-image' | 'hw-photo'
const signOf = (kind: Kind, id: string) =>
  crypto.createHmac('sha256', env.JWT_ACCESS_SECRET).update(`${kind}:${id}`).digest('base64url').slice(0, 32)
const sign = (imageId: string) => signOf('word-image', imageId)

function valid(kind: Kind, id: string, signature: unknown): boolean {
  if (typeof signature !== 'string') return false
  const expected = Buffer.from(signOf(kind, id))
  const given = Buffer.from(signature)
  return given.length === expected.length && crypto.timingSafeEqual(given, expected)
}

/**
 * Photos of a hand-in: the address is given ONLY to the student who handed it in and the
 * class's teacher (checked requests); a different key from word pictures.
 */
export const photoUrlOf = (photoId: unknown) => `/api/submission-photos/${String(photoId)}?s=${signOf('hw-photo', String(photoId))}`
export const isValidPhotoSignature = (photoId: string, signature: unknown) => valid('hw-photo', photoId, signature)

/** '' when the word has no picture. */
export function imageUrlOf(imageId: unknown): string {
  if (!imageId) return ''
  const id = String(imageId)
  return `/api/word-images/${id}?s=${sign(id)}`
}

export const isValidImageSignature = (imageId: string, signature: unknown) => valid('word-image', imageId, signature)
