// Browser scenario for phase 2 (vocabulary by lesson day). Run from vocab_app root:
//   node scripts/e2e/vocab.mjs <shotsDir>   (dev servers running: mongo, api, vite)
import { chromium } from 'playwright-core'
import { speechStub } from './helpers.mjs'
import * as XLSX from 'xlsx'
import path from 'node:path'
import fs from 'node:fs'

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
const classSection = (p) => p.locator('div.rounded-3xl', { has: p.getByRole('heading', { name: /Từ của buổi học/ }) })
const notebookSection = (p) => p.locator('div.rounded-3xl', { has: p.getByRole('heading', { name: /Sổ từ của/ }) })
const wordsIn = async (loc) => (await loc.locator('li span.text-lg').allTextContents()).map((s) => s.trim())

// A real spreadsheet: header in any order + a duplicate + an empty row.
const xlsxPath = path.join(shots, 'tu-vung.xlsx')
const wb = XLSX.utils.book_new()
XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
  ['STT', 'Từ vựng', 'Nghĩa', 'Ví dụ'],
  [1, 'grape', 'quả nho', 'Grapes are purple.'],
  [2, 'cherry', 'trùng', ''],
  [],
  [3, 'lemon', 'quả chanh', ''],
]), 'Buổi 5')
fs.writeFileSync(xlsxPath, XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }))

try {
  // ── Teacher: class + vocab tab ──────────────────────────────────────
  const t = await newPage()
  await t.goto(`${BASE}/register`)
  await t.getByLabel('Họ tên').fill('Cô Lan')
  await t.getByLabel('Email').fill(`lan.${stamp}@test.vn`)
  await t.getByLabel('Mật khẩu').fill('matkhau123')
  await t.getByLabel('Mã mời giáo viên').fill('GV-DEV')
  await t.getByRole('button', { name: 'Tạo tài khoản' }).click()
  await t.getByRole('button', { name: '+ Tạo lớp mới' }).first().click()
  await t.getByLabel('Tên lớp').fill('Lớp 3A')
  await t.getByRole('button', { name: 'Tạo lớp', exact: true }).click()
  await t.getByText('Lớp 3A').first().click()
  await t.getByRole('tab', { name: '📚 Từ vựng' }).waitFor()
  check('T1 class opens on the vocab tab, today selected', await ok(t.getByRole('heading', { level: 2 }).filter({ hasText: 'Hôm nay' }).waitFor({ timeout: 5000 })))

  // T2 type one word
  const cs = classSection(t)
  await cs.getByLabel('Từ tiếng Anh').fill('apple')
  await cs.getByLabel('Nghĩa', { exact: true }).fill('quả táo')
  await cs.getByRole('button', { name: 'Thêm', exact: true }).click()
  // First save of the run: the server loads its dictionary (~37 MB) — slow on a busy machine.
  await cs.getByText('Đã lưu 1 từ.').waitFor({ timeout: 15_000 })
  check('T2 typed word saved and listed', (await wordsIn(cs)).includes('apple'))
  check('T2b focus back on the word box for the next word', await cs.getByLabel('Từ tiếng Anh').evaluate((el) => el === document.activeElement))

  // T3 duplicate typed → refused on the device, no request
  await cs.getByLabel('Từ tiếng Anh').fill('Apple ')
  await cs.getByRole('button', { name: 'Thêm', exact: true }).click()
  check('T3 duplicate typed word refused with reason', await ok(cs.getByText('"Apple": Đã có trong danh sách ngày này.').waitFor({ timeout: 3000 })))

  // T4 paste many
  await cs.getByRole('tab', { name: '📋 Dán nhiều từ' }).click()
  await cs.locator('textarea').fill('1. banana (n): quả chuối\ncherry - anh đào\napple - trùng\nT-shirt - áo phông')
  await cs.getByRole('button', { name: 'Lưu 3 từ' }).waitFor()
  check('T4 preview marks the duplicate row in red', await cs.getByText('Không lưu: Đã có trong danh sách ngày này.').isVisible())
  await t.screenshot({ path: path.join(shots, 'T4_paste_preview.png'), fullPage: true })
  await cs.getByRole('button', { name: 'Lưu 3 từ' }).dblclick()
  await cs.getByText(/Đã lưu 3 từ\./).waitFor({ timeout: 5000 })
  await t.waitForTimeout(600)
  const afterPaste = await wordsIn(cs)
  check('T4b paste saved once (double-click safe), word class kept', afterPaste.length === 4 && afterPaste.includes('T-shirt'), afterPaste.join(','))
  // Since phase 6 "(n)" is the part of speech, not part of the meaning.
  const bananaRow = cs.locator('li', { hasText: 'banana' })
  const bananaText = await bananaRow.textContent()
  check('T4c "(n)" became the part of speech, meaning clean', bananaText.includes('quả chuối') && !bananaText.includes('(n)') && await bananaRow.getByLabel('Danh từ').isVisible(), bananaText)

  // T5 upload a real Excel file
  await cs.getByRole('tab', { name: '📄 Tải file Excel' }).click()
  await cs.getByLabel('Chọn file Excel').setInputFiles(xlsxPath)
  await cs.getByRole('button', { name: 'Lưu 2 từ' }).waitFor({ timeout: 10000 })
  check('T5 Excel header mapped, duplicate flagged', await cs.getByText('Không lưu: Đã có trong danh sách ngày này.').isVisible())
  await cs.getByRole('button', { name: 'Lưu 2 từ' }).click()
  await cs.getByText('Đã lưu 2 từ.').waitFor({ timeout: 5000 })
  check('T5b Excel rows saved with example', (await wordsIn(cs)).length === 6 && await cs.getByText('“Grapes are purple.”').isVisible())

  // T6 edit, T7 delete
  await cs.getByRole('button', { name: 'Sửa cherry' }).click()
  await cs.getByLabel('Nghĩa', { exact: true }).first().fill('quả anh đào')
  await cs.getByRole('button', { name: 'Lưu', exact: true }).click()
  check('T6 edit saved', await ok(cs.getByText('quả anh đào').waitFor({ timeout: 5000 })))
  await cs.getByRole('button', { name: 'Xóa lemon' }).click()
  await t.waitForTimeout(800)
  check('T7 delete removes the word', !(await wordsIn(cs)).includes('lemon'))

  // T8 another lesson day
  await t.getByLabel('Chọn ngày học khác').fill('2026-11-28')
  await t.getByRole('heading', { name: /28\/11\/2026/ }).waitFor()
  check('T8 other day starts empty, panel reset to typing', await ok(cs.getByText('Chưa có từ nào cho buổi này').waitFor({ timeout: 5000 })) && !(await cs.getByText(/Đã lưu/).count()))
  await cs.getByLabel('Từ tiếng Anh').fill('dog')
  await cs.getByRole('button', { name: 'Thêm', exact: true }).click()
  await cs.getByText('Đã lưu 1 từ.').waitFor()
  check('T8b day chip shows the new day with its count', await t.getByRole('tab', { name: /28\/11.*1 từ/ }).isVisible())
  await t.getByRole('tab', { name: /Hôm nay/ }).click()
  check('T8c back on today: 5 words', (await wordsIn(cs)).length === 5)

  // Join code for the student
  await t.getByRole('tab', { name: /Học sinh & mã lớp/ }).click()
  const code = (await t.getByTestId('join-code').textContent()).trim()

  // ── Student ─────────────────────────────────────────────────────────
  const s = await newPage({ width: 390, height: 844 })
  await s.goto(`${BASE}/join?code=${code}`)
  await s.getByLabel('Họ tên của em').fill('Trần Minh Khang')
  await s.getByLabel('Tên đăng nhập').fill(`khang.${stamp}`)
  await s.getByLabel('Mật khẩu', { exact: true }).fill('123456')
  await s.getByLabel('Nhập lại mật khẩu').fill('123456')
  await s.getByRole('button', { name: 'Tạo tài khoản và vào lớp' }).click()
  // The card becomes a link only once the class list has loaded.
  await s.getByText('Xem từ cô dạy và ghi từ vào sổ của em.').click({ timeout: 15000 })
  await s.getByRole('heading', { name: /Từ cô dạy \(5\)/ }).waitFor({ timeout: 5000 })
  check('S1 student sees today’s 5 teacher words', true)
  check('S1b no edit buttons on teacher words', (await s.getByRole('button', { name: 'Sửa apple' }).count()) === 0)

  const ns = notebookSection(s)
  await ns.getByRole('radio', { name: /Dò bài em chưa thuộc/ }).click()
  await ns.getByLabel('Từ tiếng Anh').fill('banana')
  await ns.getByRole('button', { name: 'Thêm', exact: true }).click()
  await ns.getByText('Đã lưu 1 từ.').waitFor()
  check('S2 word in own notebook under "Dò bài em chưa thuộc"', await ns.getByRole('heading', { name: /Dò bài em chưa thuộc \(1\)/ }).isVisible())

  await ns.getByRole('radio', { name: /Em chưa hiểu trong bài tập/ }).click()
  await ns.getByRole('tab', { name: '📋 Dán nhiều từ' }).click()
  await ns.locator('textarea').fill('borrow - mượn\nlend: cho mượn')
  await ns.getByRole('button', { name: 'Lưu 2 từ' }).click()
  await ns.getByText('Đã lưu 2 từ.').waitFor()
  check('S3 pasted words under "Em chưa hiểu trong bài tập"', await ns.getByRole('heading', { name: /Em chưa hiểu trong bài tập \(2\)/ }).isVisible())

  await ns.getByRole('button', { name: 'Sửa lend' }).click()
  await ns.getByLabel('Nghĩa', { exact: true }).first().fill('cho ai mượn')
  await ns.getByRole('button', { name: 'Lưu', exact: true }).click()
  check('S4 student edits own word', await ok(ns.getByText('cho ai mượn').waitFor({ timeout: 5000 })))
  const overflow = await s.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
  check('M1 student page has no horizontal scroll at 390px', !overflow)
  await s.screenshot({ path: path.join(shots, 'S_student_class_mobile.png'), fullPage: true })

  // ── Teacher sees notebooks, adds to one ─────────────────────────────
  await t.getByRole('tab', { name: '📚 Từ vựng' }).click()
  await t.reload()
  const tn = notebookSection(t)
  await tn.getByText('1 em đã có 3 từ trong sổ ngày này.').waitFor({ timeout: 5000 })
  check('T9 teacher sees the student notebook with name', await tn.locator('section span.font-black', { hasText: 'Trần Minh Khang' }).isVisible())
  await tn.getByLabel('Học sinh', { exact: true }).selectOption({ label: 'Trần Minh Khang' })
  await tn.getByRole('radio', { name: /Cô yêu cầu soạn/ }).click()
  await tn.getByLabel('Từ tiếng Anh').fill('elephant')
  await tn.getByRole('button', { name: 'Thêm', exact: true }).click()
  await tn.getByText('Đã lưu 1 từ.').waitFor()
  check('T10 teacher adds to a student notebook', await tn.getByText('1 em đã có 4 từ trong sổ ngày này.').isVisible())
  await t.screenshot({ path: path.join(shots, 'T_teacher_vocab.png'), fullPage: true })

  await s.reload()
  check('S5 student sees the word the teacher added', await ok(notebookSection(s).getByRole('heading', { name: /Cô yêu cầu soạn \(1\)/ }).waitFor({ timeout: 5000 })))
  await notebookSection(s).getByRole('button', { name: 'Xóa borrow' }).click()
  await s.waitForTimeout(800)
  check('S6 student deletes own word', !(await wordsIn(notebookSection(s))).includes('borrow'))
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
