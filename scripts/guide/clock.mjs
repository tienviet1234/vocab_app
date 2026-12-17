// Preloaded into the API of the guide-video stack ONLY (node --import): lets seed.mjs move the
// server's clock, so a class lives through 4 real weeks of study in a minute. Never used by the app.
import http from 'node:http'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const RealDate = Date
let offset = 0
const ShiftedDate = class Date extends RealDate {
  constructor(...args) { if (args.length) super(...args); else super(RealDate.now() + offset) }
  static now() { return RealDate.now() + offset }
}
globalThis.Date = ShiftedDate

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x')
  try {
    if (url.pathname === '/now') { const t = url.searchParams.get('t'); offset = t ? Number(t) - RealDate.now() : 0 }
    if (url.pathname === '/weekly') {
      const { takeAllWeeklyChecks } = await import(pathToFileURL(path.resolve('dist/services/weeklyCheck.js')).href)
      await takeAllWeeklyChecks()
    }
    res.end('ok')
  } catch (err) { res.statusCode = 500; res.end(String(err)) }
}).listen(Number(process.env.GUIDE_CLOCK_PORT), '127.0.0.1')
