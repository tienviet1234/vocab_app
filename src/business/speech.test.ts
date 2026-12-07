import { describe, expect, it } from 'vitest'
import { canBeHeard, pickVoice, speechAccentOf } from './speech'

const v = (name: string, lang: string, localService = true, isDefault = false) => ({ name, lang, localService, default: isDefault })

describe('pickVoice', () => {
  const voices = [
    v('Vietnamese', 'vi-VN', true, true), v('US online', 'en-US', false), v('US local', 'en-US'),
    v('UK local', 'en_GB'), v('India', 'en-IN'),
  ]
  it('same accent first, a voice on the device before an online one', () => {
    expect(pickVoice(voices, 'us')?.name).toBe('US local')
    expect(pickVoice(voices, 'uk')?.name).toBe('UK local') // "en_GB" written with _ (Android)
  })
  it('the right accent online beats another accent on the device', () => {
    expect(pickVoice([v('UK local', 'en-GB'), v('US online', 'en-US', false)], 'us')?.name).toBe('US online')
  })
  it('any English voice when the accent is missing; none without English', () => {
    expect(pickVoice([v('India', 'en-IN')], 'uk')?.name).toBe('India')
    expect(pickVoice([v('Vietnamese', 'vi-VN')], 'us')).toBeNull()
    expect(pickVoice([], 'us')).toBeNull()
  })
  it('"Cả hai" reads American', () => {
    expect(speechAccentOf('both')).toBe('us')
    expect(speechAccentOf('uk')).toBe('uk')
  })
  it('only words with letters are read', () => {
    expect(canBeHeard('ice cream')).toBe(true)
    expect(canBeHeard('123 ?!')).toBe(false)
  })
})
