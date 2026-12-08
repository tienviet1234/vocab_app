/**
 * Whole-database dump and restore for backups (backup.int.test.ts). Documents are
 * written as canonical Extended JSON, so ObjectIds and dates come back as ObjectIds
 * and dates (plain JSON would turn them into strings and every query would find
 * nothing — a lesson from the LMS).
 */
import mongoose from 'mongoose'
import { backupCollection } from './backupCrypto.js'

type Db = NonNullable<typeof mongoose.connection.db>
const { EJSON } = mongoose.mongo.BSON

export interface BackupDump {
  format: 'sotu-backup-1'
  createdAt: string
  database: string
  counts: Record<string, number>
  collections: Record<string, unknown[]>
}

/** Every collection except login sessions / system ones, as Extended JSON text. */
export async function dumpDatabase(db: Db, now = new Date()): Promise<string> {
  const names = (await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name).filter(backupCollection).sort()
  const collections: Record<string, unknown[]> = {}
  const counts: Record<string, number> = {}
  for (const name of names) {
    const docs = await db.collection(name).find({}).sort({ _id: 1 }).toArray()
    collections[name] = docs
    counts[name] = docs.length
  }
  const dump: BackupDump = { format: 'sotu-backup-1', createdAt: now.toISOString(), database: db.databaseName, counts, collections }
  return EJSON.stringify(dump, { relaxed: false })
}

export function parseDump(text: string): BackupDump {
  const dump = EJSON.parse(text, { relaxed: false }) as BackupDump
  if (dump?.format !== 'sotu-backup-1') throw new Error('Unknown backup format.')
  // Canonical Extended JSON brings numbers back as Int32 objects: the counts are plain numbers.
  return { ...dump, counts: Object.fromEntries(Object.entries(dump.counts).map(([k, v]) => [k, Number(v)])) }
}

/** Put a dump into an EMPTY database (refuses one that already has data). Returns the counts written. */
export async function restoreDump(db: Db, dump: BackupDump): Promise<Record<string, number>> {
  const existing = (await db.listCollections({}, { nameOnly: true }).toArray()).filter((c) => !c.name.startsWith('system.'))
  for (const c of existing) {
    if (await db.collection(c.name).estimatedDocumentCount()) throw new Error(`Database "${db.databaseName}" is not empty (${c.name}). Restore into an empty one.`)
  }
  const written: Record<string, number> = {}
  for (const [name, docs] of Object.entries(dump.collections)) {
    if (docs.length) await db.collection(name).insertMany(docs as Record<string, unknown>[], { ordered: true })
    written[name] = docs.length
  }
  return written
}
