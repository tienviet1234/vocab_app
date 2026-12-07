// Local development only: an in-memory MongoDB (no Docker needed), replica set
// so transactions work like Atlas. Data is lost when this process stops.
import { MongoMemoryReplSet } from 'mongodb-memory-server'

const port = Number(process.env.DEV_MONGO_PORT ?? 27080)
const replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 }, instanceOpts: [{ port, launchTimeout: 60_000 }] }) // slow start on a low-RAM machine
console.log(`[dev-mongo] ${replSet.getUri('vocab')}`)
const stop = async () => { await replSet.stop(); process.exit(0) }
process.on('SIGINT', stop)
process.on('SIGTERM', stop)
