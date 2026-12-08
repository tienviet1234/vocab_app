/**
 * Encrypted database backups. The repository is PUBLIC, so backup files kept as
 * GitHub artifacts can be downloaded by anyone with a GitHub account: every file is
 * gzipped then encrypted (AES-256-GCM, key from a passphrase via scrypt). Without the
 * passphrase the file is useless; a changed byte is detected (GCM tag). Unit tested
 * (backupCrypto.test.ts). Server-only (Node crypto) — not shared with the frontend.
 *
 * File layout: MAGIC (8) · salt (16) · iv (12) · tag (16) · ciphertext
 */
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto'
import { gunzipSync, gzipSync } from 'node:zlib'

const MAGIC = Buffer.from('SOTUBK01')
const SALT = 16
const IV = 12
const TAG = 16
/** A passphrase short enough to guess would make the encryption pointless. */
export const MIN_PASSPHRASE = 16

const keyOf = (passphrase: string, salt: Buffer) => scryptSync(passphrase, salt, 32)

export function passphraseProblem(passphrase: string | undefined): string | null {
  if (!passphrase) return 'BACKUP_PASSPHRASE is not set.'
  if (passphrase.length < MIN_PASSPHRASE) return `BACKUP_PASSPHRASE must be at least ${MIN_PASSPHRASE} characters.`
  return null
}

export function encryptBackup(plain: string, passphrase: string): Buffer {
  const salt = randomBytes(SALT)
  const iv = randomBytes(IV)
  const cipher = createCipheriv('aes-256-gcm', keyOf(passphrase, salt), iv)
  const body = Buffer.concat([cipher.update(gzipSync(Buffer.from(plain, 'utf8'))), cipher.final()])
  return Buffer.concat([MAGIC, salt, iv, cipher.getAuthTag(), body])
}

/** Throws on a wrong passphrase, a damaged file or a file that is not a backup. */
export function decryptBackup(file: Buffer, passphrase: string): string {
  if (file.length < MAGIC.length + SALT + IV + TAG || !file.subarray(0, MAGIC.length).equals(MAGIC)) {
    throw new Error('Not a Sổ Từ backup file.')
  }
  let at = MAGIC.length
  const salt = file.subarray(at, (at += SALT))
  const iv = file.subarray(at, (at += IV))
  const tag = file.subarray(at, (at += TAG))
  const decipher = createDecipheriv('aes-256-gcm', keyOf(passphrase, salt), iv)
  decipher.setAuthTag(tag)
  try {
    return gunzipSync(Buffer.concat([decipher.update(file.subarray(at)), decipher.final()])).toString('utf8')
  } catch {
    throw new Error('Wrong passphrase, or the file is damaged.')
  }
}

/**
 * Collections left out of backups: login sessions (everyone just signs in again), devices'
 * reminder subscriptions (they renew themselves; an old copy could only push to old devices)
 * and the record of reminders already sent.
 */
export const BACKUP_SKIP = new Set(['refreshtokens', 'pushsubscriptions', 'reminderlogs'])
export const backupCollection = (name: string) => !name.startsWith('system.') && !BACKUP_SKIP.has(name)

/** Restores go to a database on THIS machine only — never by accident into the live one. */
export function isLocalMongoUri(uri: string): boolean {
  return /^mongodb:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//.test(uri)
}
