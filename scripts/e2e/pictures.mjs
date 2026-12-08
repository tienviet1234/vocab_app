// Browser scenario for phase 10: pictures for words — emoji (with suggestions) and pictures
// uploaded from the device (shrunk on the device), the teacher only; shown in the word
// list, on the flashcard / answer, and as "👀 Nhìn hình chọn từ". Run via npm run e2e.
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
const noHScroll = (p) => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
// "sun" has no meaning: with a picture it is ALWAYS asked "Nhìn hình chọn từ".
const WORDS = { apple: 'quả táo', cat: 'con mèo', dog: 'con chó', book: 'quyển sách', water: 'nước', photosynthesis: 'quang hợp', sun: '' }
const row = (p, word) => p.locator('li').filter({ has: p.getByText(word, { exact: true }) }).first()

/** A real photo-sized picture (1600 × 1200 PNG) drawn by the browser itself. */
const bigPng = (p) => p.evaluate(() => {
  const c = document.createElement('canvas')
  c.width = 1600; c.height = 1200
  const g = c.getContext('2d')
  const grad = g.createLinearGradient(0, 0, 1600, 1200)
  grad.addColorStop(0, '#e5484d'); grad.addColorStop(1, '#3fae55')
  g.fillStyle = grad; g.fillRect(0, 0, 1600, 1200)
  for (let i = 0; i < 400; i++) { g.fillStyle = `hsl(${i * 7} 70% 50%)`; g.beginPath(); g.arc((i * 97) % 1600, (i * 53) % 1200, 30, 0, 7); g.fill() }
  return c.toDataURL('image/png').split(',')[1]
})

try {
  // ── Setup: teacher, 7 words today ───────────────────────────────────
  const t = await newPage()
  await t.goto(`${BASE}/register`)
  await t.getByLabel('Họ tên').fill('Cô Hạnh')
  await t.getByLabel('Email').fill(`hanh.${stamp}@test.vn`)
  await t.getByLabel('Mật khẩu').fill('matkhau123')
  await t.getByLabel('Mã mời giáo viên').fill('GV-DEV')
  await t.getByRole('button', { name: 'Tạo tài khoản' }).click()
  await t.getByRole('button', { name: '+ Tạo lớp mới' }).first().click()
  await t.getByLabel('Tên lớp').fill('Lớp Hình')
  await t.getByRole('button', { name: 'Tạo lớp', exact: true }).click()
  await t.getByText('Lớp Hình').first().click()
  await t.getByRole('tab', { name: '📋 Dán nhiều từ' }).first().click()
  await t.locator('textarea').first().fill(Object.entries(WORDS).map(([w, m]) => (m ? `${w} - ${m}` : w)).join('\n'))
  await t.getByRole('button', { name: 'Lưu 7 từ' }).click()
  await t.getByText('Đã lưu 7 từ.').waitFor({ timeout: 15_000 })

  // ── A. Teacher: emoji suggestions ────────────────────────────────────
  check('A1 every word has an empty "+ Hình" place for the teacher', await t.getByRole('button', { name: /^Gắn hình cho / }).count() === 7)
  const fill = t.getByRole('button', { name: /Gắn emoji gợi ý \(6 từ\)/ })
  const preview = await t.getByLabel('Emoji sẽ gắn').textContent().catch(() => '')
  check('A2 the suggestion lists each word with its emoji before saving (6 — not "photosynthesis")',
    await fill.isVisible() && preview.includes('🍎 apple') && preview.includes('☀️ sun') && !preview.includes('photosynthesis'), preview)
  await fill.click()
  check('A3 saved: the words show their emoji', await ok(t.getByText(/Đã gắn emoji cho 6 từ/).waitFor({ timeout: 10_000 }))
    && (await row(t, 'cat').getByTestId('word-picture').textContent()).includes('🐱')
    && await t.getByRole('button', { name: /^Gắn hình cho / }).count() === 1)

  // Own emoji for the word with no suggestion; a wrong entry is refused before saving.
  await t.getByRole('button', { name: 'Gắn hình cho photosynthesis' }).click()
  const editor = t.getByTestId('picture-editor')
  await editor.getByLabel('Emoji').fill('cây')
  check('A4 letters in the emoji box: a clear message, nothing can be saved', await editor.getByText('Ô này chỉ nhận emoji').isVisible()
    && await editor.getByRole('button', { name: 'Lưu emoji' }).isDisabled())
  await editor.getByLabel('Emoji').fill('🌱')
  await editor.getByRole('button', { name: 'Lưu emoji' }).click()
  check('A5 own emoji saved', await ok(editor.getByText('Đã lưu emoji.').waitFor({ timeout: 10_000 }))
    && (await row(t, 'photosynthesis').getByTestId('word-picture').first().textContent()).includes('🌱'))
  await editor.getByRole('button', { name: 'Xong' }).click()

  // ── B. Teacher: a picture from the device ───────────────────────────
  await t.getByRole('button', { name: 'Đổi hình của apple' }).click()
  const ed = t.getByTestId('picture-editor')
  await ed.locator('input[type=file]').setInputFiles({ name: 'tao.png', mimeType: 'image/png', buffer: Buffer.from(await bigPng(t), 'base64') })
  const savedNote = await ok(ed.getByText(/Đã lưu ảnh \(\d+ KB\)/).waitFor({ timeout: 20_000 })) ? await ed.getByText(/Đã lưu ảnh/).textContent() : ''
  const kb = Number(/\((\d+) KB\)/.exec(savedNote)?.[1] ?? 999)
  const img = row(t, 'apple').getByTestId('word-picture').first().locator('img')
  await img.waitFor({ timeout: 10_000 })
  await t.waitForFunction((el) => el.complete && el.naturalWidth > 0, await img.elementHandle(), { timeout: 10_000 })
  const natural = await img.evaluate((el) => [el.naturalWidth, el.naturalHeight])
  check('B1 a 1600×1200 photo is shrunk ON the device to 320×240, a few KB', kb <= 60 && natural[0] === 320 && natural[1] === 240, `${savedNote} ${natural}`)
  const appleSrc = await img.getAttribute('src')
  const appleId = /word-images\/([a-f0-9]{24})/.exec(appleSrc)?.[1]
  const head = await t.evaluate(async (src) => { const r = await fetch(src); return { status: r.status, type: r.headers.get('content-type'), cache: r.headers.get('cache-control') } }, appleSrc)
  check('B2 the picture is served from the app itself: WebP, cached for good', head.status === 200 && head.type === 'image/webp' && /immutable/.test(head.cache ?? ''), JSON.stringify(head))
  const forged = await t.evaluate(async (src) => (await fetch(src.replace(/s=[^&]+/, 's=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA'))).status, appleSrc)
  check('B3 a made-up address shows nothing', forged === 404)
  await ed.locator('input[type=file]').setInputFiles({ name: 'hong.png', mimeType: 'image/png', buffer: Buffer.from('not a picture at all') })
  check('B4 a broken file: a clear message, the picture stays', await ok(ed.getByText('Máy này không đọc được ảnh đó').waitFor({ timeout: 10_000 }))
    && await row(t, 'apple').locator('img').first().getAttribute('src') === appleSrc)
  await t.screenshot({ path: path.join(shots, 'A_teacher_pictures.png'), fullPage: true })
  await ed.getByRole('button', { name: 'Xong' }).click()

  // Phone: the editor fits.
  // Same teacher (same signed-in browser), phone-sized window.
  const tp = await t.context().newPage()
  tp.on('pageerror', (e) => consoleErrors.push(String(e)))
  pages.push(tp)
  await tp.setViewportSize({ width: 390, height: 844 })
  await tp.goto(t.url())
  await tp.getByRole('button', { name: 'Đổi hình của cat' }).click()
  await tp.getByTestId('picture-editor').waitFor()
  check('B5 phone: the picture editor fits the screen', await noHScroll(tp))
  await tp.screenshot({ path: path.join(shots, 'B_teacher_phone_editor.png'), fullPage: true })

  // ── C. Student: sees, cannot set ───────────────────────────────────
  await t.getByRole('tab', { name: /Học sinh & mã lớp/ }).click()
  const code = (await t.getByTestId('join-code').textContent()).trim()
  const s = await newPage({ width: 390, height: 844 })
  await s.goto(`${BASE}/join?code=${code}`)
  await s.getByLabel('Họ tên của em').fill('Lê Minh Châu')
  await s.getByLabel('Tên đăng nhập').fill(`chau.${stamp}`)
  await s.getByLabel('Mật khẩu', { exact: true }).fill('123456')
  await s.getByLabel('Nhập lại mật khẩu').fill('123456')
  await s.getByRole('button', { name: 'Tạo tài khoản và vào lớp' }).click()
  for (let i = 0; i < 3; i++) {
    await s.getByText('Lớp Hình').last().click()
    if (await ok(s.waitForURL(/\/app\/classes\/[a-f0-9]{24}/, { timeout: 5000 }))) break
  }
  await s.getByRole('button', { name: /Học 7 từ của ngày này/ }).waitFor({ timeout: 15_000 })
  check('C1 student list: every word with its picture (the photo for apple)', await s.getByTestId('word-picture').count() >= 7
    && await row(s, 'apple').locator('img').count() === 1)
  check('C2 student: no way to set a picture', !(await s.getByRole('button', { name: /Gắn hình|Đổi hình/ }).count()) && !(await s.getByText(/Gắn emoji gợi ý/).count()))
  check('C3 phone: the list fits', await noHScroll(s))
  await s.screenshot({ path: path.join(shots, 'C_student_list.png'), fullPage: true })

  // ── D. Studying with pictures ──────────────────────────────────────
  const pictures = { [appleId]: 'apple', '🐱': 'cat', '🐶': 'dog', '📖': 'book', '💧': 'water', '🌱': 'photosynthesis', '☀️': 'sun' }
  await s.getByRole('button', { name: /Học 7 từ của ngày này/ }).click()
  await s.getByText('✨ Từ mới').waitFor({ timeout: 15_000 })
  check('D1 the flashcard shows the word\'s picture', await s.getByTestId('word-picture').first().isVisible())
  const kinds = []
  let neutralLabel = true
  let feedbackPicture = false
  for (let i = 0; i < 20; i++) {
    if (await s.getByRole('heading', { name: 'Xong buổi học!' }).isVisible()) break
    const kind = await answerCurrent(s, true, WORDS, pictures)
    kinds.push(kind)
    if (kind === 'pictureChoose') {
      const names = await s.getByTestId('word-picture').first().evaluate((el) => (el.querySelector('img')?.alt ?? el.querySelector('[role=img]')?.getAttribute('aria-label') ?? ''))
      if (!/Hình minh họa/.test(names) || Object.keys(WORDS).some((w) => names.includes(w))) neutralLabel = false
      if (kinds.filter((k) => k === 'pictureChoose').length === 1) await s.screenshot({ path: path.join(shots, 'D_picture_question.png'), fullPage: true })
    } else if (await s.getByRole('status').filter({ hasText: 'Đúng rồi' }).getByTestId('word-picture').count()) feedbackPicture = true
    await s.getByRole('button', { name: 'Tiếp →' }).click()
  }
  check('D2 "👀 Nhìn hình chọn từ" asked (always for "sun", which has no meaning)', kinds.includes('pictureChoose'), kinds.join(','))
  check('D3 the picture question\'s picture never says the word to a screen reader', neutralLabel)
  check('D4 the answer shows the word with its picture', feedbackPicture)
  check('D5 session finished, every answer saved', await ok(s.getByRole('heading', { name: 'Xong buổi học!' }).waitFor({ timeout: 15_000 }))
    && await ok(s.getByText(/câu đang chờ lưu/).waitFor({ state: 'hidden', timeout: 20_000 })))
  await s.screenshot({ path: path.join(shots, 'D_done.png'), fullPage: true })

  // ── E. Teacher removes the photo: the emoji comes back ────────────────
  await t.getByRole('tab', { name: /Từ vựng/ }).first().click()
  await t.getByRole('button', { name: 'Đổi hình của apple' }).click()
  await t.getByTestId('picture-editor').getByRole('button', { name: 'Gỡ ảnh' }).click()
  check('E1 photo removed: apple shows its emoji again', await ok(t.getByTestId('picture-editor').getByText('Đã gỡ ảnh.').waitFor({ timeout: 10_000 }))
    && !(await row(t, 'apple').locator('img').count()) && (await row(t, 'apple').getByTestId('word-picture').first().textContent()).includes('🍎'))
  // Ask the server itself (this browser keeps the old photo in its cache, by design).
  const gone = await t.evaluate(async (src) => (await fetch(src, { cache: 'no-store' })).status, appleSrc)
  check('E2 the old photo is gone from the server', gone === 404)
} catch (err) {
  check('SCENARIO CRASHED', false, String(err).split('\n').slice(0, 3).join(' '))
  for (const [i, p] of pages.entries()) await p.screenshot({ path: path.join(shots, `CRASH_${i}.png`), fullPage: true }).catch(() => {})
}
// 404s asked for on purpose (made-up / removed picture) show up as "Failed to load resource".
const relevant = consoleErrors.filter((e) => !/Failed to load resource/.test(e))
check('Z1 no console errors', relevant.length === 0, relevant.slice(0, 3).join(' | '))
await browser.close()
const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} passed`)
process.exit(failed.length ? 1 : 0)
