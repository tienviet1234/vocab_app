import { useCallback, useSyncExternalStore } from 'react'
import { useAccent } from './accent'
import { pickVoice, SPEECH_LANG, SPEECH_RATE, speechAccentOf } from '@/business/speech'

/**
 * Reading words aloud with the browser's own voices (see business/speech.ts).
 * Voices load late on some browsers: components re-render when they arrive.
 */
const synth = (): SpeechSynthesis | null => (typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null)

let voices: SpeechSynthesisVoice[] = []
function refresh() {
  try { voices = synth()?.getVoices() ?? [] } catch { voices = [] }
}
refresh()

function subscribe(cb: () => void) {
  const s = synth()
  if (!s) return () => {}
  const onChange = () => { refresh(); cb() }
  s.addEventListener?.('voiceschanged', onChange)
  // Some browsers fill the list without firing the event: look once more shortly after.
  const t = window.setTimeout(onChange, 500)
  return () => { s.removeEventListener?.('voiceschanged', onChange); window.clearTimeout(t) }
}

export function useSpeech() {
  const list = useSyncExternalStore(subscribe, () => voices, () => voices)
  const accent = speechAccentOf(useAccent())
  const voice = pickVoice(list, accent)
  const speak = useCallback((text: string, opts: { slow?: boolean } = {}) => {
    const s = synth()
    if (!s || !voice) return
    s.cancel() // a new word stops the one still being read
    const u = new SpeechSynthesisUtterance(text)
    u.lang = SPEECH_LANG[accent]
    u.voice = voice
    u.rate = opts.slow ? SPEECH_RATE.slow : SPEECH_RATE.normal
    s.speak(u)
  }, [voice, accent])
  return { available: !!voice, speak }
}
