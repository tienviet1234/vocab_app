// DEMO, not a test: a slowed-down walk through every feature, for the owner to watch.
// Made-up teacher / students on the e2e in-memory database — never the real app.
// Run: E2E_ONLY=tour npm run e2e (visible) · TOUR_RECORD=<dir> also records every page,
// hidden, and writes <dir>/segments.json for tourVideo.mjs to cut into one video.
// Each chapter is independent: a step that fails is logged and the tour goes on.
import { chromium } from 'playwright-core'
import { answerCurrent } from './helpers.mjs'

const BASE = process.env.E2E_BASE ?? 'http://localhost:5174'
const stamp = Date.now().toString(36)
const WORDS = { cat: 'con mèo', dog: 'con chó', apple: 'quả táo', book: 'quyển sách', run: 'chạy', happy: 'vui vẻ' }
const WORD_OF = Object.fromEntries(Object.entries(WORDS).map(([w, m]) => [m, w]))
const POS = { cat: 'Danh từ (n)', dog: 'Danh từ (n)', apple: 'Danh từ (n)', book: 'Danh từ (n)', run: 'Động từ (v)', happy: 'Tính từ (adj)' }
const CLASS = 'Lớp Demo'
const PICTURES = {} // emoji → word, read from the teacher's list once the emoji are attached

import path from 'node:path'
import fs from 'node:fs'
const REC = process.env.TOUR_RECORD ? path.resolve(process.env.TOUR_RECORD) : null
const hidden = process.env.TOUR_HEADLESS === '1' || !!REC
const browser = await chromium.launch({ channel: 'msedge', headless: hidden, slowMo: process.env.TOUR_HEADLESS === '1' ? 0 : 150 })
const pages = {} // role → { page, start } (start = when its recording began)
const segments = [] // { role, name, start, end } in seconds of that role's recording
// The real voice reads aloud; what it read is noted so the tour can answer listening questions.
function recordSpeech() {
  window.__spoken = []
  const synth = window.speechSynthesis
  if (!synth) return
  const speak = synth.speak.bind(synth)
  synth.speak = (u) => { window.__spoken.push({ text: u.text, lang: u.lang }); speak(u) }
}
async function newPage(viewport, permissions = [], role = 't') {
  const ctx = await browser.newContext({ viewport, locale: 'vi-VN', acceptDownloads: true, permissions, ...(REC ? { recordVideo: { dir: path.join(REC, role), size: viewport } } : {}) })
  await ctx.addInitScript(recordSpeech)
  const start = Date.now()
  const page = await ctx.newPage()
  page.on('dialog', (d) => d.accept())
  pages[role] = { page, start }
  return page
}
const wait = (p, ms) => p.waitForTimeout(ms)
/** Slowly down the page and back up, so everything on it is seen. */
async function tourScroll(p, ms = 5000) {
  const h = await p.evaluate(() => document.documentElement.scrollHeight - window.innerHeight)
  if (h <= 0) return wait(p, 1500)
  const steps = Math.max(2, Math.ceil(ms / 500))
  for (let i = 1; i <= steps; i++) {
    await p.evaluate((y) => window.scrollTo({ top: y, behavior: 'smooth' }), (h * i) / steps)
    await wait(p, 500)
  }
  await wait(p, 800)
  await p.evaluate(() => window.scrollTo({ top: 0, behavior: 'smooth' }))
  await wait(p, 800)
}
/** Which window a chapter is about: Bé Na's phone, the parent's phone, or the teacher. */
const roleOf = (name) => (/^\d+\. Bé Na/.test(name) ? 's' : /Phụ huynh mở/.test(name) ? 'p' : 't')
async function chapter(name, fn) {
  console.log(`▶ ${name}`)
  const role = roleOf(name)
  const from = Date.now()
  try { await fn() } catch (err) { console.log(`  (bỏ qua phần còn lại của "${name}": ${String(err).split('\n')[0]})`) }
  const p = pages[role]
  if (p) segments.push({ role, name, start: Math.max(0, (from - p.start) / 1000), end: (Date.now() - p.start) / 1000 })
}
const PHONE = { width: 390, height: 800 }
const DESK = { width: 1280, height: 780 }

const t = await newPage(DESK, ['clipboard-read', 'clipboard-write'], 't')
let classUrl = ''
let code = ''

await chapter('1. Cô đăng ký, tạo lớp', async () => {
  await t.goto(`${BASE}/register`)
  await wait(t, 1200)
  await t.getByLabel('Họ tên').fill('Cô Demo')
  await t.getByLabel('Email').fill(`co.demo.${stamp}@demo.vn`)
  await t.getByLabel('Mật khẩu').fill('matkhau123')
  await t.getByLabel('Mã mời giáo viên').fill('GV-DEV')
  await t.getByRole('button', { name: 'Tạo tài khoản' }).click()
  await wait(t, 1500)
  await t.getByRole('button', { name: '+ Tạo lớp mới' }).first().click()
  await t.getByLabel('Tên lớp').fill(CLASS)
  await t.getByRole('button', { name: 'Tạo lớp', exact: true }).click()
  await wait(t, 1200)
  await t.getByText(CLASS).first().click()
  await t.waitForURL(/\/app\/classes\/[a-f0-9]{24}$/, { timeout: 15_000 })
  classUrl = t.url()
})

await chapter('2. Cô nhập từ của buổi (app tự điền phiên âm + loại từ), gắn hình', async () => {
  await t.getByRole('tab', { name: '📋 Dán nhiều từ' }).first().click()
  await t.locator('textarea').first().pressSequentially(Object.entries(WORDS).map(([w, m]) => `${w} - ${m}`).join('\n'), { delay: 25 })
  await wait(t, 800)
  await t.getByRole('button', { name: `Lưu ${Object.keys(WORDS).length} từ` }).click()
  await wait(t, 2500)
  const emoji = t.getByRole('button', { name: /Gắn emoji gợi ý/ })
  if (await emoji.isVisible()) { await wait(t, 1500); await emoji.click(); await wait(t, 2000) }
  for (const w of Object.keys(WORDS)) {
    const pic = t.locator('li').filter({ has: t.getByText(w, { exact: true }) }).first().getByTestId('word-picture')
    if (await pic.count()) PICTURES[(await pic.first().textContent()).trim()] = w
  }
  await tourScroll(t)
})

await chapter('3. Cô xem loại từ & nhóm', async () => {
  await t.getByRole('tab', { name: '🧩 Loại từ & nhóm' }).click()
  await wait(t, 1500)
  await tourScroll(t, 3000)
})

await chapter('4. Cô giao bài tập', async () => {
  await t.getByRole('tab', { name: '📝 Bài tập' }).click()
  const tiles = t.getByTestId('kind-tiles')
  await tiles.waitFor({ timeout: 15_000 })
  await wait(t, 1200)
  await tiles.getByRole('button', { name: /Học hết từ của buổi/ }).click()
  await wait(t, 800)
  await tiles.getByRole('button', { name: /Viết câu trong app/ }).click()
  await wait(t, 800)
  await t.getByLabel('Đề bài').pressSequentially('Đặt 2 câu với từ mới của buổi.', { delay: 30 })
  await wait(t, 800)
  await t.getByRole('button', { name: /^📝 Giao \d+ bài$/ }).click()
  await wait(t, 2000)
  await tourScroll(t, 3000)
})

await chapter('5. Cô lấy mã lớp', async () => {
  await t.getByRole('tab', { name: /Học sinh & mã lớp/ }).click()
  code = (await t.getByTestId('join-code').textContent()).trim()
  await wait(t, 2500)
  // A second, made-up classmate who has not studied yet (shows up in "Theo dõi" as one to nudge).
  await fetch(`${BASE}/api/auth/students`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Bé Tí', username: `be.ti.${stamp}`, password: '123456', joinCode: code }),
  })
})

const s = await newPage(PHONE, [], 's')
await chapter('6. Bé Na vào lớp bằng mã (trên điện thoại)', async () => {
  await s.goto(`${BASE}/join?code=${code}`)
  await wait(s, 1200)
  await s.getByLabel('Họ tên của em').fill('Bé Na')
  await s.getByLabel('Tên đăng nhập').fill(`be.na.${stamp}`)
  await s.getByLabel('Mật khẩu', { exact: true }).fill('123456')
  await s.getByLabel('Nhập lại mật khẩu').fill('123456')
  await s.getByRole('button', { name: 'Tạo tài khoản và vào lớp' }).click()
  await s.getByText(CLASS).first().waitFor({ timeout: 15_000 })
  await wait(s, 1500)
  await tourScroll(s, 3000)
})
const openClass = async () => {
  await s.goto(`${BASE}/app`)
  for (let i = 0; i < 3; i++) {
    await s.getByText(CLASS).last().click()
    if (await s.waitForURL(/\/app\/classes\/[a-f0-9]{24}$/, { timeout: 5000 }).then(() => true, () => false)) break
  }
  await wait(s, 1200)
}

await chapter('7. Bé Na học từ của buổi (thẻ, chọn nghĩa, gõ từ, nghe...)', async () => {
  await openClass()
  await s.getByRole('button', { name: /▶ Học \d+ từ của ngày này/ }).click()
  for (let i = 0; i < 40; i++) {
    if (await s.getByRole('heading', { name: 'Xong buổi học!' }).isVisible()) break
    await wait(s, 700)
    await answerCurrent(s, i % 5 !== 1, WORDS, PICTURES)
    await wait(s, 1100)
    await s.getByRole('button', { name: 'Tiếp →' }).click()
  }
  await wait(s, 2500)
  await tourScroll(s, 3000)
})

await chapter('8. Bé Na xếp loại từ', async () => {
  await openClass()
  await s.getByRole('button', { name: /🧩 Xếp loại từ/ }).click()
  for (let i = 0; i < 14; i++) {
    const done = s.getByRole('heading', { name: 'Xong bài xếp loại từ!' })
    await s.getByTestId('sort-word').or(done).first().waitFor({ timeout: 15_000 })
    if (await done.isVisible()) break
    const word = (await s.getByTestId('sort-word').textContent()).trim()
    await wait(s, 900)
    const btn = s.getByRole('button', { name: POS[word] ?? 'Danh từ (n)' })
    await ((await btn.count()) ? btn : s.getByRole('button', { name: /\((n|v|adj|adv)\)$/ }).first()).click()
    await wait(s, 1300)
    await s.getByRole('button', { name: 'Tiếp →' }).click()
  }
  await wait(s, 2500)
})

await chapter('9. Bé Na luyện nghe & gõ', async () => {
  await openClass()
  const listen = s.getByRole('button', { name: '🎧 Nghe & gõ' })
  if (!(await listen.isVisible())) { console.log('  (máy không có giọng tiếng Anh — bỏ qua)'); return }
  await listen.click()
  for (let i = 0; i < 4; i++) {
    await wait(s, 1500)
    await answerCurrent(s, true, WORDS, PICTURES)
    await wait(s, 1300)
    await s.getByRole('button', { name: 'Tiếp →' }).click()
  }
  await s.getByRole('button', { name: '← Thoát' }).click().catch(() => {})
  await wait(s, 1200)
})

await chapter('10. Bé Na luyện từ khó', async () => {
  await openClass()
  const hard = s.getByRole('button', { name: /😣 Luyện \d+ từ khó/ })
  if (!(await hard.isVisible())) return
  await hard.click()
  for (let i = 0; i < 12; i++) {
    if (await s.getByRole('heading', { name: 'Xong buổi học!' }).isVisible()) break
    await wait(s, 700)
    await answerCurrent(s, true, WORDS, PICTURES)
    await wait(s, 1000)
    await s.getByRole('button', { name: 'Tiếp →' }).click()
  }
  await wait(s, 2000)
})

await chapter('11. Bé Na ôn nhanh 60 giây', async () => {
  await openClass()
  await s.getByRole('button', { name: '⚡ Ôn nhanh 60 giây' }).click()
  await wait(s, 1500)
  await s.getByRole('button', { name: 'Bắt đầu!' }).click()
  const options = s.locator('button:has(span.rounded-lg)')
  for (let i = 0; i < 80; i++) {
    if (await s.getByRole('heading', { name: 'Hết giờ!' }).isVisible()) break
    const prompt = s.getByTestId('speed-prompt')
    if (!(await prompt.isVisible())) { await wait(s, 300); continue }
    const text = (await prompt.textContent()).trim()
    const label = await s.locator('.font-extrabold', { hasText: /Nghĩa của từ|Từ nào có nghĩa là/ }).first().textContent()
    const want = label.includes('Nghĩa của từ') ? WORDS[text] : WORD_OF[text]
    const texts = (await options.allTextContents()).map((x) => x.slice(1).trim())
    const pick = i % 6 === 4 ? texts.find((x) => x !== want) : want
    if (texts.includes(pick)) await options.nth(texts.indexOf(pick)).click().catch(() => {})
    await wait(s, 900)
  }
  await s.getByRole('heading', { name: 'Hết giờ!' }).waitFor({ timeout: 70_000 })
  await wait(s, 3000)
})

await chapter('12. Bé Na làm bài tập: viết câu và nộp', async () => {
  await openClass()
  const section = s.getByTestId('class-homework')
  await section.waitFor({ timeout: 15_000 })
  await section.scrollIntoViewIfNeeded()
  await wait(s, 1500)
  await section.getByRole('link').filter({ hasText: 'Viết bài' }).first().click()
  await wait(s, 1200)
  await s.getByLabel('Bài của em').pressSequentially('I have a cat.\nThe apple is red.', { delay: 40 })
  await wait(s, 800)
  await s.getByRole('button', { name: '📤 Nộp bài' }).click()
  await wait(s, 2500)
})

await chapter('13. Bé Na xem ⭐, mục tiêu mỗi ngày, bảng thi đua', async () => {
  await s.goto(`${BASE}/app`)
  const goal = s.getByTestId('daily-goal')
  await goal.waitFor({ timeout: 15_000 })
  await wait(s, 2000)
  await goal.getByRole('button', { name: '🎯 Đổi mục tiêu' }).click()
  await wait(s, 1200)
  await goal.getByRole('radio', { name: /Vừa sức/ }).click()
  await wait(s, 1500)
  await tourScroll(s, 3000)
  await s.getByRole('link', { name: /Bảng thi đua/ }).first().click()
  await wait(s, 2000)
  await tourScroll(s, 3000)
})

await chapter('14. Bé Na bóc hộp quà', async () => {
  await s.goto(`${BASE}/app/boxes`)
  await wait(s, 1500)
  for (let i = 0; i < 3; i++) {
    const open = s.getByRole('button', { name: /^Bóc hộp/ }).first()
    if (!(await open.isVisible())) break
    await open.click()
    await wait(s, 1000)
    await s.getByRole('button', { name: '✨ Bóc hộp!' }).click()
    await wait(s, 3500)
    await s.getByRole('button', { name: 'Tuyệt!' }).click()
    await wait(s, 1200)
  }
  await tourScroll(s, 3000)
})

await chapter('15. Cô xem bảng bài tập và chấm bài', async () => {
  await t.bringToFront()
  await t.goto(classUrl)
  await t.getByRole('tab', { name: '📝 Bài tập' }).click()
  const board = t.getByTestId('homework-board')
  await board.waitFor({ timeout: 15_000 })
  await board.scrollIntoViewIfNeeded()
  await wait(t, 2500)
  await board.getByRole('button', { name: /mở bài .*của Bé Na/ }).first().click()
  const sub = t.getByTestId('submission').first()
  await sub.waitFor({ timeout: 15_000 })
  await wait(t, 1500)
  await sub.getByRole('button', { name: '9', exact: true }).click()
  await sub.getByLabel('Lời nhận xét cho em').pressSequentially('Câu đúng rồi, nhớ viết hoa đầu câu nhé!', { delay: 30 })
  await sub.getByRole('button', { name: 'Lưu điểm' }).click()
  await wait(t, 2500)
})

await chapter('16. Cô theo dõi cả lớp', async () => {
  await t.goto(`${classUrl}?tab=monitoring`)
  await wait(t, 2500)
  await tourScroll(t, 4000)
})

await chapter('17. Cô xem hồ sơ học tập của Bé Na', async () => {
  await t.goto(`${classUrl}?tab=records`)
  await wait(t, 2000)
  await tourScroll(t, 3000)
  await t.getByTestId('record-students').getByRole('link', { name: /Bé Na/ }).click()
  await t.getByTestId('student-record').waitFor({ timeout: 15_000 })
  await wait(t, 2000)
  const first = t.getByTestId('record-session').first()
  await first.scrollIntoViewIfNeeded()
  await first.getByRole('button', { name: '▼ Xem từng câu' }).click()
  await wait(t, 2500)
  const hw = t.getByTestId('record-homework')
  if (await hw.count()) { await hw.scrollIntoViewIfNeeded(); await hw.locator('summary').first().click().catch(() => {}); await wait(t, 2000) }
  await tourScroll(t, 6000)
  await t.getByRole('button', { name: /Tải Excel/ }).click()
  await wait(t, 3000)
})

await chapter('18. Cô chiếu bảng thi đua lên TV', async () => {
  await t.goto(`${classUrl}/leaderboard`)
  await wait(t, 2500)
  await t.getByRole('button', { name: '📺 Chiếu lên TV' }).click()
  await wait(t, 5000)
  await t.keyboard.press('Escape')
  await wait(t, 1200)
})

let reportLink = ''
await chapter('19. Cô tạo phiếu tiến độ gửi phụ huynh', async () => {
  await t.goto(`${classUrl}?tab=parents`)
  await wait(t, 1500)
  await t.getByTestId('report-students').getByRole('button', { name: 'Bé Na' }).click()
  await wait(t, 2500)
  await tourScroll(t, 4000)
  await t.getByRole('button', { name: /🔗 Tạo (1 )?phiếu/ }).click()
  const made = t.getByTestId('made-links')
  await made.waitFor({ timeout: 15_000 })
  await wait(t, 1500)
  await made.locator('li').first().getByRole('button', { name: '📋 Chép lời nhắn gửi Zalo' }).click()
  const msg = await t.evaluate(() => navigator.clipboard.readText())
  reportLink = (msg.match(/https?:\/\/\S+\/phieu\/[A-Za-z0-9_-]+/) ?? [''])[0]
  await wait(t, 1500)
})

await chapter('20. Phụ huynh mở phiếu trên điện thoại', async () => {
  const parent = await newPage(PHONE, [], 'p')
  await parent.goto(reportLink.replace(/^https?:\/\/[^/]+/, BASE))
  await wait(parent, 2500)
  await tourScroll(parent, 7000)
})

if (REC) {
  // Videos are finished when their window closes.
  const files = {}
  for (const [role, { page }] of Object.entries(pages)) { await page.context().close(); files[role] = await page.video().path() }
  fs.writeFileSync(path.join(REC, 'segments.json'), JSON.stringify({ files, segments }, null, 2))
  console.log(`✔ Đã quay xong: ${segments.length} phần → ${path.join(REC, 'segments.json')}`)
  await browser.close()
} else {
  console.log('✔ Hết lượt chạy demo — cửa sổ tự đóng sau 15 giây.')
  await new Promise((r) => setTimeout(r, 15_000))
  await browser.close()
}
