import { describe, expect, it } from 'vitest'
import { backupCollection, decryptBackup, encryptBackup, isLocalMongoUri, passphraseProblem } from './backupCrypto.js'

const PASS = 'a-long-test-passphrase-123'

describe('backup encryption', () => {
  it('round trip; the file does not contain the data in clear', () => {
    const plain = JSON.stringify({ users: [{ name: 'Nguyễn Bảo Anh', username: 'anh.nguyen' }] })
    const file = encryptBackup(plain, PASS)
    expect(decryptBackup(file, PASS)).toBe(plain)
    expect(file.toString('latin1')).not.toContain('anh.nguyen')
    // A fresh salt and iv every time: the same data never gives the same file.
    expect(encryptBackup(plain, PASS).equals(file)).toBe(false)
  })
  it('wrong passphrase, a changed byte, or another file → refused', () => {
    const file = encryptBackup('{"a":1}', PASS)
    expect(() => decryptBackup(file, 'another-passphrase-xyz')).toThrow('Wrong passphrase')
    const changed = Buffer.from(file)
    changed[changed.length - 1] ^= 1
    expect(() => decryptBackup(changed, PASS)).toThrow('Wrong passphrase')
    expect(() => decryptBackup(Buffer.from('hello world, not a backup at all'), PASS)).toThrow('Not a Sổ Từ backup')
  })
  it('passphrase must be set and long', () => {
    expect(passphraseProblem(undefined)).toMatch(/not set/)
    expect(passphraseProblem('short')).toMatch(/at least 16/)
    expect(passphraseProblem(PASS)).toBeNull()
  })
  it('login sessions and system collections are not backed up', () => {
    expect(backupCollection('users')).toBe(true)
    expect(backupCollection('refreshtokens')).toBe(false)
    expect(backupCollection('pushsubscriptions')).toBe(false)
    expect(backupCollection('submissionphotos')).toBe(true)
    expect(backupCollection('system.views')).toBe(false)
  })
  it('restores only into a database on this machine', () => {
    expect(isLocalMongoUri('mongodb://localhost:27999/sotu?directConnection=true')).toBe(true)
    expect(isLocalMongoUri('mongodb://127.0.0.1/sotu')).toBe(true)
    expect(isLocalMongoUri('mongodb+srv://user:pw@so-tu.abc.mongodb.net/sotu')).toBe(false)
    expect(isLocalMongoUri('mongodb://localhost.evil.com/sotu')).toBe(false)
  })
})
