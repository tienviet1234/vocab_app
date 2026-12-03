// One command before every push: lint → frontend test + build → server test + build.
// Any failing step stops here with a non-zero exit code.
import { spawnSync } from 'node:child_process'

const steps = [
  ['Shared server files import no packages (Vercel)', 'node', ['scripts/checkSharedImports.mjs'], '.'],
  ['Lint', 'npx', ['oxlint', 'src', 'server/src', '--deny-warnings'], '.'],
  ['Frontend tests', 'npx', ['vitest', 'run'], '.'],
  ['Frontend build', 'npm', ['run', 'build'], '.'],
  ['Server tests (incl. API integration)', 'npx', ['vitest', 'run'], 'server'],
  ['Server build', 'npm', ['run', 'build'], 'server'],
]

for (const [name, cmd, args, cwd] of steps) {
  console.log(`\n▶ ${name}`)
  const r = spawnSync(cmd, args, { cwd, stdio: 'inherit', shell: process.platform === 'win32' })
  if (r.status !== 0) {
    console.error(`\n✖ ${name} FAILED — do not push.`)
    process.exit(1)
  }
}
console.log('\n✔ All checks passed.')
