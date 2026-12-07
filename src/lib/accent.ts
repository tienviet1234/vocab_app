import { useSyncExternalStore } from 'react'

/** Which pronunciation to show — chosen per device, remembered in this browser. */
export type Accent = 'us' | 'uk' | 'both'
const KEY = 'vocab:accent'
const EVENT = 'vocab:accent-change'

export const ACCENT_INFO: Record<Accent, { flag: string; label: string }> = {
  us: { flag: '🇺🇸', label: 'Anh-Mỹ' },
  uk: { flag: '🇬🇧', label: 'Anh-Anh' },
  both: { flag: '🇺🇸🇬🇧', label: 'Cả hai' },
}

function read(): Accent {
  try {
    const v = localStorage.getItem(KEY)
    return v === 'us' || v === 'uk' || v === 'both' ? v : 'both'
  } catch {
    return 'both'
  }
}

export function setAccent(a: Accent) {
  try { localStorage.setItem(KEY, a) } catch { /* private mode: only this page keeps it */ }
  window.dispatchEvent(new Event(EVENT))
}

function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb)
  window.addEventListener('storage', cb)
  return () => { window.removeEventListener(EVENT, cb); window.removeEventListener('storage', cb) }
}

export function useAccent(): Accent {
  return useSyncExternalStore(subscribe, read, () => 'both')
}
