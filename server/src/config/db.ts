import mongoose from 'mongoose'
import { REMINDER_LOG_TTL_SECONDS } from '../models/Homework.js'

export async function connectDb(uri: string): Promise<void> {
  mongoose.set('strictQuery', true)
  await mongoose.connect(uri)
  console.log('[db] connected')
  await syncTtlIndexes().catch((err) => console.error('[db] ttl sync', err))
}

/**
 * Mongoose never changes an index that already exists: a TTL made longer in code (ReminderLog
 * 60 → 180 days, 13/12) has to be changed in the database with collMod.
 */
export async function syncTtlIndexes(): Promise<string[]> {
  const db = mongoose.connection.db
  if (!db) return []
  const wanted = [{ collection: 'reminderlogs', key: { createdAt: 1 }, seconds: REMINDER_LOG_TTL_SECONDS }]
  const changed: string[] = []
  for (const w of wanted) {
    const exists = await db.listCollections({ name: w.collection }, { nameOnly: true }).hasNext()
    if (!exists) continue
    const indexes = await db.collection(w.collection).indexes()
    const index = indexes.find((i) => JSON.stringify(i.key) === JSON.stringify(w.key))
    if (!index || index.expireAfterSeconds === undefined || index.expireAfterSeconds === w.seconds) continue
    await db.command({ collMod: w.collection, index: { keyPattern: w.key, expireAfterSeconds: w.seconds } })
    changed.push(w.collection)
  }
  return changed
}
