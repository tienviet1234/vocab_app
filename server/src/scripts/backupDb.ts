/**
 * Encrypted backup of the whole database — READ ONLY on the database.
 *   MONGO_URI=… BACKUP_PASSPHRASE=… npx tsx src/scripts/backupDb.ts <output dir>
 * Run daily by .github/workflows/backup.yml (kept 90 days as a GitHub artifact).
 * Restore on this machine with src/scripts/restoreBackup.ts.
 */
import fs from 'node:fs'
import path from 'node:path'
import mongoose from 'mongoose'
import { encryptBackup, passphraseProblem } from '../utils/backupCrypto.js'
import { dumpDatabase, parseDump } from '../utils/backupDump.js'

const out = process.argv[2]
const uri = process.env.MONGO_URI
const passphrase = process.env.BACKUP_PASSPHRASE
const problem = !out ? 'Usage: backupDb.ts <output dir>' : !uri ? 'MONGO_URI is not set.' : passphraseProblem(passphrase)
if (problem) {
  console.error(`✖ ${problem}`)
  process.exit(1)
}

await mongoose.connect(uri!, { serverSelectionTimeoutMS: 30_000 })
try {
  const text = await dumpDatabase(mongoose.connection.db!)
  const file = encryptBackup(text, passphrase!)
  const dump = parseDump(text)
  const total = Object.values(dump.counts).reduce((a, b) => a + b, 0)
  if (total === 0) throw new Error('The database is empty — refusing to keep an empty backup (wrong MONGO_URI?).')
  fs.mkdirSync(out!, { recursive: true })
  const name = `sotu-backup-${dump.createdAt.replace(/[:.]/g, '-')}.bin`
  fs.writeFileSync(path.join(out!, name), file)
  // Counts only — never names or content: the workflow log is public.
  console.log(`✔ ${name} — ${(file.length / 1024).toFixed(1)} KB, ${total} records`)
  for (const [c, n] of Object.entries(dump.counts)) console.log(`   ${c}: ${n}`)
} finally {
  await mongoose.disconnect()
}
