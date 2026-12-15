// Browser scenario for phase 4 (blind boxes). Run from vocab_app root:
//   node scripts/e2e/boxes.mjs <shotsDir>   (or: npm run e2e)
import { chromium } from 'playwright-core'
import path from 'node:path'
import fs from 'node:fs'
import { answerCurrent, speechStub } from './helpers.mjs'

const BASE = process.env.E2E_BASE ?? 'http://localhost:5174'
const shots = process.argv[2]
fs.mkdirSync(shots, { recursive: true })
const results = []
const check = (name, cond, detail = '') => { results.push({ name, ok: !!cond, detail }); console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`) }
const ok = (p) => p.then(() => true, () => false)

const browser = await chromium.launch({ channel: 'msedge', headless: true })
const consoleErrors = []
const pages = []
async function newPage(viewport = { width: 1280, height: 900 }) {
  const ctx = await browser.newContext({ viewport, locale: 'vi-VN' })
  await ctx.addInitScript(speechStub)
  const page = await ctx.newPage()
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()) })
  page.on('pageerror', (e) => consoleErrors.push(String(e)))
  page.on('dialog', (d) => d.accept())
  pages.push(page)
  return page
}
const stamp = Date.now().toString(36)
const WORDS = { sun: 'mặt trời', moon: 'mặt trăng', star: 'ngôi sao', cloud: 'đám mây' }

try {
  // ── Setup: a lesson day with 4 words, one student ───────────────────
  const t = await newPage()
  await t.goto(`${BASE}/register`)
  await t.getByLabel('Họ tên').fill('Cô Hà')
  await t.getByLabel('Email').fill(`ha.${stamp}@test.vn`)
  await t.getByLabel('Mật khẩu').fill('matkhau123')
  await t.getByLabel('Mã mời giáo viên').fill('GV-DEV')
  await t.getByRole('button', { name: 'Tạo tài khoản' }).click()
  await t.getByRole('button', { name: '+ Tạo lớp mới' }).first().click()
  await t.getByLabel('Tên lớp').fill('Lớp 1C')
  await t.getByRole('button', { name: 'Tạo lớp', exact: true }).click()
  await t.getByText('Lớp 1C').first().click()
  await t.getByRole('tab', { name: '📋 Dán nhiều từ' }).first().click()
  await t.locator('textarea').first().fill(Object.entries(WORDS).map(([w, m]) => `${w} - ${m}`).join('\n'))
  await t.getByRole('button', { name: 'Lưu 4 từ' }).click()
  await t.getByText('Đã lưu 4 từ.').waitFor()
  await t.getByRole('tab', { name: /Học sinh & mã lớp/ }).click()
  const code = (await t.getByTestId('join-code').textContent()).trim()

  const s = await newPage({ width: 390, height: 844 })
  await s.goto(`${BASE}/join?code=${code}`)
  await s.getByLabel('Họ tên của em').fill('Phạm Minh Châu')
  await s.getByLabel('Tên đăng nhập').fill(`chau.${stamp}`)
  await s.getByLabel('Mật khẩu', { exact: true }).fill('123456')
  await s.getByLabel('Nhập lại mật khẩu').fill('123456')
  await s.getByRole('button', { name: 'Tạo tài khoản và vào lớp' }).click()
  check('B1 home: no box yet, how to get one', await ok(s.getByText('Học xong một buổi để nhận hộp.').waitFor({ timeout: 5000 })))

  // ── Finish the day: one miss (it comes back), then all right ────────
  await s.getByText('Lớp 1C').last().click()
  await s.getByRole('button', { name: '▶ Học 4 từ của ngày này' }).click()
  await answerCurrent(s, false, WORDS)
  await s.getByRole('button', { name: 'Tiếp →' }).click()
  for (let i = 0; i < 4; i++) {
    await answerCurrent(s, true, WORDS)
    await s.getByRole('button', { name: 'Tiếp →' }).click()
  }
  await s.getByText('Xong buổi học!').waitFor({ timeout: 5000 })
  check('B2 end of session offers the box once everything is saved', await ok(s.getByText('🎁 Em có 1 hộp chưa bóc!').waitFor({ timeout: 10000 })))
  await s.screenshot({ path: path.join(shots, 'B2_finished_box.png'), fullPage: true })

  // ── Boxes page ──────────────────────────────────────────────────────
  await s.getByText('Bóc ngay →').click()
  await s.getByRole('heading', { name: '🎁 Hộp mù' }).waitFor()
  check('B3 one unopened box', await s.getByRole('heading', { name: 'Hộp chưa bóc (1)' }).isVisible())
  check('B4 streak shows 1 day studied today', await s.getByText('🔥 Chuỗi 1 ngày học liền').isVisible() && await s.getByText('Còn 2 ngày nữa là có hộp hiếm.').isVisible())
  check('B5 collection 0/17, all silhouettes', await s.getByText('0/17 linh vật').isVisible() && (await s.getByTestId('missing-mascot').count()) === 17)
  check('B6 odds published', await s.getByRole('cell', { name: '75%' }).isVisible())
  await s.screenshot({ path: path.join(shots, 'B6_boxes_page.png'), fullPage: true })

  await s.getByRole('button', { name: 'Bóc hộp thường' }).click()
  await s.getByRole('dialog', { name: 'Bóc hộp' }).waitFor()
  await s.getByRole('button', { name: '✨ Bóc hộp!' }).dblclick()
  const name = await s.getByTestId('revealed-name').textContent({ timeout: 10000 })
  check('O1 reveal shows a new mascot', await s.getByText('🎉 Linh vật mới!').isVisible(), name)
  await s.screenshot({ path: path.join(shots, 'O1_reveal.png') })
  await s.getByRole('button', { name: 'Tuyệt!' }).click()
  await s.getByText('1/17 linh vật').waitFor({ timeout: 5000 })
  check('O2 collection 1/17 (double tap opened only one box), box gone', (await s.getByTestId('owned-mascot').count()) === 1 && await s.getByText('Chưa có hộp nào.').isVisible())
  await s.reload()
  check('O3 still there after reload', await ok(s.getByText('1/17 linh vật').waitFor({ timeout: 5000 })))
  check('O4 owned mascot shows its name in the collection', await s.getByTestId('owned-mascot').getByText(name, { exact: true }).isVisible())

  // ── Studying again the same day pays nothing more ───────────────────
  await s.goto(`${BASE}/app`)
  await s.getByText('Lớp 1C').last().click()
  await s.getByRole('button', { name: '▶ Học 4 từ của ngày này' }).click()
  for (let i = 0; i < 4; i++) {
    await answerCurrent(s, true, WORDS)
    await s.getByRole('button', { name: 'Tiếp →' }).click()
  }
  await s.getByText('✓ Đã lưu hết kết quả').waitFor({ timeout: 10000 })
  await s.waitForTimeout(800)
  check('R1 same lesson day never pays twice', (await s.getByText(/hộp chưa bóc!/).count()) === 0)

  // ── Home card, header link, mobile, teacher blocked ─────────────────
  await s.goto(`${BASE}/app`)
  check('H1 home card shows streak and collection', await ok(s.getByText('Chuỗi 1 ngày · 1 linh vật').waitFor({ timeout: 5000 })))
  await s.getByRole('link', { name: 'Hộp mù', exact: true }).first().click()
  await s.getByRole('heading', { name: '🎁 Hộp mù' }).waitFor()
  check('M1 boxes page has no horizontal scroll at 390px', !(await s.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)))
  await t.goto(`${BASE}/app/boxes`)
  check('T1 teacher is sent away from the boxes page', await ok(t.getByText('Chào Cô Hà!').waitFor({ timeout: 5000 })))
} catch (err) {
  check('SCENARIO CRASHED', false, String(err).split('\n').slice(0, 3).join(' '))
  for (const [i, p] of pages.entries()) await p.screenshot({ path: path.join(shots, `CRASH_${i}.png`), fullPage: true }).catch(() => {})
} finally {
  const real = consoleErrors.filter((e) => !/status of 40[134]/.test(e))
  check('Z1 no console errors', real.length === 0, real.slice(0, 3).join(' | '))
  await browser.close()
  const failed = results.filter((r) => !r.ok)
  console.log(`\n${results.length - failed.length}/${results.length} passed`)
  process.exit(failed.length ? 1 : 0)
}
