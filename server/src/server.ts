import { env } from './config/env.js'
import { connectDb } from './config/db.js'
import { createApp } from './app.js'

await connectDb(env.MONGO_URI)
createApp(env.CLIENT_ORIGIN).listen(env.PORT, () => {
  console.log(`[server] http://localhost:${env.PORT}`)
})
