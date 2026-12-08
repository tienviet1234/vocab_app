/**
 * Backups end to end on a real (in-memory) MongoDB: real data made through the API,
 * dumped, encrypted, decrypted, restored into another database — every record equal,
 * ids and dates still ids and dates (queries work), login sessions left out. Then the
 * two scripts themselves, as the GitHub workflow runs them.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import mongoose from 'mongoose'
import request from 'supertest'
import type { Express } from 'express'
import { bearer, createClass, signUpStudent, signUpTeacher, startTestApp } from './testing/testApp.js'
import { decryptBackup, encryptBackup } from './utils/backupCrypto.js'
import { dumpDatabase, parseDump, restoreDump } from './utils/backupDump.js'

const { EJSON } = mongoose.mongo.BSON
const PASS = 'test-passphrase-long-enough'
let app: Express
let stop: () => Promise<void>
let classId = ''

beforeAll(async () => {
  ({ app, stop } = await startTestApp())
  const teacher = (await signUpTeacher(app, 'lan@a.vn')).accessToken
  const cls = await createClass(app, teacher, 'Lớp 3A')
  classId = cls.id
  const an = (await signUpStudent(app, cls.joinCode, 'an.nguyen', 'Nguyễn An')).accessToken
  const res = await request(app).post('/api/vocab-words').set(bearer(teacher)).send({
    classId, date: '2026-12-07', scope: 'class', kind: 'lesson', items: [{ word: 'cat', meaning: 'con mèo' }, { word: 'dog', meaning: 'con chó' }],
  })
  const catId = res.body.data.added[0].id
  await request(app).post('/api/reviews').set(bearer(an)).send({ answerId: 'answer-0001', wordId: catId, mode: 'typing', correct: true, msSpent: 800 })
}, 120_000)
afterAll(async () => { await stop() })

describe('backup', () => {
  it('dump → encrypt → decrypt → restore: every record equal, ids/dates usable', async () => {
    const db = mongoose.connection.db!
    const text = await dumpDatabase(db, new Date('2026-12-08T02:00:00Z'))
    const restoredDb = mongoose.connection.useDb('vocab-restored').db!
    const dump = parseDump(decryptBackup(encryptBackup(text, PASS), PASS))
    expect(dump.counts).toMatchObject({ users: 2, classes: 1, vocabwords: 2, reviewlogs: 1, wordprogresses: 1 })
    expect(dump.collections.refreshtokens).toBeUndefined()
    expect(await db.collection('refreshtokens').countDocuments()).toBeGreaterThan(0)

    await restoreDump(restoredDb, dump)
    for (const name of Object.keys(dump.collections)) {
      const before = await db.collection(name).find({}).sort({ _id: 1 }).toArray()
      const after = await restoredDb.collection(name).find({}).sort({ _id: 1 }).toArray()
      expect(EJSON.stringify(after, { relaxed: false })).toBe(EJSON.stringify(before, { relaxed: false }))
    }
    // Queries by id and date still work after a restore (they would not with plain JSON).
    expect(await restoredDb.collection('vocabwords').countDocuments({ classId: new mongoose.Types.ObjectId(classId) })).toBe(2)
    expect(await restoredDb.collection('reviewlogs').countDocuments({ createdAt: { $gte: new Date('2000-01-01') } })).toBe(1)
    // Never over existing data.
    await expect(restoreDump(restoredDb, dump)).rejects.toThrow(/not empty/)
  })

  it('the scripts, as the workflow runs them: backup file, then counts read back', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sotu-bk-'))
    const env = { ...process.env, MONGO_URI: process.env.MONGO_URI!, BACKUP_PASSPHRASE: PASS }
    const tsx = path.join(process.cwd(), 'node_modules', 'tsx', 'dist', 'cli.mjs')
    const made = execFileSync(process.execPath, [tsx, 'src/scripts/backupDb.ts', dir], { env, encoding: 'utf8' })
    expect(made).toMatch(/✔ sotu-backup-.*\.bin — .* KB, \d+ records/)
    expect(made).not.toContain('Nguyễn An') // the public log shows counts only
    const file = fs.readdirSync(dir).find((f) => f.endsWith('.bin'))!
    const read = execFileSync(process.execPath, [tsx, 'src/scripts/restoreBackup.ts', path.join(dir, file)], { env, encoding: 'utf8' })
    expect(read).toContain('vocabwords: 2')
    // Restoring into the live-looking database is refused.
    expect(() => execFileSync(process.execPath, [tsx, 'src/scripts/restoreBackup.ts', path.join(dir, file), '--restore'],
      { env: { ...env, MONGO_URI: 'mongodb+srv://u:p@cluster.example.net/sotu' }, encoding: 'utf8', stdio: 'pipe' })).toThrow()
    fs.rmSync(dir, { recursive: true, force: true })
  }, 120_000)
})
