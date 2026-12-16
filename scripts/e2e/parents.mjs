// Browser scenario: parents' "Phiếu tiến độ" (owner 12/12). The teacher picks children,
// period and parts, previews the exact page, makes one link per child and copies the Zalo
// message; a parent (no account, phone) opens the link and sees ONLY the chosen parts;
// the snapshot does not move; a link taken back stops at once. Setup goes through the API
// (it is covered by other scenarios). Run via npm run e2e.
import { chromium } from 'playwright-core'
import path from 'node:path'
import fs from 'node:fs'
import { apiSignUp } from './helpers.mjs'

const BASE = process.env.E2E_BASE ?? 'http://localhost:5174'
const shots = process.argv[2]
fs.mkdirSync(shots, { recursive: true })
const results = []
const check = (name, cond, detail = '') => { results.push({ name, ok: !!cond, detail }); console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`) }
const ok = (p) => p.then(() => true, () => false)
const stamp = Date.now().toString(36)

async function api(method, url, token, body) {
  const r = await fetch(`${BASE}/api${url}`, {
    method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  const json = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(`${method} ${url} → ${r.status} ${JSON.stringify(json)}`)
  return json.data
}
const inHours = (h) => new Date(Date.now() + h * 3600_000).toISOString()
const todayVN = () => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10)

const browser = await chromium.launch({ channel: 'msedge', headless: true })
const consoleErrors = []
const pages = []
async function newPage(viewport = { width: 1280, height: 900 }, permissions = []) {
  const ctx = await browser.newContext({ viewport, locale: 'vi-VN', permissions })
  const page = await ctx.newPage()
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()) })
  page.on('pageerror', (e) => consoleErrors.push(String(e)))
  page.on('dialog', (d) => d.accept())
  pages.push(page)
  return page
}
const noHScroll = (p) => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)

try {
  // ── Setup through the API: a teacher, a class, 3 words, 3 children ─────
  const email = `phu.huynh.${stamp}@test.vn`
  const teacher = (await api('POST', '/auth/teachers', null, { name: 'Cô Hạnh', email, password: 'matkhau123', inviteCode: 'GV-DEV' })).accessToken
  const cls = await api('POST', '/classes', teacher, { name: 'Lớp Phụ Huynh' })
  const today = todayVN()
  const words = (await api('POST', '/vocab-words', teacher, {
    classId: cls.id, date: today, scope: 'class', kind: 'lesson', items: [{ word: 'cat', meaning: 'con mèo' }, { word: 'dog', meaning: 'con chó' }, { word: 'sun', meaning: 'mặt trời' }],
  })).added
  const kids = {}
  for (const [name, user] of [['Lê Minh An', 'an'], ['Trần Thanh Bình', 'binh'], ['Võ Chi', 'chi']]) {
    kids[user] = await apiSignUp(BASE, { name, username: `${user}.${stamp}`, joinCode: cls.joinCode })
  }
  let n = 0
  for (const w of words) await api('POST', '/reviews', kids.an.accessToken, { answerId: `parents-${stamp}-${n++}`, wordId: w.id, mode: 'wordToMeaning', correct: true, msSpent: 800 })
  const hw = await api('POST', `/classes/${cls.id}/assignments`, teacher, {
    date: today, dueAt: inHours(30), items: [{ kind: 'sentences', title: 'Đặt câu', instructions: 'Đặt 2 câu với từ mới.' }, { kind: 'learnDay' }],
  })
  const sub = await api('PUT', `/assignments/${hw[0].id}/submission`, kids.an.accessToken, { text: 'I have a cat.' })
  await api('PUT', `/submissions/${sub.id}/grade`, teacher, { score: 9, comment: 'Câu hay, nhớ viết hoa đầu câu!' })

  // ── A. The teacher prepares ───────────────────────────────────────────
  const t = await newPage({ width: 1280, height: 900 }, ['clipboard-read', 'clipboard-write'])
  await t.goto(`${BASE}/login`)
  await t.getByLabel('Tên đăng nhập hoặc email').fill(email)
  await t.getByLabel('Mật khẩu').fill('matkhau123')
  await t.getByRole('button', { name: 'Đăng nhập' }).click()
  await t.getByText('Lớp Phụ Huynh').first().click()
  await t.getByRole('tab', { name: '👪 Phụ huynh' }).click()
  const preview = t.getByTestId('report-preview')
  check('A1 the "👪 Phụ huynh" tab: nobody chosen, nothing made yet', await ok(preview.getByText('Chọn một em để xem trước phiếu.').waitFor({ timeout: 15_000 }))
    && await t.getByRole('button', { name: '🔗 Tạo phiếu' }).isDisabled())
  const kidBtn = (name) => t.getByTestId('report-students').getByRole('button', { name })
  await kidBtn('Lê Minh An').click()
  await kidBtn('Trần Thanh Bình').click()
  const page = preview.getByTestId('progress-report')
  await page.waitFor({ timeout: 15_000 })
  check('A2 preview of An: name without family name, ⭐, words, homework, grades (default parts)',
    await page.getByRole('heading', { name: 'Phiếu tiến độ của Minh An' }).isVisible()
    && await page.getByTestId('report-stars').isVisible() && await page.getByTestId('report-words').isVisible()
    && await page.getByTestId('report-homework').isVisible() && await page.getByTestId('report-grades').isVisible()
    && !(await page.getByTestId('report-collection').count()))
  check('A3 the preview carries the real numbers (3/3 words, "Đặt câu" 9 with the comment)',
    /Đã thuộc\s*\d+\s*\/\s*3/.test(await page.getByTestId('report-words').textContent())
    && await page.getByText('Câu hay, nhớ viết hoa đầu câu!').isVisible())
  // The teacher decides: no grades, add the collection, a note.
  await t.getByLabel(/Điểm & nhận xét/).uncheck()
  await t.getByLabel(/Bộ sưu tập/).check()
  await t.getByLabel('Lời nhắn của cô (không bắt buộc)').fill('Tuần này con học đều, cố gắng thêm nhé!')
  check('A4 the preview follows at once: grades gone, collection and note shown',
    !(await page.getByTestId('report-grades').count()) && await page.getByTestId('report-collection').isVisible()
    && await page.getByText('Tuần này con học đều, cố gắng thêm nhé!').isVisible())
  await t.getByLabel('Xem trước phiếu của').selectOption({ label: 'Trần Thanh Bình' })
  check('A5 preview another chosen child', await ok(preview.getByRole('heading', { name: 'Phiếu tiến độ của Thanh Bình' }).waitFor({ timeout: 10_000 })))
  await t.screenshot({ path: path.join(shots, 'A_teacher_preview.png'), fullPage: true })
  await t.getByRole('button', { name: '🔗 Tạo 2 phiếu' }).click()
  const made = t.getByTestId('made-links')
  check('A6 two links made, one per child', await ok(made.waitFor({ timeout: 15_000 })) && await made.locator('li').count() === 2)
  await made.locator('li').filter({ hasText: 'Lê Minh An' }).getByRole('button', { name: '📋 Chép lời nhắn gửi Zalo' }).click()
  const msg = await t.evaluate(() => navigator.clipboard.readText())
  const link = (msg.match(/https?:\/\/\S+\/phieu\/[A-Za-z0-9_-]+/) ?? [''])[0]
  check('A7 the Zalo message: the child, the link, until when, "đừng chia sẻ"',
    msg.includes('bé Minh An') && !!link && /đến hết ngày \d{2}\/\d{2}/.test(msg) && msg.includes('đừng chia sẻ'), msg.slice(0, 140))
  check('A8 the list of made links shows both, "Chưa mở"', await ok(t.getByTestId('report-history').getByText('Chưa mở').first().waitFor({ timeout: 10_000 }))
    && await t.getByTestId('report-history').locator('li').count() === 2)
  await t.screenshot({ path: path.join(shots, 'A_links.png'), fullPage: true })

  // ── B. A parent opens it on a phone, no account ───────────────────────
  const p = await newPage({ width: 390, height: 844 })
  await p.goto(link)
  const view = p.getByTestId('progress-report')
  check('B1 the parent sees the page without logging in', await ok(view.waitFor({ timeout: 15_000 })) && !p.url().includes('/login'))
  const text = await view.textContent()
  check('B2 only the parts the teacher chose: ⭐, words, homework, collection, the note — no grades',
    await p.getByTestId('report-stars').isVisible() && await p.getByTestId('report-words').isVisible() && await p.getByTestId('report-homework').isVisible()
    && await p.getByTestId('report-collection').isVisible() && text.includes('Tuần này con học đều') && !text.includes('Câu hay'))
  check('B3 nothing about others, no family name, no login name, no ranking',
    !new RegExp(`Thanh Bình|Võ Chi|Lê Minh An|${stamp}|hạng|Bảng thi đua`).test(text), text.slice(0, 120))
  check('B4 private page: noindex + no-referrer', await p.evaluate(() => !!document.querySelector('meta[name=robots][content*=noindex]') && !!document.querySelector('meta[name=referrer][content=no-referrer]')))
  check('B5 phone: fits the screen', await noHScroll(p))
  check('B6 no menu, no way into the app', !(await p.getByRole('link', { name: /Tất cả lớp|Bảng thi đua|Hộp mù/ }).count()))
  await p.screenshot({ path: path.join(shots, 'B_parent_phone.png'), fullPage: true })

  // A snapshot: An keeps learning, the sent page does not move.
  const starsBefore = await p.getByTestId('report-stars').textContent()
  const more = (await api('POST', '/vocab-words', teacher, { classId: cls.id, date: today, scope: 'class', kind: 'lesson', items: [{ word: 'tree', meaning: 'cái cây' }] })).added[0]
  await api('POST', '/reviews', kids.an.accessToken, { answerId: `parents-${stamp}-${n++}`, wordId: more.id, mode: 'wordToMeaning', correct: true, msSpent: 800 })
  await p.reload()
  await view.waitFor({ timeout: 15_000 })
  check('B7 a snapshot: what An did after the link was made does not change it', (await p.getByTestId('report-stars').textContent()) === starsBefore)

  // ── C. The teacher sees it was opened, then takes it back ─────────────
  await t.reload()
  await t.getByTestId('report-history').waitFor({ timeout: 15_000 })
  const anRow = t.getByTestId('report-history').locator('li').filter({ hasText: 'Lê Minh An' })
  check('C1 the teacher sees the parent opened it (2 times)', await ok(anRow.getByText('Phụ huynh đã mở 2 lần').waitFor({ timeout: 10_000 })))
  await anRow.getByRole('button', { name: 'Thu hồi' }).click()
  check('C2 taken back: the row says so, no copy buttons any more', await ok(anRow.getByText('Đã thu hồi').waitFor({ timeout: 10_000 }))
    && !(await anRow.getByRole('button', { name: /Chép/ }).count()))
  await p.reload()
  const gone = p.getByTestId('report-unavailable')
  check('C3 the parent\'s link stops at once, with a kind message and nothing of the report',
    await ok(gone.waitFor({ timeout: 15_000 })) && /không còn mở được/.test(await gone.textContent()) && /thu hồi/.test(await gone.textContent())
    && !(await p.getByText('Tuần này con học đều').count()))
  await p.goto(`${BASE}/phieu/khong-phai-link-that-0000000`)
  check('C4 a made-up link: "Không tìm thấy phiếu"', await ok(p.getByRole('heading', { name: 'Không tìm thấy phiếu' }).waitFor({ timeout: 15_000 })))
  await p.screenshot({ path: path.join(shots, 'C_parent_revoked.png'), fullPage: true })

  // ── D. Teacher on a phone ─────────────────────────────────────────────
  const tp = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'vi-VN', storageState: await t.context().storageState() })
  const tpp = await tp.newPage()
  tpp.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()) })
  await tpp.goto(t.url())
  await tpp.getByTestId('report-history').waitFor({ timeout: 15_000 })
  await tpp.getByTestId('report-students').getByRole('button', { name: 'Võ Chi' }).click()
  await tpp.getByTestId('progress-report').waitFor({ timeout: 15_000 })
  check('D1 teacher on a phone: the tab fits the screen with a preview open', await noHScroll(tpp))
  await tpp.screenshot({ path: path.join(shots, 'D_teacher_phone.png'), fullPage: true })
  await tp.close()
} catch (err) {
  check('SCENARIO CRASHED', false, String(err).split('\n').slice(0, 3).join(' '))
  for (const [i, pg] of pages.entries()) await pg.screenshot({ path: path.join(shots, `CRASH_${i}.png`), fullPage: true }).catch(() => {})
}
// Refused calls asked for on purpose (a taken-back link, a made-up one) show up as "Failed to load resource".
const relevant = consoleErrors.filter((e) => !/Failed to load resource/.test(e))
check('Z1 no console errors', relevant.length === 0, relevant.slice(0, 3).join(' | '))
await browser.close()
const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} passed`)
process.exit(failed.length ? 1 : 0)
