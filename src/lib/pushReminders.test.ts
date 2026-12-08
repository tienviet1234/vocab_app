import { describe, expect, it } from 'vitest'
import { base64UrlToBytes } from './pushReminders'

describe('push key', () => {
  it('base64url (no padding, - and _) → the same bytes as base64', () => {
    const bytes = new Uint8Array([251, 255, 0, 62, 63, 1, 2])
    const b64 = btoa(String.fromCharCode(...bytes))
    const url = b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
    expect([...base64UrlToBytes(url)]).toEqual([...bytes])
  })
})
