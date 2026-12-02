import { describe, expect, it } from 'vitest'
import { suggestUsername, usernameProblem } from './accountRules'

describe('suggestUsername', () => {
  it('drops accents and keeps the last two words', () => {
    expect(suggestUsername('Nguyễn Bảo Anh')).toBe('bao.anh')
    expect(suggestUsername('Đặng Đức')).toBe('dang.duc')
    expect(suggestUsername('  Linh  ')).toBe('linh')
  })
  it('always produces a name the server accepts (or empty)', () => {
    for (const name of ['Trần Thị Ánh Tuyết', 'Lê Ngọc Ân', 'Phạm Hữu Lộc', 'Ken', 'Mai-Anh (Bé)']) {
      const u = suggestUsername(name)
      if (u.length >= 3) expect(usernameProblem(u)).toBeNull()
    }
  })
  it('empty for names with no letters', () => expect(suggestUsername('   ')).toBe(''))
})
