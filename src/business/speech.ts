/**
 * Which of the browser's voices reads a word aloud. Pure, unit tested (speech.test.ts).
 *
 * The sound comes from the browser's own speech engine (Web Speech API): nothing of
 * the child is recorded or sent; only the English word is read. Voices installed on
 * the device are preferred over online ones.
 */
import type { Accent } from '@/lib/accent'

export interface VoiceLike { lang: string; name: string; localService: boolean; default?: boolean }
export type SpeechAccent = 'us' | 'uk'

export const SPEECH_LANG: Record<SpeechAccent, string> = { us: 'en-US', uk: 'en-GB' }
/** "Cả hai" shows both pronunciations but reads one: American. */
export const speechAccentOf = (a: Accent): SpeechAccent => (a === 'uk' ? 'uk' : 'us')
/** Normal and slow ("🐢 Nghe chậm") reading speed. */
export const SPEECH_RATE = { normal: 0.9, slow: 0.6 } as const

const normLang = (l: string) => l.replace('_', '-').toLowerCase()

/**
 * Best English voice for the accent: same accent first, then a voice on the device,
 * then the browser's default. Null when the device has no English voice at all
 * (then the app asks no listening questions).
 */
export function pickVoice<V extends VoiceLike>(voices: readonly V[], accent: SpeechAccent): V | null {
  const want = normLang(SPEECH_LANG[accent])
  let best: V | null = null
  let bestScore = -1
  for (const v of voices) {
    const lang = normLang(v.lang)
    if (!lang.startsWith('en')) continue
    const score = (lang === want ? 4 : 0) + (v.localService ? 2 : 0) + (v.default ? 1 : 0)
    if (score > bestScore) { best = v; bestScore = score }
  }
  return best
}

/** A word can be read aloud only if it has letters ("?!" or "123" cannot). */
export const canBeHeard = (word: string) => /\p{L}/u.test(word)
