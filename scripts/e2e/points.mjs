// Browser scenario for phase 9: ⭐ points, the daily goal, the class "Bảng thi đua"
// (whole class, podium, TV mode, teacher on/off). Run via npm run e2e.
// The class is filled through the API (24 children with different points), then the
// screens are checked against what the API says.
import { chromium } from 'playwright-core'
import path from 'node:path'
import fs from 'node:fs'
import { answerCurrent, speechStub, apiSignUp } from './helpers.mjs'

const BASE = process.env.E2E_BASE ?? 'http://localhost:5174'
const shots = process.argv[2]
fs.mkdirSync(shots, { recursive: true })
const results = []
const check = (name, cond, detail = '') => { results.push({ name, ok: !!cond, detail }); console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`) }
const ok = (p) => p.then(() => true, () => false)
const stamp = Date.now().toString(36)
let n = 0
const newId = () => `e2e-${stamp}-${n++}`

async function call(method, url, token, body) {
  const res = await fetch(`${BASE}/api${url}`, {
    method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(`${method} ${url} → ${res.status} ${JSON.stringify(json).slice(0, 200)}`)
  return json.data
}

const WORDS = {
  cat: 'con mèo', dog: 'con chó', run: 'chạy', happy: 'vui', water: 'nước', book: 'quyển sách',
  apple: 'quả táo', sun: 'mặt trời', red: 'màu đỏ', fish: 'con cá', jump: 'nhảy', tree: 'cái cây',
}
// [name, distinct words right today, extra right answers] → ⭐ = 10 × distinct + 2 × extra.
// 12 distinct = the whole day right = a blind box (opened → that child's picture on the board).
const CLASS = [
  ['Nguyễn Minh Khang', 12, 15], ['Trần Gia Hân', 12, 10], ['Lê Bảo Châu', 12, 6], ['Phạm Đức Anh', 11, 0],
  ['Võ Ngọc Diệp', 10, 3], ['Đặng Quốc Huy', 9, 4], ['Bùi Khánh Linh', 9, 1], ['Hoàng Bảo Anh', 8, 2],
  ['Ngô Thảo Vy', 7, 5], ['Đỗ Tuấn Kiệt', 7, 0], ['Lý Gia Bảo', 6, 0], ['Mai Anh Thư', 6, 0],
  ['Trịnh Hoài Nam', 5, 2], ['Phan Ngọc Hà', 5, 0], ['Dương Minh Quân', 4, 3], ['Hồ Thanh Trúc', 4, 0],
  ['Tạ Đăng Khoa', 3, 1], ['Châu Mỹ Duyên', 3, 0], ['Vương Hữu Phúc', 2, 0], ['La Khánh An', 2, 0],
  ['Kiều Bảo Ngọc', 1, 0], ['Lâm Gia Huy', 0, 0], ['Quách Tú Anh', 0, 0], ['Cao Thiên Ân', 0, 0],
]
const ME = 'Hoàng Bảo Anh'

const browser = await chromium.launch({ channel: 'msedge', headless: true })
const consoleErrors = []
const pages = []
async function newPage(viewport = { width: 1280, height: 900 }, extra = {}) {
  const ctx = await browser.newContext({ viewport, locale: 'vi-VN', ...extra })
  await ctx.addInitScript(speechStub, {})
  const page = await ctx.newPage()
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()) })
  page.on('pageerror', (e) => consoleErrors.push(String(e)))
  page.on('dialog', (d) => d.accept())
  pages.push(page)
  return page
}
const noHScroll = (p) => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
const vi = (x) => Math.round(x).toLocaleString('vi-VN')
async function login(p, id, password) {
  await p.goto(`${BASE}/login`)
  await p.getByLabel('Tên đăng nhập hoặc email').fill(id)
  await p.getByLabel('Mật khẩu').fill(password)
  await p.getByRole('button', { name: 'Đăng nhập' }).click()
  await p.waitForURL(/\/app/, { timeout: 15_000 })
}
/** Every count-up on the page has landed on its real value. */
const countsLanded = (p) => p.evaluate(() => [...document.querySelectorAll('[data-value]')].every((el) => {
  const shown = el.querySelector('[aria-hidden="true"]')?.textContent ?? ''
  return shown === Number(el.getAttribute('data-value')).toLocaleString('vi-VN')
}))

try {
  // ── Setup through the API ────────────────────────────────────────────
  const email = `thu.${stamp}@test.vn`
  const teacher = (await call('POST', '/auth/teachers', null, { name: 'Cô Thu', email, password: 'matkhau123', inviteCode: 'GV-DEV' })).accessToken
  const cls = await call('POST', '/classes', teacher, { name: 'Lớp Sao Mai' })
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' })
  const added = (await call('POST', '/vocab-words', teacher, { classId: cls.id, date: today, scope: 'class', kind: 'lesson', items: Object.entries(WORDS).map(([word, meaning]) => ({ word, meaning })) })).added
  // A second lesson day with ONE word: answering it right earns that day's box → most children get a mascot picture.
  const yesterday = new Date(Date.now() - 86_400_000).toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' })
  const bonus = (await call('POST', '/vocab-words', teacher, { classId: cls.id, date: yesterday, scope: 'class', kind: 'lesson', items: [{ word: 'star', meaning: 'ngôi sao' }] })).added[0]
  const tokens = {}
  for (const [i, [name, distinct, extra]] of CLASS.entries()) {
    const s = await apiSignUp(BASE, { name, username: `hs${i}.${stamp}`, joinCode: cls.joinCode })
    tokens[name] = { token: s.accessToken, id: s.user.id, username: `hs${i}.${stamp}` }
    for (let k = 0; k < distinct + extra; k++) {
      await call('POST', '/reviews', s.accessToken, { answerId: newId(), wordId: added[k % distinct].id, mode: 'typing', correct: true, msSpent: 900 })
    }
    // Everyone with points except me and the podium gets the bonus word (+10 ⭐).
    if (distinct > 0 && distinct < 12 && name !== ME) await call('POST', '/reviews', s.accessToken, { answerId: newId(), wordId: bonus.id, mode: 'typing', correct: true, msSpent: 900 })
    const boxes = await call('GET', '/boxes', s.accessToken)
    for (const b of boxes.unopened) await call('POST', `/boxes/${b.id}/opening`, s.accessToken)
  }
  const api = await call('GET', `/classes/${cls.id}/leaderboard`, tokens[ME].token)
  const meRow = api.students.find((r) => r.id === tokens[ME].id)
  check('S1 the API: whole class (24), 10/2 ⭐ rule, me = 84 ⭐', api.students.length === 24 && meRow.total === 84 && api.students[0].total === 150, `${api.students[0].total} / ${meRow?.total}`)

  // ── Student: daily goal on the home page ─────────────────────────────
  const s = await newPage({ width: 390, height: 844 })
  await login(s, tokens[ME].username, '123456')
  const goal = s.getByTestId('daily-goal')
  check('G1 home: today 84 ⭐ against the goal 50 → reached', await ok(goal.waitFor({ timeout: 15_000 }))
    && await goal.getByRole('img', { name: 'Hôm nay 84 trên 50 sao' }).isVisible() && await goal.getByText('🎉 Em đã đạt mục tiêu hôm nay!').isVisible())
  check('G2 the week: 7 days, today reached', (await goal.getByRole('list', { name: 'Tuần này' }).locator('li').count()) === 7
    && (await goal.locator('li[aria-label$="đạt mục tiêu"]').count()) === 1)
  await s.screenshot({ path: path.join(shots, 'G_home_goal_mobile.png'), fullPage: true })
  await goal.getByRole('button', { name: '🎯 Đổi mục tiêu' }).click()
  await goal.getByRole('radio', { name: /Vừa sức/ }).click()
  check('G3 goal → 🐰 100: 16 ⭐ left, kept on the server', await ok(goal.getByText('Còn 16 ⭐ nữa là đạt!').waitFor({ timeout: 10_000 }))
    && (await call('GET', '/me/points', tokens[ME].token)).goal === 100)
  check('G4 home fits 390px', await noHScroll(s))

  // ── Student: the board ───────────────────────────────────────────────
  await s.getByRole('link', { name: /Bảng thi đua/ }).first().click()
  await s.getByRole('heading', { name: '🏆 Bảng thi đua' }).waitFor({ timeout: 15_000 })
  await s.waitForTimeout(1500)
  const myStrip = s.getByTestId('my-rank')
  check('B1 my place pinned on top, same rank as the API', (await myStrip.textContent()).includes(`Em đứng hạng ${meRow.rank}`), `rank ${meRow.rank}`)
  const podium = s.getByRole('list', { name: 'Bục vinh quang' }).locator('> li')
  const podiumNames = await podium.evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')))
  check('B2 podium shows 2nd · 1st · 3rd', podiumNames.join('|') === `Hạng nhì: ${api.students[1].name}|Hạng nhất: ${api.students[0].name}|Hạng ba: ${api.students[2].name}`, podiumNames.join('|'))
  check('B3 every other child has a tile (21), nobody left out', (await s.getByRole('list', { name: 'Các bạn trong lớp' }).locator('> li').count()) === 21)
  check('B4 count-up landed on the real numbers', await countsLanded(s))
  const zero = s.getByRole('listitem', { name: 'Cao Thiên Ân: chưa có sao' })
  check('B5 the week\'s best has 🌟; a child with 0 ⭐: no rank number, "Bắt đầu nào!" instead of a week sticker', await podium.nth(1).getByText('🌟 Ngôi sao tuần').isVisible()
    && !(await zero.getByText(/tuần này|#\d/).count()) && await zero.getByText('Bắt đầu nào!').isVisible())
  check('B6 mascot pictures for children who opened a box, "?" for the others (me + 3 with no ⭐)', (await s.getByRole('list', { name: 'Các bạn trong lớp' }).getByRole('img', { name: 'Linh vật chưa có' }).count()) === 4
    && (await podium.locator('svg[role="img"]:not([aria-label="Linh vật chưa có"])').count()) === 3)
  check('B7 board fits 390px', await noHScroll(s))
  check('B8 a student has no TV button', !(await s.getByRole('button', { name: '📺 Chiếu lên TV' }).count()))
  await s.screenshot({ path: path.join(shots, 'B_board_mobile.png'), fullPage: true })

  // ── Teacher: board, TV mode, on/off ──────────────────────────────────
  const t = await newPage({ width: 1440, height: 900 })
  await login(t, email, 'matkhau123')
  await t.getByText('Lớp Sao Mai').first().click()
  await t.getByRole('link', { name: /Bảng thi đua/ }).click()
  await t.getByRole('heading', { name: '🏆 Bảng thi đua' }).waitFor({ timeout: 15_000 })
  check('T1 teacher sees the whole board and that students see it', await t.getByText('👀 Học sinh đang xem được Bảng thi đua và Sân lớp.').isVisible() && !(await t.getByTestId('my-rank').count()))
  await t.waitForTimeout(1500)
  await t.screenshot({ path: path.join(shots, 'T_board_desktop.png'), fullPage: true })
  const tv = await newPage({ width: 1920, height: 1080 })
  await login(tv, email, 'matkhau123')
  await tv.goto(t.url())
  await tv.getByRole('button', { name: '📺 Chiếu lên TV' }).click()
  await tv.getByTestId('tv-board').waitFor({ timeout: 10_000 })
  await tv.waitForTimeout(1800)
  const fits = (p) => p.evaluate(() => [...document.querySelectorAll('[data-testid="tv-board"] li')].every((li) => {
    const r = li.getBoundingClientRect()
    return r.top >= 0 && r.left >= 0 && r.bottom <= window.innerHeight + 1 && r.right <= window.innerWidth + 1
  }))
  check('V1 TV 1920×1080: all 24 children on one screen, no scrolling', await fits(tv)
    && (await tv.getByTestId('tv-board').getByRole('list', { name: 'Các bạn trong lớp' }).locator('> li').count()) === 21)
  const smallest = await tv.evaluate(() => Math.min(...[...document.querySelectorAll('[data-testid="tv-board"] [data-value]')].map((e) => parseFloat(getComputedStyle(e.parentElement).fontSize))))
  check('V2 TV: star totals big enough to read from the back (≥ 28px at 1080p)', smallest >= 28, `${smallest}px`)
  check('V3 TV: counts landed', await countsLanded(tv))
  await tv.screenshot({ path: path.join(shots, 'V_tv_1080p.png') })
  await tv.setViewportSize({ width: 1280, height: 720 })
  await tv.waitForTimeout(400)
  check('V4 TV 1280×720 (old projector): still everyone on one screen', await fits(tv))
  await tv.screenshot({ path: path.join(shots, 'V_tv_720p.png') })
  await tv.keyboard.press('Escape')
  check('V5 Esc leaves the TV view', await ok(tv.getByTestId('tv-board').waitFor({ state: 'detached', timeout: 5000 })) && !tv.url().includes('tv=1'))

  await t.getByRole('button', { name: 'Ẩn với học sinh' }).click()
  check('O1 teacher hides the board', await ok(t.getByText(/Học sinh đang KHÔNG thấy Bảng thi đua và Sân lớp/).waitFor({ timeout: 10_000 })))
  await s.reload()
  check('O2 the student sees "Cô đang tạm ẩn", no names', await ok(s.getByRole('heading', { name: 'Cô đang tạm ẩn bảng thi đua' }).waitFor({ timeout: 10_000 }))
    && !(await s.getByText('Nguyễn Minh Khang').count()))
  await s.goto(s.url().replace(/\/leaderboard$/, ''))
  await s.getByTestId('daily-goal').waitFor({ timeout: 10_000 })
  check('O3 and no board button in the class while hidden', !(await s.getByRole('link', { name: /Bảng thi đua/ }).count()))
  await t.getByRole('button', { name: 'Cho học sinh xem' }).click()
  await t.getByText('👀 Học sinh đang xem được Bảng thi đua và Sân lớp.').waitFor({ timeout: 10_000 })
  await s.reload()
  check('O4 shown again: same points as before (nothing reset)', await ok(s.getByRole('link', { name: /Bảng thi đua/ }).waitFor({ timeout: 10_000 }))
    && (await call('GET', `/classes/${cls.id}/leaderboard`, tokens[ME].token)).students.find((r) => r.id === tokens[ME].id).total === 84)

  // ── Finish screen: today's ⭐ after a study session ───────────────────
  await s.getByRole('button', { name: /▶ Học 12 từ của ngày này/ }).click()
  for (let i = 0; i < 40; i++) {
    if (await s.getByRole('heading', { name: 'Xong buổi học!' }).isVisible()) break
    await answerCurrent(s, true, WORDS)
    await s.keyboard.press('Enter')
  }
  const stars = s.getByTestId('today-stars')
  await ok(stars.waitFor({ timeout: 20_000 }))
  const after = await call('GET', '/me/points', tokens[ME].token)
  check('F1 finish screen: today\'s ⭐ = the server\'s, goal 100 reached', after.todayPoints > 84 && (await stars.textContent()).includes(`Hôm nay em có ${vi(after.todayPoints)} ⭐`)
    && (await stars.textContent()).includes('Đã đạt mục tiêu'), `${after.todayPoints}`)
  await s.screenshot({ path: path.join(shots, 'F_finish_mobile.png'), fullPage: true })

  // ── Reduced motion: numbers right away, no animation ─────────────────
  const r = await newPage({ width: 390, height: 844 }, { reducedMotion: 'reduce' })
  await login(r, tokens['Lâm Gia Huy'].username, '123456')
  await r.goto(`${BASE}/app/classes/${cls.id}/leaderboard`)
  await r.getByTestId('my-rank').waitFor({ timeout: 15_000 })
  check('R1 reduced motion: final numbers at once; a 0-⭐ child is on the board with an invitation, not "hạng 22"', await countsLanded(r)
    && (await r.getByTestId('my-rank').textContent()).includes('Học 1 từ là em có ⭐ đầu tiên!'))
  const g = r.getByTestId('daily-goal')
  await r.goto(`${BASE}/app`)
  check('R2 0 ⭐ today: an invitation, not a failure', await ok(g.getByText('Học để nhận 50 ⭐ nhé!').waitFor({ timeout: 10_000 })))
} catch (err) {
  check('SCENARIO CRASHED', false, String(err).split('\n').slice(0, 3).join(' '))
  for (const [i, p] of pages.entries()) await p.screenshot({ path: path.join(shots, `CRASH_${i}.png`), fullPage: true }).catch(() => {})
}
const relevant = consoleErrors.filter((e) => !/ERR_INTERNET_DISCONNECTED|Failed to load resource/.test(e))
check('Z1 no console errors', relevant.length === 0, relevant.slice(0, 3).join(' | '))
await browser.close()
const failed = results.filter((x) => !x.ok)
console.log(`\n${results.length - failed.length}/${results.length} passed`)
process.exit(failed.length ? 1 : 0)
