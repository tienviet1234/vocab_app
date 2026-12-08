/**
 * Open an encrypted backup ON THIS MACHINE.
 *   BACKUP_PASSPHRASE=… npx tsx src/scripts/restoreBackup.ts <file.bin>              → counts only
 *   BACKUP_PASSPHRASE=… MONGO_URI=mongodb://localhost:27999/sotu_restore \
 *     npx tsx src/scripts/restoreBackup.ts <file.bin> --restore                       → into a local, empty database
 * Refuses any database that is not on this machine: putting data back into the live
 * database is a separate, deliberate job (dry run, rehearsal, then apply).
 */
import fs from 'node:fs'
import mongoose from 'mongoose'
import { decryptBackup, isLocalMongoUri, passphraseProblem } from '../utils/backupCrypto.js'
import { parseDump, restoreDump } from '../utils/backupDump.js'

const [file, flag] = process.argv.slice(2)
const passphrase = process.env.BACKUP_PASSPHRASE
const problem = !file ? 'Usage: restoreBackup.ts <file.bin> [--restore]' : passphraseProblem(passphrase)
if (problem) {
  console.error(`✖ ${problem}`)
  process.exit(1)
}

const dump = parseDump(decryptBackup(fs.readFileSync(file), passphrase!))
console.log(`Backup of "${dump.database}" made ${dump.createdAt}`)
for (const [c, n] of Object.entries(dump.counts)) console.log(`   ${c}: ${n}`)

if (flag === '--restore') {
  const uri = process.env.MONGO_URI ?? ''
  if (!isLocalMongoUri(uri)) {
    console.error('✖ MONGO_URI must be a database on this machine (mongodb://localhost…).')
    process.exit(1)
  }
  await mongoose.connect(uri)
  try {
    const written = await restoreDump(mongoose.connection.db!, dump)
    console.log(`✔ Restored ${Object.values(written).reduce((a, b) => a + b, 0)} records into ${uri}`)
  } finally {
    await mongoose.disconnect()
  }
}
