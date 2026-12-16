import { describe, expect, it } from 'vitest'
import {
  CARD_TOKEN_LENGTH, PICTURE_IDS, PICTURE_LOCK_MS, PICTURE_MAX_FAILS, afterWrongPicture, autoUsername, cardUrl, familySignUpProblem,
  isCardTokenShape, isPictureId, pictureLockMinutes, pictureName, tokenFromHash, type FamilySignUpInput,
} from './familyRules.js'
import { MASCOTS } from './mascots.js'
import { usernameProblem } from './accountRules.js'

const ok: FamilySignUpInput = {
  childName: 'Nguyễn Bảo Anh', picture: 'meo-muop',
}
const TOKEN = 'a'.repeat(CARD_TOKEN_LENGTH)

describe('familySignUpProblem', () => {
  it('accepts a complete form', () => expect(familySignUpProblem(ok)).toBeNull())
  it('needs the child\'s name and a secret animal', () => {
    expect(familySignUpProblem({ ...ok, childName: ' ' })).toMatch(/tên của con/)
    expect(familySignUpProblem({ ...ok, childName: 'Bảo Anh 2' })).toBeNull()
    expect(familySignUpProblem({ ...ok, picture: 'vua-tu-vung' })).toMatch(/con vật/)
  })
})

describe('secret animals', () => {
  it('9 different mascots that exist', () => {
    expect(new Set(PICTURE_IDS).size).toBe(9)
    for (const id of PICTURE_IDS) expect(MASCOTS.some((m) => m.id === id)).toBe(true)
    expect(pictureName('meo-muop')).toBe('Mèo Mướp')
  })
  it('only listed ids count', () => {
    expect(isPictureId('cu-chu')).toBe(true)
    expect(isPictureId('rong-vang-tri-thuc')).toBe(false)
    expect(isPictureId(3)).toBe(false)
  })
  it('the 5th wrong animal rests the card 15 minutes, then the count starts over', () => {
    const now = 1_000_000
    let g = { pictureFails: 0, pictureLockedUntil: null as Date | null }
    for (let i = 1; i < PICTURE_MAX_FAILS; i++) {
      g = afterWrongPicture(g, now)
      expect(g).toEqual({ pictureFails: i, pictureLockedUntil: null })
      expect(pictureLockMinutes(g, now)).toBe(0)
    }
    g = afterWrongPicture(g, now)
    expect(g.pictureFails).toBe(0)
    expect(pictureLockMinutes(g, now)).toBe(15)
    expect(pictureLockMinutes(g, now + PICTURE_LOCK_MS - 1)).toBe(1)
    expect(pictureLockMinutes(g, now + PICTURE_LOCK_MS)).toBe(0)
  })
})

describe('card tokens and addresses', () => {
  it('only a 43-character base64url token is a token', () => {
    expect(isCardTokenShape(TOKEN)).toBe(true)
    expect(isCardTokenShape(TOKEN.slice(1))).toBe(false)
    expect(isCardTokenShape(`${TOKEN.slice(1)}/`)).toBe(false)
    expect(isCardTokenShape(undefined)).toBe(false)
  })
  it('the token rides after "#" (never sent to a server log) and comes back out', () => {
    const url = cardUrl('https://so-tu-six.vercel.app/', TOKEN)
    expect(url).toBe(`https://so-tu-six.vercel.app/the#${TOKEN}`)
    expect(tokenFromHash(new URL(url).hash)).toBe(TOKEN)
    expect(tokenFromHash('#abc')).toBeNull()
    expect(tokenFromHash('')).toBeNull()
  })
})

describe('autoUsername', () => {
  const fixed = () => 4821
  it('given name without accents + 4 digits, always a valid username', () => {
    expect(autoUsername('Nguyễn Bảo Anh', fixed)).toBe('baoanh5821')
    expect(autoUsername('Đặng Đức', fixed)).toBe('dangduc5821')
    expect(autoUsername('Lê Thị Ánh Tuyết', () => 0)).toBe('anhtuyet1000')
    for (const n of ['Nguyễn Bảo Anh', 'Đỗ', "O'Brien Mai", '   ', 'Hoàng Thị Phương Thảo Nguyên Xuân Mai']) {
      expect(usernameProblem(autoUsername(n, () => 8999))).toBeNull()
    }
  })
})
