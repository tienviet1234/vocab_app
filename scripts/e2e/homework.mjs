// Browser scenario for phase 11: homework. The teacher gives it per lesson day; app work
// is picked up by itself (even done BEFORE it was given); workbook photos (shrunk on the
// phone) and written work are handed in and graded; the day's results board and its TV
// mode (only ✅ / ⬜, no scores); the student's due card. Run via npm run e2e.
import { chromium } from 'playwright-core'
import path from 'node:path'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import { answerCurrent, speechStub } from './helpers.mjs'

// The scenario's own in-memory database (never a real one): read-only checks of the evidence kept.
const mongoose = createRequire(path.resolve(import.meta.dirname, '../../server/package.json'))('mongoose')
async function withDb(fn) {
  const uri = process.env.E2E_MONGO_URI
  if (!uri || !/127\.0\.0\.1:27091\//.test(uri)) throw new Error('E2E_MONGO_URI must be the e2e in-memory database')
  const conn = await mongoose.createConnection(uri).asPromise()
  try { return await fn(conn) } finally { await conn.close() }
}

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
const WORDS = { apple: 'quả táo', cat: 'con mèo', dog: 'con chó', book: 'quyển sách' }

/** A phone-sized photo (3000 × 4000 JPEG-like detail) drawn by the browser itself. */
const bigPhoto = (p) => p.evaluate(() => {
  const c = document.createElement('canvas')
  c.width = 3000; c.height = 4000
  const g = c.getContext('2d')
  g.fillStyle = '#fdfbf3'; g.fillRect(0, 0, 3000, 4000)
  g.strokeStyle = '#9db7e0'; g.lineWidth = 4
  for (let y = 200; y < 4000; y += 90) { g.beginPath(); g.moveTo(0, y); g.lineTo(3000, y); g.stroke() }
  g.fillStyle = '#1e2a6e'; g.font = '64px serif'
  for (let i = 0; i < 40; i++) g.fillText(`${i + 1}. The cat is on the book. I have an apple and a dog.`, 120, 260 + i * 90)
  for (let i = 0; i < 3000; i++) { g.fillStyle = `rgba(0,0,0,${(i % 7) / 60})`; g.fillRect((i * 997) % 3000, (i * 613) % 4000, 3, 3) }
  return c.toDataURL('image/png').split(',')[1]
})

async function joinAs(code, name, username, viewport) {
  const s = await newPage(viewport)
  await s.goto(`${BASE}/join?code=${code}`)
  await s.getByLabel('Họ tên của em').fill(name)
  await s.getByLabel('Tên đăng nhập').fill(username)
  await s.getByLabel('Mật khẩu', { exact: true }).fill('123456')
  await s.getByLabel('Nhập lại mật khẩu').fill('123456')
  await s.getByRole('button', { name: 'Tạo tài khoản và vào lớp' }).click()
  await s.getByText('Lớp Bài Tập').first().waitFor({ timeout: 15_000 })
  return s
}
async function openClass(s) {
  for (let i = 0; i < 3; i++) {
    await s.getByText('Lớp Bài Tập').last().click()
    if (await ok(s.waitForURL(/\/app\/classes\/[a-f0-9]{24}$/, { timeout: 5000 }))) break
  }
}

try {
  // ── Setup: teacher, 4 words today; 2 students ─────────────────────────
  const t = await newPage()
  await t.goto(`${BASE}/register`)
  await t.getByLabel('Họ tên').fill('Cô Mai')
  await t.getByLabel('Email').fill(`mai.${stamp}@test.vn`)
  await t.getByLabel('Mật khẩu').fill('matkhau123')
  await t.getByLabel('Mã mời giáo viên').fill('GV-DEV')
  await t.getByRole('button', { name: 'Tạo tài khoản' }).click()
  await t.getByRole('button', { name: '+ Tạo lớp mới' }).first().click()
  await t.getByLabel('Tên lớp').fill('Lớp Bài Tập')
  await t.getByRole('button', { name: 'Tạo lớp', exact: true }).click()
  await t.getByText('Lớp Bài Tập').first().click()
  await t.getByRole('tab', { name: '📋 Dán nhiều từ' }).first().click()
  await t.locator('textarea').first().fill(Object.entries(WORDS).map(([w, m]) => `${w} - ${m}`).join('\n'))
  await t.getByRole('button', { name: 'Lưu 4 từ' }).click()
  await t.getByText('Đã lưu 4 từ.').waitFor({ timeout: 15_000 })
  await t.getByRole('tab', { name: /Học sinh & mã lớp/ }).click()
  const code = (await t.getByTestId('join-code').textContent()).trim()
  const an = await joinAs(code, 'Lê Minh An', `an.${stamp}`, { width: 390, height: 844 })
  const binh = await joinAs(code, 'Trần Thanh Bình', `binh.${stamp}`)

  // An learns every word of the day BEFORE any homework is given.
  await openClass(an)
  await an.getByRole('button', { name: /Học 4 từ của ngày này/ }).click()
  for (let i = 0; i < 16; i++) {
    if (await an.getByRole('heading', { name: 'Xong buổi học!' }).isVisible()) break
    await answerCurrent(an, true, WORDS)
    await an.getByRole('button', { name: 'Tiếp →' }).click()
  }
  await an.getByRole('heading', { name: 'Xong buổi học!' }).waitFor({ timeout: 15_000 })
  await an.getByText(/câu đang chờ lưu/).waitFor({ state: 'hidden', timeout: 20_000 }).catch(() => {})

  // ── A. Teacher gives homework ─────────────────────────────────────────
  await t.getByRole('tab', { name: '📝 Bài tập' }).click()
  const tiles = t.getByTestId('kind-tiles')
  const tile = (name) => tiles.getByRole('button', { name })
  const giveBtn = t.getByRole('button', { name: /^📝 Giao \d+ bài$/ })
  check('A1 the "📝 Bài tập" tab offers the 6 kinds', await tiles.getByRole('button').count() === 6 && await tile(/Học hết từ của buổi/).isEnabled())
  await tile(/Học hết từ của buổi/).click()
  check('A1b an app kind goes into the basket once', await tile(/Học hết từ của buổi.*Đã có trong giỏ/).isDisabled())
  const due = await t.getByLabel('Hạn nộp').inputValue()
  check('A2 the due time is filled in (21:00 the day after the lesson)', /T21:00$/.test(due), due)
  await giveBtn.click()
  check('A3 given: listed, and the same kind cannot be given twice that day', await ok(t.getByText(/Đã giao "Học hết từ của buổi"/).waitFor({ timeout: 10_000 }))
    && await t.getByRole('heading', { name: 'Bài đã giao (1)' }).isVisible()
    && await tile(/Học hết từ của buổi.*Đã giao/).isDisabled())
  // One basket: a workbook photo with a short name + written work, one click.
  await tile(/Chụp vở bài tập/).click()
  await tile(/Viết câu trong app/).click()
  const basket = t.getByTestId('basket-item')
  check('A4a the basket holds 2 pieces, one due time, "📝 Giao 2 bài"', await basket.count() === 2 && await t.getByLabel('Hạn nộp').count() === 1
    && await t.getByRole('button', { name: '📝 Giao 2 bài' }).isVisible())
  await giveBtn.click()
  check('A4 a photo homework needs its instructions — the piece is named, nothing is given',
    await t.getByText('Bài 1: ghi đề bài để học sinh biết phải làm gì nhé.').isVisible() && await t.getByRole('heading', { name: 'Bài đã giao (1)' }).isVisible())
  await basket.nth(0).getByLabel('Tên ngắn (hiện trên bảng)').fill('Bài 3 tr.12')
  await basket.nth(0).getByLabel('Đề bài').fill('Làm bài 3 trang 12 trong vở, chụp rõ cả trang.')
  await basket.nth(1).getByLabel('Đề bài').fill('Đặt 2 câu với từ mới của buổi.')
  await giveBtn.click()
  check('A4b both given in one click, the photo under its own name',
    await ok(t.getByText(/Đã giao 2 bài: "Bài 3 tr\.12", "Viết câu trong app"/).waitFor({ timeout: 10_000 }))
    && await t.getByRole('heading', { name: 'Bài đã giao (3)' }).isVisible() && !(await basket.count()))

  const boardTable = t.getByTestId('homework-board')
  const cellText = async (student, col) => {
    const heads = await boardTable.locator('thead th').allTextContents()
    const i = heads.findIndex((h) => h.includes(col))
    return (await boardTable.locator('tbody tr').filter({ has: t.getByRole('rowheader', { name: student }) }).locator('td').nth(i - 1).textContent()).trim()
  }
  check('A5 the board: An\'s learning, done before it was given, counts (✅ 4/4); Bình has nothing yet',
    (await cellText('Lê Minh An', 'Học từ')).includes('✅') && (await cellText('Trần Thanh Bình', 'Học từ')).includes('⬜'),
    `${await cellText('Lê Minh An', 'Học từ')} | ${await cellText('Trần Thanh Bình', 'Học từ')}`)
  const learnRow = t.locator('li').filter({ hasText: 'Học hết từ của buổi' }).filter({ has: t.getByRole('button', { name: 'Đổi hạn' }) })
  await learnRow.getByRole('button', { name: 'Xóa' }).click()
  check('A6 cannot delete app work someone finished (their ⭐ would go)', await ok(learnRow.getByText(/em làm xong bài này/).waitFor({ timeout: 10_000 })))
  await learnRow.getByRole('button', { name: 'Đổi hạn' }).click()
  await learnRow.getByLabel('Hạn nộp mới').fill('2020-01-01T10:00')
  await learnRow.getByRole('button', { name: 'Lưu hạn' }).click()
  check('A7 cannot move the due time into the past (on-time work would turn late)', await ok(learnRow.getByText(/sẽ thành nộp muộn/).waitFor({ timeout: 10_000 })))
  await t.screenshot({ path: path.join(shots, 'A_teacher_given.png'), fullPage: true })

  // ── B. An (phone) hands in ─────────────────────────────────────────────
  await an.goto(`${BASE}/app`)
  const dueCard = an.getByTestId('homework-due')
  check('B1 home: "📌 Còn 2 bài, hạn …" (the learning is already done)', await ok(dueCard.waitFor({ timeout: 15_000 }))
    && /📌 Còn 2 bài, hạn/.test(await dueCard.getByRole('heading').textContent()), await dueCard.getByRole('heading').textContent().catch(() => ''))
  check('B2 no reminder switch when the server has no push keys', !(await an.getByRole('button', { name: /Nhắc em khi sắp hết hạn/ }).count()))
  await an.screenshot({ path: path.join(shots, 'B_student_home.png'), fullPage: true })
  await dueCard.getByRole('link', { name: /Chụp vở bài tập/ }).click()
  await an.getByRole('heading', { name: 'Chụp vở bài tập' }).waitFor({ timeout: 15_000 })
  await an.getByRole('button', { name: '📤 Nộp bài' }).click()
  check('B3 nothing handed in without a photo', await an.getByText('Em chụp ít nhất 1 ảnh bài làm nhé.').isVisible())
  await an.getByTestId('photo-input').setInputFiles({ name: 'vo.png', mimeType: 'image/png', buffer: Buffer.from(await bigPhoto(an), 'base64') })
  const photo = an.getByRole('img', { name: 'Ảnh 1' })
  check('B4 a 3000 × 4000 photo is shrunk on the phone, sent, shown as a draft',
    await ok(photo.waitFor({ timeout: 30_000 })) && await photo.evaluate((img) => img.complete && img.naturalWidth > 0 && img.naturalWidth <= 1280)
    && await an.getByText(/Ảnh đã lưu nháp/).isVisible())
  await an.getByRole('button', { name: '📤 Nộp bài' }).click()
  check('B5 handed in; still editable until graded', await ok(an.getByText(/Đã nộp! Cô chấm xong/).waitFor({ timeout: 10_000 }))
    && await an.getByRole('button', { name: '💾 Lưu bài đã sửa' }).isVisible())
  check('B6 phone: hand-in page fits the screen', await noHScroll(an))
  // Evidence (13/12): the phone also made a small copy kept 180 days; answers keep word, typed text, time.
  const evidence = await withDb(async (conn) => {
    const user = await conn.collection('users').findOne({ username: `an.${stamp}` })
    const photo = await conn.collection('submissionphotos').findOne({ studentId: user._id })
    const sub = await conn.collection('submissions').findOne({ _id: photo.submissionId })
    const answers = await conn.collection('reviewlogs').find({ studentId: user._id }).toArray()
    return {
      full: photo.size, small: photo.evidence?.size ?? 0, handIns: sub.handIns?.length ?? 0,
      answers: answers.length, withWord: answers.filter((a) => a.word && a.answeredAt).length,
      withGiven: answers.filter((a) => a.mode !== 'selfGrade' && a.given).length, choiceOrTyping: answers.filter((a) => a.mode !== 'selfGrade').length,
    }
  })
  check('B6b evidence: a small photo copy (≤ 60 KB) made on the phone; the hand-in kept', evidence.small > 0 && evidence.small <= 60 * 1024 && evidence.small < evidence.full && evidence.handIns === 1, JSON.stringify(evidence))
  check('B6c evidence: every answer keeps the word, the time, and what was picked / typed', evidence.answers > 0 && evidence.withWord === evidence.answers && evidence.withGiven === evidence.choiceOrTyping, JSON.stringify(evidence))
  await an.screenshot({ path: path.join(shots, 'B_handed_in.png'), fullPage: true })
  await an.getByRole('link', { name: '← Về lớp' }).click()
  const section = an.getByTestId('class-homework')
  await section.waitFor({ timeout: 15_000 })
  await section.getByRole('link').filter({ hasText: 'Viết bài' }).click()
  await an.getByRole('heading', { name: 'Viết câu trong app' }).waitFor({ timeout: 15_000 })
  await an.getByRole('button', { name: '📤 Nộp bài' }).click()
  check('B7 written work cannot be empty', await an.getByText('Em viết bài vào ô trước khi nộp nhé.').isVisible())
  await an.getByLabel('Bài của em').fill('I have a cat.\nThe book is on the table.')
  await an.getByRole('button', { name: '📤 Nộp bài' }).click()
  await an.getByText(/Đã nộp! Cô chấm xong/).waitFor({ timeout: 10_000 })
  check('B7b the last piece of the day, on time: "🎁 em được 1 hộp mù" right away (not waiting for grading)',
    await ok(an.getByTestId('hw-box').waitFor({ timeout: 10_000 })) && /được 1 hộp mù/.test(await an.getByTestId('hw-box').textContent()))
  await an.getByTestId('hw-box').click()
  check('B7c the boxes page lists it as homework of that day', await ok(an.getByText(/Xong bài tập/).first().waitFor({ timeout: 15_000 })))
  await an.screenshot({ path: path.join(shots, 'B_homework_box.png'), fullPage: true })
  await an.goBack()
  await an.getByRole('heading', { name: 'Viết câu trong app' }).waitFor({ timeout: 15_000 })
  await an.getByRole('link', { name: '← Về lớp' }).click()
  await section.waitFor({ timeout: 15_000 })
  // The page shows what it had in memory first, then the fresh list.
  check('B8 class page: everything handed in, waiting for the teacher', await ok(section.getByRole('heading', { name: /Em đã làm hết bài tập/ }).waitFor({ timeout: 10_000 }))
    && await section.getByText(/chờ cô chấm/).count() === 2, await section.getByRole('heading').textContent())
  check('B9 phone: class page fits the screen', await noHScroll(an))
  await an.screenshot({ path: path.join(shots, 'B_class_page.png'), fullPage: true })

  // ── C. Teacher grades; the board and the TV ──────────────────────────
  await t.reload()
  await boardTable.waitFor({ timeout: 15_000 })
  check('C1 board: An ✍️ waiting on both hand-ins, Bình still ⬜',
    (await cellText('Lê Minh An', 'Bài 3 tr.12')).includes('Chờ chấm') && (await cellText('Lê Minh An', 'Viết câu')).includes('Chờ chấm')
    && (await cellText('Trần Thanh Bình', 'Bài 3 tr.12')).includes('⬜'))
  await boardTable.locator('tbody tr').filter({ has: t.getByRole('rowheader', { name: 'Lê Minh An' }) }).getByRole('button', { name: /mở bài Bài 3 tr\.12 của Lê Minh An/ }).click()
  const sub = t.getByTestId('submission').first()
  await sub.waitFor({ timeout: 15_000 })
  check('C2 grading: An\'s photo opens (signed address, loads)', await sub.getByRole('img').first().evaluate((img) => new Promise((r) => (img.complete ? r(img.naturalWidth > 0) : img.addEventListener('load', () => r(img.naturalWidth > 0))))))
  await sub.getByLabel('Điểm (0–10)').fill('11')
  await sub.getByRole('button', { name: 'Lưu điểm' }).click()
  check('C3 score over 10 is refused', await sub.getByText(/Điểm từ 0 đến 10/).isVisible())
  await sub.getByRole('button', { name: '9', exact: true }).click()
  await sub.getByLabel('Lời nhận xét cho em').fill('Chữ đẹp, nhớ viết hoa đầu câu nhé!')
  await sub.getByRole('button', { name: 'Lưu điểm' }).click()
  check('C4 graded: saved, and the board shows the score', await ok(sub.getByText('✓ Đã lưu').waitFor({ timeout: 10_000 }))
    && await ok(t.waitForFunction(() => document.querySelector('[data-testid=homework-board]')?.textContent.includes('9 điểm'), null, { timeout: 10_000 })))
  await t.screenshot({ path: path.join(shots, 'C_grading.png'), fullPage: true })
  await t.getByRole('button', { name: '📺 Chiếu lên TV' }).click()
  const tv = t.getByTestId('homework-tv')
  await tv.waitFor({ timeout: 10_000 })
  const tvText = await tv.textContent()
  check('C5 TV: short names, ✅ marks, "1/2 bạn xong hết" — and NO scores, nothing "late"',
    tvText.includes('Minh An') && tvText.includes('Thanh Bình') && !tvText.includes('Lê Minh An') && tvText.includes('1/2 bạn xong hết')
    && !/điểm|Muộn|muộn|Chờ chấm/.test(tvText.replace(/Bài tập/, '')), tvText.slice(0, 160))
  await t.screenshot({ path: path.join(shots, 'C_tv.png') })
  await t.keyboard.press('Escape')
  check('C6 Esc leaves the TV view', await ok(tv.waitFor({ state: 'hidden', timeout: 5000 })))
  const tp = await t.context().newPage()
  await tp.setViewportSize({ width: 390, height: 844 })
  await tp.goto(t.url())
  await tp.getByTestId('homework-board').waitFor({ timeout: 15_000 })
  check('C7 teacher on a phone: the board scrolls inside its box, the page does not', await noHScroll(tp))
  await tp.screenshot({ path: path.join(shots, 'C_teacher_phone.png'), fullPage: true })
  await tp.close()

  // ── D. The students ──────────────────────────────────────────────────
  await an.reload()
  await section.waitFor({ timeout: 15_000 })
  // Nothing left to do: the "done" list is already open.
  if (!(await section.locator('details').evaluate((d) => d.open))) await section.getByText(/Bài đã xong/).click()
  check('D1 An sees the score and the comment', await ok(section.getByText(/9 điểm/).first().waitFor({ timeout: 10_000 }))
    && await section.getByText(/Chữ đẹp, nhớ viết hoa/).isVisible())
  await section.getByRole('link').filter({ hasText: 'Xem bài' }).first().click()
  check('D2 a graded hand-in cannot be changed any more', await ok(an.getByTestId('hw-score').waitFor({ timeout: 10_000 }))
    && !(await an.getByRole('button', { name: /Nộp bài|Lưu bài đã sửa/ }).count()))
  await an.screenshot({ path: path.join(shots, 'D_graded.png'), fullPage: true })
  await openClass(binh)
  const bSection = binh.getByTestId('class-homework')
  await bSection.waitFor({ timeout: 15_000 })
  check('D3 Bình: "📌 Còn 3 bài" with a way into each', /📌 Còn 3 bài/.test(await bSection.getByRole('heading').textContent()) && await bSection.getByTestId('homework-item').count() === 3)
  await bSection.getByRole('link').filter({ hasText: 'Học ngay' }).click()
  check('D4 "▶ Học ngay" opens the study of that lesson day', await ok(binh.waitForURL(/\/study\?date=\d{4}-\d{2}-\d{2}$/, { timeout: 10_000 })))

  // ── E. Two workbook photos the same day (giỏ bài, owner 12/12) ──────────
  await t.reload()
  await tiles.waitFor({ timeout: 15_000 })
  await tile(/Chụp vở bài tập/).click()
  await tile(/Chụp vở bài tập/).click()
  await basket.nth(0).getByLabel('Đề bài').fill('Làm bài 5 trang 14.')
  await basket.nth(1).getByLabel('Tên ngắn (hiện trên bảng)').fill('Bài 6 tr.15')
  await basket.nth(1).getByLabel('Đề bài').fill('Làm bài 6 trang 15.')
  await giveBtn.click()
  await t.getByRole('heading', { name: 'Bài đã giao (5)' }).waitFor({ timeout: 10_000 })
  const heads = (await boardTable.locator('thead th').allTextContents()).join(' | ')
  check('E1 three workbook photos the same day, told apart on the board', heads.includes('Bài 3 tr.12') && heads.includes('Ảnh vở') && heads.includes('Bài 6 tr.15'), heads)
  const unnamed = t.locator('li').filter({ hasText: 'Làm bài 5 trang 14.' }).filter({ has: t.getByRole('button', { name: 'Sửa' }) })
  await unnamed.getByRole('button', { name: 'Sửa' }).click()
  await unnamed.getByLabel('Tên ngắn (hiện trên bảng)').fill('Bài 5 tr.14')
  await unnamed.getByRole('button', { name: 'Lưu' }).click()
  check('E2 the teacher names a piece afterwards; the board follows',
    await ok(t.waitForFunction(() => document.querySelector('[data-testid=homework-board] thead')?.textContent.includes('Bài 5 tr.14'), null, { timeout: 10_000 })))
  await tile(/Ôn nhanh 60 giây/).click()
  await tile(/Nghe & gõ từ của buổi/).click()
  check('E3 more app kinds can still be added, each once', await basket.count() === 2 && await tile(/Ôn nhanh 60 giây.*Đã có trong giỏ/).isDisabled())
  await t.screenshot({ path: path.join(shots, 'E_basket.png'), fullPage: true })
  await t.getByRole('button', { name: 'Bỏ giỏ' }).click()
  await binh.goto(`${BASE}/app`)
  await openClass(binh)
  await bSection.waitFor({ timeout: 15_000 })
  check('E4 Bình sees each photo under its own name', await ok(bSection.getByText('· Bài 5 tr.14').waitFor({ timeout: 10_000 })) && await bSection.getByText('· Bài 6 tr.15').isVisible()
    && /📌 Còn 5 bài/.test(await bSection.getByRole('heading').textContent()))
  check('E5 phone: the class page with 5 pieces fits the screen', await noHScroll(binh))

  // ── F. One assignment in several parts ("bài nhiều phần", owner 12/12) ──
  await tile(/Nghe & gõ từ của buổi/).click()
  check('F1 one piece in the basket: no "bài nhiều phần" choice yet', !(await t.getByTestId('set-choice').count()))
  await tile(/Chụp vở bài tập/).click()
  await tile(/Viết câu trong app/).click()
  const setChoice = t.getByTestId('set-choice')
  await setChoice.getByRole('checkbox').check()
  check('F2 ticked: the basket becomes "🎒 Bài nhiều phần · 3 phần", one button "Giao 1 bài · 3 phần"',
    await t.getByRole('heading', { name: '🎒 Bài nhiều phần · 3 phần' }).isVisible() && await t.getByRole('button', { name: '🎒 Giao 1 bài · 3 phần' }).isVisible()
    && await basket.nth(0).getByText('Phần 1').isVisible())
  await basket.nth(1).getByLabel('Đề bài').fill('Làm bài 7 trang 16.')
  await basket.nth(2).getByLabel('Đề bài').fill('Viết 2 câu.')
  await t.getByRole('button', { name: '🎒 Giao 1 bài · 3 phần' }).click()
  check('F3 two handed-in parts are refused (one score per assignment) — nothing given',
    await t.getByText(/chỉ có 1 phần nộp bài/).isVisible() && await t.getByRole('heading', { name: 'Bài đã giao (5)' }).isVisible())
  await basket.nth(2).getByRole('button', { name: /Bỏ phần 3/ }).click()
  await setChoice.getByLabel('Tên bài').fill('Ôn tập cuối buổi')
  await t.getByRole('button', { name: '🎒 Giao 1 bài · 2 phần' }).click()
  const setRow = t.getByTestId('set-row')
  check('F4 given as ONE assignment with 2 parts', await ok(t.getByText(/Đã giao bài nhiều phần "Ôn tập cuối buổi" \(2 phần\)/).waitFor({ timeout: 10_000 }))
    && await t.getByRole('heading', { name: 'Bài đã giao (6)' }).isVisible() && await setRow.getByTestId('set-part').count() === 2)
  const setHead = (await boardTable.locator('thead th').allTextContents()).find((h) => h.includes('Ôn tập cuối buổi')) ?? ''
  check('F5 the board: one 🎒 column for the set; An has 0/2 parts', setHead.includes('🎒') && setHead.includes('2 phần')
    && (await cellText('Lê Minh An', 'Ôn tập cuối buổi')).includes('0/2 phần'), `${setHead} | ${await cellText('Lê Minh An', 'Ôn tập cuối buổi').catch(() => '')}`)
  await t.screenshot({ path: path.join(shots, 'F_teacher_set.png'), fullPage: true })

  await binh.reload()
  await bSection.waitFor({ timeout: 15_000 })
  const setCard = bSection.getByTestId('homework-set')
  check('F6 Bình: the set is ONE card with its 2 parts, each with a button ("📌 Còn 6 bài")',
    await ok(setCard.waitFor({ timeout: 10_000 })) && await setCard.getByTestId('set-part').count() === 2
    && /📌 Còn 6 bài/.test(await bSection.getByRole('heading').first().textContent()) && await setCard.getByText(/Đã xong 0\/2 phần/).isVisible())
  await binh.screenshot({ path: path.join(shots, 'F_student_set.png'), fullPage: true })
  await setCard.getByRole('link').filter({ hasText: 'Nộp ảnh' }).click()
  const banner = binh.getByTestId('set-banner')
  check('F7 the hand-in page says which part it is and what is left',
    await ok(banner.waitFor({ timeout: 15_000 })) && /Đây là phần 2\/2 · còn 2 phần chưa xong/.test(await banner.textContent())
    && await binh.getByText(/Xong đủ các phần đúng hạn: \+20⭐/).isVisible())
  await binh.getByTestId('photo-input').setInputFiles({ name: 'vo2.png', mimeType: 'image/png', buffer: Buffer.from(await bigPhoto(binh), 'base64') })
  await binh.getByRole('img', { name: 'Ảnh 1' }).waitFor({ timeout: 30_000 })
  await binh.getByRole('button', { name: '📤 Nộp bài' }).click()
  await binh.getByText(/Đã nộp! Cô chấm xong/).waitFor({ timeout: 10_000 })
  check('F8 handed in: the part is ✍️, the set still has 1 part left (no box, no +20⭐ yet)',
    await ok(binh.waitForFunction(() => /còn 1 phần chưa xong/.test(document.querySelector('[data-testid=set-banner]')?.textContent ?? ''), null, { timeout: 10_000 }))
    && !(await binh.getByTestId('hw-box').count()))
  await binh.screenshot({ path: path.join(shots, 'F_set_hand_in.png'), fullPage: true })

  await t.reload()
  await boardTable.waitFor({ timeout: 15_000 })
  check('F9 the board: Bình 1/2 parts on the set', (await cellText('Trần Thanh Bình', 'Ôn tập cuối buổi')).includes('1/2 phần'), await cellText('Trần Thanh Bình', 'Ôn tập cuối buổi'))
  await boardTable.locator('tbody tr').filter({ has: t.getByRole('rowheader', { name: 'Trần Thanh Bình' }) }).getByRole('button', { name: /mở bài Ôn tập cuối buổi của Trần Thanh Bình/ }).click()
  const setSub = t.getByTestId('submission').first()
  await setSub.waitFor({ timeout: 15_000 })
  check('F10 grading the set opens its handed-in part, marked as the ONE score of the set',
    await t.getByRole('heading', { name: /Chấm bài: 🎒 Ôn tập cuối buổi/ }).isVisible() && await t.getByText(/điểm chung của cả bài nhiều phần/).isVisible())
  await setSub.getByRole('button', { name: '8', exact: true }).click()
  await setSub.getByRole('button', { name: 'Lưu điểm' }).click()
  await setSub.getByText('✓ Đã lưu').waitFor({ timeout: 10_000 })
  await t.getByRole('button', { name: 'Đóng', exact: true }).click()
  await setRow.getByRole('button', { name: 'Xóa cả bài' }).click()
  check('F11 a set somebody handed in cannot be deleted', await ok(setRow.getByText(/em nộp bài nhiều phần này/).waitFor({ timeout: 10_000 })))
  await t.getByRole('button', { name: '📺 Chiếu lên TV' }).click()
  await tv.waitFor({ timeout: 10_000 })
  check('F12 TV: the set is one mark "🎒 Ôn tập cuối buổi (2 phần)"', (await tv.textContent()).includes('🎒 Ôn tập cuối buổi (2 phần)'))
  await t.keyboard.press('Escape')
  await tv.waitFor({ state: 'hidden', timeout: 5000 })

  await an.goto(`${BASE}/app`)
  await dueCard.waitFor({ timeout: 15_000 })
  check('F13 An (phone) home: the set is one line "còn 2/2 phần"; the page fits the screen',
    await ok(dueCard.getByText(/Ôn tập cuối buổi · còn 2\/2 phần/).waitFor({ timeout: 10_000 })) && await noHScroll(an))
  await openClass(an)
  await section.getByTestId('homework-set').waitFor({ timeout: 15_000 })
  check('F14 phone: the class page with the set card fits the screen', await noHScroll(an))
  await an.screenshot({ path: path.join(shots, 'F_student_phone.png'), fullPage: true })
} catch (err) {
  check('SCENARIO CRASHED', false, String(err).split('\n').slice(0, 3).join(' '))
  for (const [i, p] of pages.entries()) await p.screenshot({ path: path.join(shots, `CRASH_${i}.png`), fullPage: true }).catch(() => {})
}
// Refused writes asked for on purpose (no photo, score 11, deleting, past due) show up as "Failed to load resource".
const relevant = consoleErrors.filter((e) => !/Failed to load resource/.test(e))
check('Z1 no console errors', relevant.length === 0, relevant.slice(0, 3).join(' | '))
await browser.close()
const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} passed`)
process.exit(failed.length ? 1 : 0)
