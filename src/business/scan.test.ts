import { describe, expect, it } from 'vitest'
import { cameraProblem, readScan } from './scan'
import { cardUrl } from '../../server/src/utils/familyRules'
import { roomUrl } from '../../server/src/utils/roomRules'

const HOME = 'https://so-tu.vn'
describe('what a scanned code means', () => {
  it('the code on the board, as a link or as plain digits', () => {
    expect(readScan(roomUrl(HOME, '048291'), HOME)).toEqual({ kind: 'room', code: '048291' })
    expect(readScan('048 291', HOME)).toEqual({ kind: 'room', code: '048291' })
  })
  it('a login card and a class QR of this app open their page', () => {
    const token = 'A'.repeat(43)
    expect(readScan(cardUrl(HOME, token), HOME)).toEqual({ kind: 'page', to: `/the#${token}` })
    expect(readScan(`${HOME}/join?code=ABC234`, HOME)).toEqual({ kind: 'page', to: '/join?code=ABC234' })
  })
  it('another site, another page, rubbish: never opened', () => {
    for (const t of ['https://evil.vn/thi#048291', `https://evil.vn/the#${'A'.repeat(43)}`, `${HOME}/app`, `${HOME}/thi#12`, `${HOME}/join?code=../x`, 'javascript:alert(1)', 'WIFI:S:lop;;', '']) expect(readScan(t, HOME)).toBeNull()
  })
})
it('whatever is wrong with the camera, the digits are offered', () => {
  for (const n of ['NotAllowedError', 'NotFoundError', 'NotReadableError', 'NotSupportedError', undefined]) expect(cameraProblem(n)).toContain('gõ 6 số')
})
