// Browser scenario for phase 3 (study + spaced repetition). Run from vocab_app root:
//   node scripts/e2e/study.mjs <shotsDir>   (dev servers running: mongo, api, vite)
import { chromium } from 'playwright-core'
import path from 'node:path'
import fs from 'node:fs'

const BASE = 'http://localhost:5174'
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
  const page = await ctx.newPage()
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()) })
  page.on('pageerror', (e) => consoleErrors.push(String(e)))
  page.on('dialog', (d) => d.accept())
  pages.push({ ctx, page })
  return page
}
const stamp = Date.now().toString(36)
const WORDS = { apple: 'quả táo', banana: 'quả chuối', cherry: 'quả anh đào', grape: 'quả nho', lemon: 'quả chanh' }
const meaningToWord = Object.fromEntries(Object.entries(WORDS).map(([w, m]) => [m, w]))

/**
 * Answer whatever question is on screen. `right` decides correct/incorrect.
 * Returns the kind of question answered.
 */
async function answerCurrent(p, right) {
  const card = p.getByRole('button', { name: 'Em nhớ rồi, kiểm tra thôi →' })
  if (await card.isVisible()) await card.click()
  const prompt = (await p.locator('.text-4xl').first().textContent()).trim()
  if (await p.getByLabel('Gõ từ tiếng Anh').isVisible()) {
    const word = meaningToWord[prompt] ?? prompt
    await p.getByLabel('Gõ từ tiếng Anh').fill(right ? `  ${word.toUpperCase()} ` : 'zzz')
    await p.getByRole('button', { name: 'Kiểm tra' }).click()
    return 'typing'
  }
  if (await p.getByRole('button', { name: '😊 Em nhớ' }).isVisible()) {
    await p.getByRole('button', { name: right ? '😊 Em nhớ' : '😕 Chưa nhớ' }).click()
    return 'selfGrade'
  }
  const label = (await p.locator('.font-extrabold', { hasText: /Từ nào có nghĩa là|Nghĩa của từ/ }).first().textContent()).trim()
  const options = p.locator('button:has(span.rounded-lg)')
  const texts = (await options.allTextContents()).map((t) => t.slice(1).trim())
  const correct = label.startsWith('Từ nào') ? meaningToWord[prompt] : WORDS[prompt]
  const pick = right ? correct : texts.find((t) => t !== correct)
  await options.nth(texts.indexOf(pick)).click()
  return label.startsWith('Từ nào') ? 'meaningToWord' : 'wordToMeaning'
}

try {
  // ── Setup: teacher + 5 class words today, 1 notebook word for the student ─
  const t = await newPage()
  await t.goto(`${BASE}/register`)
  await t.getByLabel('Họ tên').fill('Cô Lan')
  await t.getByLabel('Email').fill(`lan.${stamp}@test.vn`)
  await t.getByLabel('Mật khẩu').fill('matkhau123')
  await t.getByLabel('Mã mời giáo viên').fill('GV-DEV')
  await t.getByRole('button', { name: 'Tạo tài khoản' }).click()
  await t.getByRole('button', { name: '+ Tạo lớp mới' }).first().click()
  await t.getByLabel('Tên lớp').fill('Lớp 2B')
  await t.getByRole('button', { name: 'Tạo lớp', exact: true }).click()
  await t.getByText('Lớp 2B').first().click()
  await t.getByRole('tab', { name: '📋 Dán nhiều từ' }).first().click()
  await t.locator('textarea').first().fill(Object.entries(WORDS).map(([w, m]) => `${w} - ${m}`).join('\n'))
  await t.getByRole('button', { name: 'Lưu 5 từ' }).click()
  await t.getByText('Đã lưu 5 từ.').waitFor()
  await t.getByRole('tab', { name: /Học sinh & mã lớp/ }).click()
  const code = (await t.getByTestId('join-code').textContent()).trim()

  const s = await newPage({ width: 390, height: 844 })
  await s.goto(`${BASE}/join?code=${code}`)
  await s.getByLabel('Họ tên của em').fill('Lê Gia Hân')
  await s.getByLabel('Tên đăng nhập').fill(`han.${stamp}`)
  await s.getByLabel('Mật khẩu', { exact: true }).fill('123456')
  await s.getByLabel('Nhập lại mật khẩu').fill('123456')
  await s.getByRole('button', { name: 'Tạo tài khoản và vào lớp' }).click()
  check('H1 home card shows words to review today', await ok(s.getByText('🎯 6 từ cần ôn hôm nay →').or(s.getByText('🎯 5 từ cần ôn hôm nay →')).waitFor({ timeout: 5000 })))
  await s.getByText('Lớp 2B').last().click()

  // Notebook word with no meaning → self-graded question
  await s.getByRole('radio', { name: /Dò bài em chưa thuộc/ }).click()
  await s.getByLabel('Từ tiếng Anh').fill('borrow')
  await s.getByRole('button', { name: 'Thêm', exact: true }).click()
  await s.getByText('Đã lưu 1 từ.').waitFor()
  check('C1 review card counts 6 new words', await ok(s.getByText('0 từ đến hạn ôn, 6 từ mới.').waitFor({ timeout: 5000 })))
  check('C2 words show status "Mới"', (await s.getByText('⚪ Mới', { exact: true }).count()) >= 6)

  // ── Study the day: first word wrong, the rest right ─────────────────
  await s.getByRole('button', { name: '▶ Học 6 từ của ngày này' }).click()
  check('S1 new word shows its flashcard first', await ok(s.getByText('✨ Từ mới').waitFor({ timeout: 5000 })))
  await s.screenshot({ path: path.join(shots, 'S1_flashcard.png') })
  const kinds = []
  kinds.push(await answerCurrent(s, false))
  check('S2 wrong answer: red feedback + "comes back at the end"', await s.getByText('Từ này sẽ quay lại cuối buổi.').isVisible())
  await s.waitForTimeout(500)
  check('S2b online: no "waiting to save" banner flashing after each answer', (await s.getByText(/đang chờ lưu/).count()) === 0)
  await s.screenshot({ path: path.join(shots, 'S2_wrong.png') })
  await s.keyboard.press('Enter')
  for (let i = 0; i < 5; i++) {
    kinds.push(await answerCurrent(s, true))
    await s.getByText('Đúng rồi! 🎉').waitFor()
    await s.getByRole('button', { name: 'Tiếp →' }).click()
  }
  check('S3 the wrong word comes back with its card', await ok(s.getByText('Xem lại từ này nhé').waitFor({ timeout: 5000 })))
  await answerCurrent(s, true)
  await s.getByRole('button', { name: 'Tiếp →' }).click()
  await s.getByText('Xong buổi học!').waitFor({ timeout: 5000 })
  check('S4 score counts first answers only: 5/6', await s.getByText('5/6').isVisible())
  check('S5 results confirmed saved by the server', await ok(s.getByText('✓ Đã lưu hết kết quả').waitFor({ timeout: 10000 })))
  check('S6 question kinds used', kinds.includes('selfGrade') && kinds.some((k) => k !== 'selfGrade'), kinds.join(','))
  await s.screenshot({ path: path.join(shots, 'S6_finished.png') })

  // ── After the session ───────────────────────────────────────────────
  await s.getByRole('button', { name: 'Về lớp' }).click()
  check('P1 all 6 words now "Đang học"', await ok(s.getByText(/🟡 Đang học 6 ·/).waitFor({ timeout: 5000 })))
  check('P2 nothing due again today', await s.getByText('Em đã ôn xong hôm nay! 🎉').isVisible())

  // ── Offline: answers wait on the device, then reach the server ──────
  const sctx = pages.find((x) => x.page === s).ctx
  await s.getByRole('button', { name: '▶ Học 6 từ của ngày này' }).click()
  await s.getByRole('button', { name: /Thoát/ }).waitFor()
  await sctx.setOffline(true)
  await answerCurrent(s, true)
  check('O1 offline: answer kept on the device, shown as waiting', await ok(s.getByText(/1 câu đang chờ lưu/).waitFor({ timeout: 5000 })))
  const stored = await s.evaluate(() => JSON.parse(localStorage.getItem('vocab:pendingReviews') ?? '[]').length)
  check('O2 waiting answer stored in localStorage (survives reload)', stored === 1, `stored=${stored}`)
  await sctx.setOffline(false)
  await s.reload()
  await s.getByRole('button', { name: /Thoát/ }).waitFor({ timeout: 10000 })
  await s.waitForFunction(() => JSON.parse(localStorage.getItem('vocab:pendingReviews') ?? '[]').length === 0, null, { timeout: 15000 })
  check('O3 back online after reload: answer sent, queue empty', true)

  // ── Teacher cannot open the study page ──────────────────────────────
  await t.goto(`${s.url().split('?')[0]}`)
  check('T1 teacher is sent away from the study page', await ok(t.getByText('Chào Cô Lan!').waitFor({ timeout: 5000 })))

  // ── Read-only teacher words in the notebook ─────────────────────────
  await t.goto(`${BASE}/app`)
  await t.getByText('Lớp 2B').first().click()
  const tn = t.locator('div.rounded-3xl', { has: t.getByRole('heading', { name: /Sổ từ của học sinh/ }) })
  await tn.getByLabel('Học sinh', { exact: true }).selectOption({ label: 'Lê Gia Hân' })
  await tn.getByLabel('Từ tiếng Anh').fill('elephant')
  await tn.getByRole('button', { name: 'Thêm', exact: true }).click()
  await tn.getByText('Đã lưu 1 từ.').waitFor()
  await s.goto(`${BASE}/app`)
  await s.getByText('Lớp 2B').last().click()
  await s.getByText('elephant').waitFor({ timeout: 5000 })
  check('R1 teacher-added word marked "Cô ghi" with no edit/delete for the student',
    (await s.getByText('Cô ghi', { exact: true }).count()) === 1 && (await s.getByRole('button', { name: 'Xóa elephant' }).count()) === 0 && (await s.getByRole('button', { name: 'Xóa borrow' }).count()) === 1)

  const overflow = await s.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
  check('M1 no horizontal scroll at 390px', !overflow)
  await s.screenshot({ path: path.join(shots, 'M1_class_mobile.png'), fullPage: true })
} catch (err) {
  check('SCENARIO CRASHED', false, String(err).split('\n').slice(0, 3).join(' '))
  for (const [i, { page }] of pages.entries()) await page.screenshot({ path: path.join(shots, `CRASH_${i}.png`), fullPage: true }).catch(() => {})
} finally {
  // Offline step produces expected network errors.
  const real = consoleErrors.filter((e) => !/status of 40[134]|ERR_INTERNET_DISCONNECTED|net::ERR_/.test(e))
  check('Z1 no console errors', real.length === 0, real.slice(0, 3).join(' | '))
  await browser.close()
  const failed = results.filter((r) => !r.ok)
  console.log(`\n${results.length - failed.length}/${results.length} passed`)
  process.exit(failed.length ? 1 : 0)
}
