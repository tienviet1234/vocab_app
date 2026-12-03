import { describe, expect, it } from 'vitest'
import { safeNext } from './safeNext'

describe('safeNext', () => {
  it('keeps in-app paths with their query', () => {
    expect(safeNext('/join?code=KX7P2M')).toBe('/join?code=KX7P2M')
    expect(safeNext('/app/classes/abc?tab=monitoring')).toBe('/app/classes/abc?tab=monitoring')
  })
  it('refuses other sites and junk', () => {
    for (const bad of ['//evil.com', '/\\evil.com', 'https://evil.com', 'javascript:alert(1)', '', null, undefined]) {
      expect(safeNext(bad)).toBe('/app')
    }
  })
})
