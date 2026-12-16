import { env } from './config/env.js'
import { connectDb } from './config/db.js'
import { createApp } from './app.js'
import { startHomeworkJobs } from './services/homeworkJobs.js'
import { startWeeklyChecks } from './services/weeklyCheck.js'

// Never die silently: log anything nobody caught, so a crash always leaves a reason.
process.on('unhandledRejection', (reason) => {
  console.error('[unhandledRejection]', reason)
})
process.on('uncaughtException', (err) => {
  console.error('[uncaughtException]', err)
  process.exit(1)
})
process.on('exit', (code) => {
  if (code !== 0) console.error(`[server] exiting with code ${code}`)
})

await connectDb(env.MONGO_URI)
createApp(env.CLIENT_ORIGIN, env.TRUST_PROXY_HOPS).listen(env.PORT, () => {
  console.log(`[server] http://localhost:${env.PORT}`)
})
startHomeworkJobs()
startWeeklyChecks()
