// Whole-system browser scenario: every role, and the features talking to each other.
// Cô Hằng (class teacher) · Cô Bích (another class) · An, Bình (students of the class)
// · Chi (another class) · a visitor not signed in. Chain: words → study → ⭐ → box →
// homework → board → leaderboard → remove a student → new join code → re-join →
// close / reopen the class. Nobody may see what is not theirs, and nothing earned is lost.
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
  await ctx.addInitScript(speechStub, { voices: false })
  const page = await ctx.newPage()
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()) })
  page.on('pageerror', (e) => consoleErrors.push(String(e)))
  page.on('dialog', (d) => d.accept())
  pages.push(page)
  return page
}
const stamp = Date.now().toString(36)
const WORDS = { apple: 'quả táo', cat: 'con mèo', dog: 'con chó', book: 'quyển sách' }
const CLASS = 'Lớp Liên Thông'

async function teacher(name, email, className) {
  const t = await newPage()
  await t.goto(`${BASE}/register`)
  await t.getByLabel('Họ tên').fill(name)
  await t.getByLabel('Email').fill(email)
  await t.getByLabel('Mật khẩu').fill('matkhau123')
  await t.getByLabel('Mã mời giáo viên').fill('GV-DEV')
  await t.getByRole('button', { name: 'Tạo tài khoản' }).click()
  await t.getByRole('button', { name: '+ Tạo lớp mới' }).first().click()
  await t.getByLabel('Tên lớp').fill(className)
  await t.getByRole('button', { name: 'Tạo lớp', exact: true }).click()
  await t.getByText(className).first().click()
  await t.waitForURL(/\/app\/classes\/[a-f0-9]{24}$/, { timeout: 15_000 })
  return t
}
async function codeOf(t) {
  await t.getByRole('tab', { name: /Học sinh & mã lớp/ }).click()
  return (await t.getByTestId('join-code').textContent()).trim()
}
async function joinAs(code, name, username, className, viewport) {
  const s = await newPage(viewport)
  await s.goto(`${BASE}/join?code=${code}`)
  await s.getByLabel('Họ tên của em').fill(name)
  await s.getByLabel('Tên đăng nhập').fill(username)
  await s.getByLabel('Mật khẩu', { exact: true }).fill('123456')
  await s.getByLabel('Nhập lại mật khẩu').fill('123456')
  await s.getByRole('button', { name: 'Tạo tài khoản và vào lớp' }).click()
  await s.getByText(className).first().waitFor({ timeout: 15_000 })
  return s
}
async function openClass(s) {
  for (let i = 0; i < 3; i++) {
    await s.getByText(CLASS).last().click()
    if (await ok(s.waitForURL(/\/app\/classes\/[a-f0-9]{24}$/, { timeout: 5000 }))) break
  }
}
/** "Tổng của em: N ⭐" on the student's home. */
async function totalStars(s) {
  await s.goto(`${BASE}/app`)
  const goal = s.getByTestId('daily-goal')
  await goal.getByText(/Tổng của em:/).waitFor({ timeout: 15_000 })
  const m = /Tổng của em:\s*([\d.]+)/.exec(await goal.getByText(/Tổng của em:/).textContent())
  return Number(m[1].replace(/\./g, ''))
}
/** Nothing of class A is on this page. */
const leaks = async (p) => {
  const text = await p.locator('body').innerText()
  return ['quả táo', 'con mèo', 'Lê Minh An', 'Trần Thanh Bình', 'Đặt 2 câu với từ mới'].filter((x) => text.includes(x))
}

try {
  // ── Setup ──────────────────────────────────────────────────────────────
  const t = await teacher('Cô Hằng', `hang.${stamp}@test.vn`, CLASS)
  const classUrl = t.url()
  const classId = classUrl.split('/').pop()
  await t.getByRole('tab', { name: '📋 Dán nhiều từ' }).first().click()
  await t.locator('textarea').first().fill(Object.entries(WORDS).map(([w, m]) => `${w} - ${m}`).join('\n'))
  await t.getByRole('button', { name: 'Lưu 4 từ' }).click()
  await t.getByText('Đã lưu 4 từ.').waitFor({ timeout: 15_000 })
  await t.getByRole('tab', { name: '📝 Bài tập' }).click()
  await t.getByRole('radio', { name: /Viết câu trong app/ }).click()
  await t.getByLabel('Đề bài').fill('Đặt 2 câu với từ mới của buổi.')
  await t.getByRole('button', { name: '📝 Giao bài' }).click()
  await t.getByText(/Đã giao "Viết câu trong app"/).waitFor({ timeout: 10_000 })
  const code = await codeOf(t)
  const an = await joinAs(code, 'Lê Minh An', `an.${stamp}`, CLASS, { width: 390, height: 844 })
  const binh = await joinAs(code, 'Trần Thanh Bình', `binh.${stamp}`, CLASS)
  const tb = await teacher('Cô Bích', `bich.${stamp}@test.vn`, 'Lớp Bên Cạnh')
  const chi = await joinAs(await codeOf(tb), 'Đỗ Mai Chi', `chi.${stamp}`, 'Lớp Bên Cạnh')

  await openClass(binh)
  const bSection = binh.getByTestId('class-homework')
  await bSection.waitFor({ timeout: 15_000 })
  const hwHref = await bSection.getByRole('link').filter({ hasText: 'Viết bài' }).getAttribute('href')
  check('S1 setup: 2 teachers, 3 students, words + homework given', /\/homework\/[a-f0-9]{24}$/.test(hwHref ?? ''), hwHref)

  // ── R. Nobody sees what is not theirs (by typing the address) ─────────
  await tb.goto(classUrl)
  await tb.waitForTimeout(1500)
  check('R1 another teacher opening class A by its address: refused, nothing shown', (await leaks(tb)).length === 0
    && !(await tb.getByTestId('join-code').count()), (await leaks(tb)).join(','))
  await chi.goto(classUrl)
  await chi.waitForTimeout(1500)
  check('R2 a student of another class: no words, no classmates', (await leaks(chi)).length === 0, (await leaks(chi)).join(','))
  await chi.goto(`${BASE}${hwHref}`)
  await chi.waitForTimeout(1500)
  check('R3 …nor the homework, nor a way to hand it in', (await leaks(chi)).length === 0 && !(await chi.getByRole('button', { name: /Nộp bài/ }).count()))
  await chi.goto(`${classUrl}/leaderboard`)
  await chi.waitForTimeout(1500)
  check('R4 …nor the class leaderboard', (await leaks(chi)).length === 0)
  const visitor = await newPage()
  await visitor.goto(classUrl)
  check('R5 not signed in: sent to the sign-in page', await ok(visitor.waitForURL(/\/login/, { timeout: 10_000 })) && (await leaks(visitor)).length === 0)
  await an.goto(`${classUrl}/homework-board`).catch(() => {})
  await an.goto(classUrl)
  await an.waitForTimeout(1000)
  check('R6 a student of the class sees no teacher tools (code, reset, remove, board)', !(await an.getByTestId('join-code').count())
    && !(await an.getByRole('button', { name: /Đặt lại mật khẩu|Xóa khỏi lớp|Giao bài/ }).count()))
  await tb.screenshot({ path: path.join(shots, 'R_other_teacher.png'), fullPage: true })

  // ── F. The chain ──────────────────────────────────────────────────────
  await an.goto(`${BASE}/app`)
  await openClass(an)
  await an.getByRole('button', { name: /Học 4 từ của ngày này/ }).click()
  for (let i = 0; i < 16; i++) {
    if (await an.getByRole('heading', { name: 'Xong buổi học!' }).isVisible()) break
    await answerCurrent(an, true, WORDS)
    await an.getByRole('button', { name: 'Tiếp →' }).click()
  }
  await an.getByRole('heading', { name: 'Xong buổi học!' }).waitFor({ timeout: 15_000 })
  check('F1 study → a box for the finished day', await ok(an.getByText('🎁 Em có 1 hộp chưa bóc!').waitFor({ timeout: 15_000 })))
  const anStars = await totalStars(an)
  check('F2 study → ⭐ on the home page', anStars > 0, `${anStars} ⭐`)

  await binh.goto(`${BASE}${hwHref}`)
  await binh.getByLabel('Bài của em').fill('I have a cat.\nThe apple is red.')
  await binh.getByRole('button', { name: '📤 Nộp bài' }).click()
  await binh.getByText(/Đã nộp! Cô chấm xong/).waitFor({ timeout: 10_000 })
  check('F3 homework on time → a box straight away', await ok(binh.getByTestId('hw-box').waitFor({ timeout: 10_000 })))
  const binhStars = await totalStars(binh)
  check('F4 homework on time → +20 ⭐', binhStars >= 20, `${binhStars} ⭐`)

  await t.goto(classUrl)
  await t.getByRole('tab', { name: '📝 Bài tập' }).click()
  const board = t.getByTestId('homework-board')
  await board.waitFor({ timeout: 15_000 })
  check('F5 the teacher\'s board: Bình waiting to be graded, An not yet', /Chờ chấm/.test(await board.locator('tbody tr').filter({ hasText: 'Trần Thanh Bình' }).textContent())
    && /⬜/.test(await board.locator('tbody tr').filter({ hasText: 'Lê Minh An' }).textContent()))
  await t.goto(`${classUrl}/leaderboard`)
  await t.getByRole('heading', { name: '🏆 Bảng thi đua' }).waitFor({ timeout: 15_000 })
  check('F6 the leaderboard has both, with their ⭐', await t.getByText('Lê Minh An').first().isVisible() && await t.getByText('Trần Thanh Bình').first().isVisible())

  // Remove Bình.
  await t.goto(classUrl)
  await codeOf(t)
  const binhRow = t.locator('li').filter({ hasText: `@binh.${stamp}` })
  await binhRow.getByRole('button', { name: 'Xóa khỏi lớp' }).click()
  check('F7 teacher removes Bình: gone from the list', await ok(binhRow.waitFor({ state: 'detached', timeout: 10_000 })))
  await t.getByRole('tab', { name: '📝 Bài tập' }).click()
  await board.waitFor({ timeout: 15_000 })
  check('F8 …and from the homework board', !(await board.getByText('Trần Thanh Bình').count()))
  await t.goto(`${classUrl}/leaderboard`)
  await t.getByText('Lê Minh An').first().waitFor({ timeout: 15_000 })
  check('F9 …and from the leaderboard', !(await t.getByText('Trần Thanh Bình').count()))
  const after = await totalStars(binh)
  check('F10 Bình keeps EVERY ⭐ — the homework bonus of the class he left too', after === binhStars, `${binhStars} → ${after}`)
  check('F11 Bình\'s home no longer lists the class', !(await binh.getByText(CLASS).count()))
  await binh.goto(`${BASE}/app/boxes`)
  check('F12 Bình keeps his homework box', await ok(binh.getByText(/Xong bài tập/).first().waitFor({ timeout: 15_000 })))
  await binh.goto(classUrl)
  await binh.waitForTimeout(1500)
  check('F13 Bình opening the old class address: refused, nothing of the class', (await leaks(binh)).filter((x) => x !== 'Trần Thanh Bình').length === 0)
  check('F13b …with what to do next and a way back (not a dead end)', await binh.getByTestId('page-error').getByText(/hỏi cô mã lớp/).isVisible())
  await binh.screenshot({ path: path.join(shots, 'F_removed.png'), fullPage: true })
  await binh.getByRole('link', { name: '← Về trang chính' }).click()
  check('F13c "← Về trang chính" leads home', await ok(binh.getByLabel('Vào thêm lớp khác').waitFor({ timeout: 10_000 })))

  // New join code; Bình comes back.
  await t.goto(classUrl)
  await codeOf(t)
  await t.getByRole('button', { name: 'Đổi mã' }).click()
  await t.waitForFunction((old) => document.querySelector('[data-testid="join-code"]')?.textContent?.trim() !== old, code, { timeout: 10_000 })
  const code2 = (await t.getByTestId('join-code').textContent()).trim()
  await visitor.goto(`${BASE}/join?code=${code}`)
  check('F14 the old join link stops working', await ok(visitor.getByText('Mã lớp không đúng hoặc lớp đã đóng.').waitFor({ timeout: 10_000 })))
  await binh.goto(`${BASE}/app`)
  await binh.getByLabel('Vào thêm lớp khác').fill(code2)
  await binh.getByRole('button', { name: 'Vào lớp', exact: true }).click()
  check('F15 Bình joins again with the new code', await ok(binh.getByText(`Đã vào lớp ${CLASS}!`).waitFor({ timeout: 10_000 })))
  await t.getByRole('tab', { name: '📝 Bài tập' }).click()
  await board.waitFor({ timeout: 15_000 })
  check('F16 his hand-in is back on the board (nothing was deleted)', /Chờ chấm/.test(await board.locator('tbody tr').filter({ hasText: 'Trần Thanh Bình' }).textContent()))
  check('F17 and his ⭐ did not change by leaving and coming back', await totalStars(binh) === binhStars)

  // Close the class.
  await t.goto(classUrl)
  await t.getByRole('button', { name: 'Đóng lớp' }).click()
  await t.getByRole('button', { name: 'Mở lại lớp' }).waitFor({ timeout: 10_000 })
  await visitor.goto(`${BASE}/join?code=${code2}`)
  check('F18 closed class: nobody new can join', await ok(visitor.getByText('Mã lớp không đúng hoặc lớp đã đóng.').waitFor({ timeout: 10_000 })))
  await an.goto(`${BASE}/app`)
  await openClass(an)
  check('F19 …but An still opens it, studies and sees the homework', await ok(an.getByRole('button', { name: /Học .* từ|Ôn/ }).first().waitFor({ timeout: 15_000 }))
    && await ok(an.getByTestId('class-homework').waitFor({ timeout: 15_000 })))
  await t.getByRole('button', { name: 'Mở lại lớp' }).click()
  await t.getByRole('button', { name: 'Đóng lớp' }).waitFor({ timeout: 10_000 })
  await visitor.goto(`${BASE}/join?code=${code2}`)
  check('F20 reopened: the code works again', await ok(visitor.getByText('Em sắp vào lớp').waitFor({ timeout: 10_000 })))
  await an.screenshot({ path: path.join(shots, 'F_closed_class_student.png'), fullPage: true })
} catch (err) {
  check('SCENARIO CRASHED', false, String(err).split('\n').slice(0, 3).join(' '))
  for (const [i, p] of pages.entries()) await p.screenshot({ path: path.join(shots, `CRASH_${i}.png`), fullPage: true }).catch(() => {})
}
// Refused calls asked for on purpose (other class, removed student) show up as "Failed to load resource".
const relevant = consoleErrors.filter((e) => !/Failed to load resource/.test(e))
check('Z1 no console errors', relevant.length === 0, relevant.slice(0, 3).join(' | '))
await browser.close()
const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} passed`)
process.exit(failed.length ? 1 : 0)
