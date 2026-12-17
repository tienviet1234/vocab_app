// node scripts/guide/stack.mjs — the throw-away stack for the guide video: its own in-memory
// MongoDB + the built API (with clock.mjs) + the built web. Stays up until Ctrl+C / killed.
import { spawn, spawnSync } from 'node:child_process'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const root = path.resolve(import.meta.dirname, '../..')
const server = path.join(root, 'server')
const vite = path.join(root, 'node_modules/vite/bin/vite.js')
const children = []
const start = (name, args, cwd, env, ready) => new Promise((resolve, reject) => {
  const c = spawn(process.execPath, args, { cwd, env: { ...process.env, NO_COLOR: '1', ...env }, stdio: ['ignore', 'pipe', 'pipe'] })
  children.push(c)
  let out = ''
  const on = (d) => { out += d; if (out.includes(ready)) resolve(); if (/error/i.test(String(d))) process.stdout.write(`[${name}] ${d}`) }
  c.stdout.on('data', on); c.stderr.on('data', on)
  c.on('exit', (code) => { console.log(`[${name}] stopped (${code})`); reject(new Error(out.slice(-1500))) })
})
const stop = () => { for (const c of children.reverse()) spawnSync('taskkill', ['/pid', String(c.pid), '/T', '/F'], { stdio: 'ignore' }); process.exit(0) }
process.on('SIGINT', stop); process.on('SIGTERM', stop)

await start('mongo', [path.join(server, 'node_modules/tsx/dist/cli.mjs'), 'src/scripts/devMongo.ts'], server, { DEV_MONGO_PORT: '27091' }, '[dev-mongo]')
if (spawnSync(process.execPath, [path.join(server, 'node_modules/typescript/bin/tsc'), '-p', 'tsconfig.json'], { cwd: server, stdio: 'inherit' }).status) process.exit(1)
await start('api', ['--import', pathToFileURL(path.join(import.meta.dirname, 'clock.mjs')).href, 'dist/server.js'], server, {
  NODE_ENV: 'development', PORT: '4191', GUIDE_CLOCK_PORT: '4192', MONGO_URI: 'mongodb://127.0.0.1:27091/vocab-guide?replicaSet=testset',
  JWT_ACCESS_SECRET: 'e2e-access', JWT_REFRESH_SECRET: 'e2e-refresh', TEACHER_INVITE_CODE: 'GV-DEV', CLIENT_ORIGIN: 'http://localhost:5191', AUTH_RATE_LIMIT: '100000',
}, '[server] http')
if (spawnSync(process.execPath, [vite, 'build', '--outDir', 'dist-e2e', '--emptyOutDir'], { cwd: root, stdio: 'ignore' }).status) process.exit(1)
await start('web', [vite, 'preview', '--outDir', 'dist-e2e', '--port', '5191', '--strictPort'], root, { VITE_API_PROXY_TARGET: 'http://localhost:4191' }, 'Local')
console.log('READY')
