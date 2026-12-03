import { describe, expect, it } from 'vitest'
import { DEFAULT_ERROR, messageForFailure } from './errorText'

describe('messageForFailure', () => {
  it('the server message always wins', () => {
    expect(messageForFailure({ status: 409, serverMessage: 'Email này đã có tài khoản.' })).toBe('Email này đã có tài khoản.')
    expect(messageForFailure({ status: 503, serverMessage: 'Bảo trì' })).toBe('Bảo trì')
  })
  it('server waking up / overloaded (Render cold start) is explained, not a generic error', () => {
    for (const status of [502, 503, 504]) expect(messageForFailure({ status })).toMatch(/khởi động hoặc đang bận/)
  })
  it('rate limit, server error, timeout, offline', () => {
    expect(messageForFailure({ status: 429 })).toMatch(/nhanh quá/)
    expect(messageForFailure({ status: 500 })).toMatch(/Máy chủ gặp lỗi/)
    expect(messageForFailure({ code: 'ECONNABORTED' })).toMatch(/quá lâu/)
    expect(messageForFailure({ code: 'ERR_NETWORK' })).toMatch(/Kiểm tra mạng/)
  })
  it('anything else falls back to the caller’s text', () => {
    expect(messageForFailure({ status: 400 })).toBe(DEFAULT_ERROR)
    expect(messageForFailure({ status: 404 }, 'Không mở được lớp này.')).toBe('Không mở được lớp này.')
  })
})
