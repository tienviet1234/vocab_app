// The frontend imports a few pure rule files straight from server/src (one source of
// truth). Vercel installs ONLY the root packages, so any server file the frontend
// reaches — directly or through another server file — must import nothing but other
// relative files. (The LMS once broke on Vercel for 11 days this way while every
// local check passed, because server/node_modules exists on the dev machine.)
import fs from 'node:fs'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const importRe = /(?:import|export)\s[^'"]*?from\s*['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/g

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) walk(p, out)
    else if (/\.(ts|tsx)$/.test(e.name)) out.push(p)
  }
  return out
}
function resolveTs(from, spec) {
  const base = path.resolve(path.dirname(from), spec.replace(/\.js$/, ''))
  for (const c of [base, `${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts')]) {
    if (fs.existsSync(c) && fs.statSync(c).isFile()) return c
  }
  return null
}

const serverDir = path.join(root, 'server', 'src')
const queue = []
for (const f of walk(path.join(root, 'src'))) {
  for (const m of fs.readFileSync(f, 'utf8').matchAll(importRe)) {
    const spec = m[1] ?? m[2]
    if (!spec.startsWith('.')) continue
    const target = resolveTs(f, spec)
    if (target?.startsWith(serverDir)) queue.push(target)
  }
}

const seen = new Set()
const problems = []
while (queue.length) {
  const f = queue.pop()
  if (seen.has(f)) continue
  seen.add(f)
  for (const m of fs.readFileSync(f, 'utf8').matchAll(importRe)) {
    const spec = m[1] ?? m[2]
    if (!spec.startsWith('.')) { problems.push(`${path.relative(root, f)} imports package "${spec}"`); continue }
    const target = resolveTs(f, spec)
    if (target) queue.push(target)
  }
}

if (problems.length) {
  console.error('✖ Server files used by the frontend must not import packages (Vercel has no server/node_modules):')
  for (const p of problems) console.error(`  - ${p}`)
  process.exit(1)
}
console.log(`✔ ${seen.size} shared server file(s), no package imports.`)
