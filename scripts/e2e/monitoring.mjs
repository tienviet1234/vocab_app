// Browser scenario for phase 5 (teacher monitoring). Run with: npm run e2e
// (or E2E_ONLY=monitoring npm run e2e). Three students: A finishes, B gets
// everything wrong, C never studies — then every number on the teacher screen is checked.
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
const WORDS = { red: 'màu đỏ', blue: 'màu xanh dương', green: 'màu xanh lá' }

async function joinAs(code, name, username) {
  const p = await newPage({ width: 390, height: 844 })
  await p.goto(`${BASE}/join?code=${code}`)
  await p.getByLabel('Họ tên của em').fill(name)
  await p.getByLabel('Tên đăng nhập').fill(username)
  await p.getByLabel('Mật khẩu', { exact: true }).fill('123456')
  await p.getByLabel('Nhập lại mật khẩu').fill('123456')
  await p.getByRole('button', { name: 'Tạo tài khoản và vào lớp' }).click()
  await p.getByText(`Chào ${name}!`).waitFor({ timeout: 15000 })
  return p
}

async function studyDay(p, right, answers) {
  await p.getByText('Lớp 2A').last().click()
  await p.getByRole('button', { name: '▶ Học 3 từ của ngày này' }).click()
  for (let i = 0; i < answers; i++) {
    await answerCurrent(p, right, WORDS)
    await p.getByRole('button', { name: 'Tiếp →' }).click()
  }
  await p.getByText('Xong buổi học!').waitFor({ timeout: 15000 })
  await p.getByText('✓ Đã lưu hết kết quả').waitFor({ timeout: 15000 })
}

try {
  const t = await newPage()
  await t.goto(`${BASE}/register`)
  await t.getByLabel('Họ tên').fill('Cô Mai')
  await t.getByLabel('Email').fill(`mai.${stamp}@test.vn`)
  await t.getByLabel('Mật khẩu').fill('matkhau123')
  await t.getByLabel('Mã mời giáo viên').fill('GV-DEV')
  await t.getByRole('button', { name: 'Tạo tài khoản' }).click()
  await t.getByRole('button', { name: '+ Tạo lớp mới' }).first().click()
  await t.getByLabel('Tên lớp').fill('Lớp 2A')
  await t.getByRole('button', { name: 'Tạo lớp', exact: true }).click()
  await t.getByText('Lớp 2A').first().click()
  await t.getByRole('tab', { name: '📋 Dán nhiều từ' }).first().click()
  await t.locator('textarea').first().fill(Object.entries(WORDS).map(([w, m]) => `${w} - ${m}`).join('\n'))
  await t.getByRole('button', { name: 'Lưu 3 từ' }).click()
  await t.getByText('Đã lưu 3 từ.').waitFor()

  // Empty class first: the tab explains instead of showing an empty table.
  await t.getByRole('tab', { name: '📊 Theo dõi' }).click()
  check('E1 no students yet: explains how to add them', await ok(t.getByText('Lớp chưa có học sinh.').waitFor({ timeout: 10000 })))

  await t.getByRole('tab', { name: /Học sinh & mã lớp/ }).click()
  const code = (await t.getByTestId('join-code').textContent()).trim()

  const a = await joinAs(code, 'An Nhiên', `an.${stamp}`)
  const b = await joinAs(code, 'Bảo Long', `bao.${stamp}`)
  await joinAs(code, 'Chí Thanh', `chi.${stamp}`)

  await studyDay(a, true, 3)   // 3 new words, all right first time
  await studyDay(b, false, 6)  // all wrong, then all wrong again on the retry round

  // ── Teacher monitoring ──────────────────────────────────────────────
  await t.goto(`${BASE}/app`)
  await t.getByText('Lớp 2A').first().click()
  await t.getByRole('tab', { name: '📊 Theo dõi' }).click()
  await t.getByTestId('monitoring-grid').waitFor({ timeout: 15000 })
  const stat = async (label) => (await t.locator('div.rounded-3xl', { hasText: label }).locator('.text-3xl').first().textContent()).trim()
  check('M1 studied today 2/3', (await stat('Đã học hôm nay')) === '2/3')
  check('M2 class accuracy = 3 right of 9 answers = 33%', (await stat('Độ đúng (14 ngày)')) === '33%', await stat('Độ đúng (14 ngày)'))
  check('M3 one student to nudge', (await stat('Cần nhắc')) === '1')
  check('M4 nudge list names Chí Thanh, never studied', (await t.getByTestId('nudge-list').textContent()).includes('Chí Thanh · Chưa học lần nào'))

  const rowOf = (name) => t.getByTestId('monitoring-row').filter({ hasText: name })
  const cell = (name) => rowOf(name).locator('td[data-status]').first()
  check('M5 An: day done 3/3, accuracy 100%',
    (await cell('An Nhiên').getAttribute('data-status')) === 'done' && (await cell('An Nhiên').textContent()).trim() === '3/3' && (await rowOf('An Nhiên').textContent()).includes('100%'))
  check('M6 Bảo: started, nothing right (0/3, partial), 0%',
    (await cell('Bảo Long').getAttribute('data-status')) === 'partial' && (await cell('Bảo Long').textContent()).trim() === '0/3' && (await rowOf('Bảo Long').textContent()).includes('0%'))
  check('M7 Chí: untouched (none), "Chưa học lần nào"',
    (await cell('Chí Thanh').getAttribute('data-status')) === 'none' && (await rowOf('Chí Thanh').textContent()).includes('Chưa học lần nào'))
  const hard = t.getByTestId('hard-words')
  check('M8 hard words: all 3 words, 2 wrong of 3 answers, 1 student', (await hard.locator('tbody tr').count()) === 3 && (await hard.textContent()).includes('2/3 (67%)'))
  await t.screenshot({ path: path.join(shots, 'M_teacher_monitoring.png'), fullPage: true })

  await t.getByRole('radio', { name: '7 ngày' }).click()
  check('M9 switching to 7 days still lists 3 students', await ok(t.getByText('Độ đúng (7 ngày)').waitFor({ timeout: 10000 })) && (await t.getByTestId('monitoring-row').count()) === 3)

  // ── Phone width: the page itself must not scroll sideways (the table scrolls inside) ─
  await t.setViewportSize({ width: 390, height: 844 })
  check('P1 teacher monitoring has no page-level horizontal scroll at 390px', !(await t.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)))
  await t.screenshot({ path: path.join(shots, 'P1_monitoring_mobile.png'), fullPage: true })

  // ── Students never see it ───────────────────────────────────────────
  await a.goto(`${t.url().split('?')[0]}?tab=monitoring`)
  await a.getByRole('heading', { name: /Từ cô dạy/ }).waitFor({ timeout: 15000 })
  check('S1 a student on ?tab=monitoring gets the student page, no class data', (await a.getByTestId('monitoring-grid').count()) === 0 && (await a.getByText('Bảo Long').count()) === 0)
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
