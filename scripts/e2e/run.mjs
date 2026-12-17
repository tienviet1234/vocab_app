// npm run e2e [shotsDir] — starts its OWN MongoDB (in memory), API and Vite on
// separate ports, runs every browser scenario, then stops everything and checks
// the ports are really closed. Does not touch a dev setup running on the usual ports.
import { spawn, spawnSync } from 'node:child_process'
import net from 'node:net'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '../..')
const shots = path.resolve(process.argv[2] ?? path.join(root, 'e2e-shots'))
const PORTS = { mongo: 27091, api: 4191, web: 5191 }
const SCENARIOS = process.env.E2E_ONLY ? process.env.E2E_ONLY.split(',') : ['accounts', 'vocab', 'details', 'sorting', 'study', 'practice', 'points', 'yard', 'pictures', 'boxes', 'monitoring', 'homework', 'parents', 'records', 'tests', 'room', 'weekly', 'selfstudy', 'system', 'livecheck']
const logs = {}
const children = []
let stopping = false

function start(name, args, cwd, env, readyText) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, { cwd, env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0', ...env }, stdio: ['ignore', 'pipe', 'pipe'] })
    children.push({ name, child })
    let out = ''
    let ready = false
    const timer = setTimeout(() => reject(new Error(`${name} did not start in time:\n${out}`)), 120_000)
    const onData = (d) => {
      out = (out + d).slice(-20_000)
      logs[name] = out
      if (!ready && out.includes(readyText)) { ready = true; clearTimeout(timer); resolve(child) }
      // Errors after start-up are shown live — a dying API otherwise looks like a UI bug.
      if (ready && /error|exception/i.test(String(d))) process.stdout.write(`[${name}] ${d}`)
    }
    child.stdout.on('data', onData)
    child.stderr.on('data', onData)
    child.on('exit', (code) => {
      clearTimeout(timer)
      if (ready && !stopping) console.error(`\n✖ ${name} STOPPED during the run (code ${code}). Last output:\n${out.slice(-3000)}`)
      reject(new Error(`${name} exited early (${code}):\n${out}`))
    })
  })
}

const portOpen = (port) => new Promise((resolve) => {
  const s = net.connect(port, '127.0.0.1')
  s.once('connect', () => { s.destroy(); resolve(true) })
  s.once('error', () => resolve(false))
})

function stopAll() {
  stopping = true
  for (const { child } of children.reverse()) {
    if (child.exitCode !== null) continue
    // Windows: kill the whole tree (node → esbuild/mongod children), not just the parent.
    if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' })
    else child.kill('SIGTERM')
  }
}

let failed = 0
try {
  for (const [name, port] of Object.entries(PORTS)) {
    if (await portOpen(port)) throw new Error(`Port ${port} (${name}) is already in use — stop the old run first.`)
  }
  const tsx = path.join(root, 'server/node_modules/tsx/dist/cli.mjs')
  console.log('▶ starting MongoDB (in memory)…')
  await start('mongo', [tsx, 'src/scripts/devMongo.ts'], path.join(root, 'server'), { DEV_MONGO_PORT: String(PORTS.mongo) }, '[dev-mongo]')
  // The API runs the COMPILED server (node dist/server.js), exactly like production.
  console.log('▶ building + starting API…')
  if (spawnSync(process.execPath, [path.join(root, 'server/node_modules/typescript/bin/tsc'), '-p', 'tsconfig.json'], { cwd: path.join(root, 'server'), stdio: 'inherit' }).status !== 0) throw new Error('server build failed')
  await start('api', ['dist/server.js'], path.join(root, 'server'), {
    NODE_ENV: 'development', PORT: String(PORTS.api),
    MONGO_URI: `mongodb://127.0.0.1:${PORTS.mongo}/vocab-e2e?replicaSet=testset`,
    JWT_ACCESS_SECRET: 'e2e-access', JWT_REFRESH_SECRET: 'e2e-refresh', TEACHER_INVITE_CODE: 'GV-DEV',
    CLIENT_ORIGIN: `http://localhost:${PORTS.web}`,
    // Every scenario signs up and logs in from this one machine: past the real 300 / 15 min (never raised in production).
    AUTH_RATE_LIMIT: '5000',
  }, '[server] http')
  // Test the REAL production build (vite preview), not the dev server.
  console.log('▶ building web…')
  const vite = path.join(root, 'node_modules/vite/bin/vite.js')
  if (spawnSync(process.execPath, [vite, 'build', '--outDir', 'dist-e2e', '--emptyOutDir'], { cwd: root, stdio: 'ignore' }).status !== 0) throw new Error('vite build failed')
  console.log('▶ starting web (preview of the build)…')
  await start('web', [vite, 'preview', '--outDir', 'dist-e2e', '--port', String(PORTS.web), '--strictPort'], root,
    { VITE_API_PROXY_TARGET: `http://localhost:${PORTS.api}` }, 'Local')

  for (const name of SCENARIOS) {
    console.log(`\n━━ ${name} ━━`)
    const r = spawnSync(process.execPath, [path.join(root, `scripts/e2e/${name}.mjs`), path.join(shots, name)], {
      cwd: root, stdio: 'inherit', env: { ...process.env, E2E_BASE: `http://localhost:${PORTS.web}`, E2E_MONGO_URI: `mongodb://127.0.0.1:${PORTS.mongo}/vocab-e2e?replicaSet=testset` },
    })
    if (r.status !== 0) failed += 1
    // A server that died mid-run makes every later scenario fail for the wrong reason: stop here.
    if (!(await portOpen(PORTS.api))) {
      console.error(`
✖ API stopped listening after "${name}". Last API output:
${(logs.api ?? '').slice(-4000)}`)
      failed += 1
      break
    }
  }
} catch (err) {
  console.error(String(err))
  failed += 1
} finally {
  stopAll()
  await new Promise((r) => setTimeout(r, 1500))
  for (const [name, port] of Object.entries(PORTS)) {
    if (await portOpen(port)) { console.error(`✖ ${name} still listening on ${port}`); failed += 1 }
  }
}
console.log(failed ? `\n✖ ${failed} scenario(s)/step(s) failed. Screenshots: ${shots}` : `\n✔ All browser scenarios passed. Screenshots: ${shots}`)
process.exit(failed ? 1 : 0)
