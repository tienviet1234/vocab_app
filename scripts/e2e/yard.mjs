// Browser scenario: "Sân lớp" (15/12) — the class as walking mascots with app-written good
// news. 18 children, two of them active today (one opened a blind box). Checks the student
// view (phone), reduced motion, the teacher's TV mode and the on/off switch, against the API.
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
let n = 0
const newId = () => `yard-${stamp}-${n++}`

async function call(method, url, token, body) {
  const res = await fetch(`${BASE}/api${url}`, {
    method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(`${method} ${url} → ${res.status} ${JSON.stringify(json).slice(0, 200)}`)
  return json.data
}

const NAMES = [
  'Nguyễn Văn An', 'Trần Thị Bình', 'Lê Minh Châu', 'Phạm Đức Duy', 'Võ Ngọc Hà', 'Đặng Quốc Huy', 'Bùi Khánh Linh', 'Hoàng Bảo Ngọc',
  'Ngô Thảo Vy', 'Đỗ Tuấn Kiệt', 'Lý Gia Bảo', 'Mai Anh Thư', 'Trịnh Hoài Nam', 'Phan Ngọc Hân', 'Dương Minh Quân', 'Hồ Thanh Trúc',
  'Tạ Đăng Khoa', 'Châu Mỹ Duyên',
]
const WORDS = { cat: 'con mèo', dog: 'con chó', sun: 'mặt trời', red: 'màu đỏ', fish: 'con cá', tree: 'cái cây' }

const browser = await chromium.launch({ channel: 'msedge', headless: true })
const consoleErrors = []
const pages = []
async function newPage(viewport, extra = {}) {
  const ctx = await browser.newContext({ viewport, locale: 'vi-VN', ...extra })
  const page = await ctx.newPage()
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()) })
  page.on('pageerror', (e) => consoleErrors.push(String(e)))
  page.on('dialog', (d) => d.accept())
  pages.push(page)
  return page
}
async function login(p, id, password) {
  await p.goto(`${BASE}/login`)
  await p.getByLabel('Tên đăng nhập hoặc email').fill(id)
  await p.getByLabel('Mật khẩu').fill(password)
  await p.getByRole('button', { name: 'Đăng nhập' }).click()
  await p.waitForURL(/\/app/, { timeout: 15_000 })
}
const noHScroll = (p) => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
/**
 * Bubbles on screen now that cover another child's name tag, or stick out of the yard.
 * The walk is sideways only, so a clash seen at any moment is a clash in the layout.
 */
const bubbleClashes = (p, root = '') => p.evaluate((root) => {
  const yard = document.querySelector(`${root} [data-testid="yard"]`.trim()).getBoundingClientRect()
  const kids = [...document.querySelectorAll(`${root} [data-testid="yard-kid"]`.trim())]
  const out = []
  for (const k of kids) {
    const b = k.querySelector('.yard-bubble')
    if (!b) continue
    const r = b.getBoundingClientRect()
    if (r.left < yard.left - 1 || r.right > yard.right + 1) out.push(`${k.getAttribute('data-kid')} outside`)
    for (const o of kids) {
      if (o === k) continue
      const t = o.querySelector('[data-testid="yard-tag"]').getBoundingClientRect()
      if (r.left < t.right - 1 && t.left < r.right - 1 && r.top < t.bottom - 1 && t.top < r.bottom - 1) out.push(`${k.getAttribute('data-kid')} on ${o.getAttribute('data-kid')}`)
    }
  }
  return out
}, root)

/** Bubble text of every child on screen now: { id: text } (empty = no bubble). */
const bubblesNow = (p) => p.evaluate(() => Object.fromEntries([...document.querySelectorAll('[data-testid="yard-kid"]')].map((e) => [e.getAttribute('data-kid'), e.getAttribute('data-bubble')])))
const walkX = (p) => p.evaluate(() => [...document.querySelectorAll('[data-testid="yard-kid"] .yard-walk')].map((e) => e.getBoundingClientRect().x))

try {
  // ── Setup through the API ────────────────────────────────────────────
  const email = `san.${stamp}@test.vn`
  const teacher = (await call('POST', '/auth/teachers', null, { name: 'Cô Mai', email, password: 'matkhau123', inviteCode: 'GV-DEV' })).accessToken
  const cls = await call('POST', '/classes', teacher, { name: 'Lớp Ong Vàng' })
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' })
  const added = (await call('POST', '/vocab-words', teacher, { classId: cls.id, date: today, scope: 'class', kind: 'lesson', items: Object.entries(WORDS).map(([word, meaning]) => ({ word, meaning })) })).added
  const kids = []
  for (const [i, name] of NAMES.entries()) {
    const s = await apiSignUp(BASE, { name, username: `san${i}.${stamp}`, joinCode: cls.joinCode })
    kids.push({ name, token: s.accessToken, id: s.user.id, username: `san${i}.${stamp}` })
  }
  const [an, binh] = kids
  // An: the whole day right → a blind box, opened. Bình: 3 words.
  for (const w of added) await call('POST', '/reviews', an.token, { answerId: newId(), wordId: w.id, mode: 'typing', correct: true, msSpent: 800 })
  const boxes = await call('GET', '/boxes', an.token)
  for (const b of boxes.unopened) await call('POST', `/boxes/${b.id}/opening`, an.token)
  for (const w of added.slice(0, 3)) await call('POST', '/reviews', binh.token, { answerId: newId(), wordId: w.id, mode: 'typing', correct: true, msSpent: 800 })
  const api = await call('GET', `/classes/${cls.id}/yard`, teacher)
  const apiAn = api.kids.find((k) => k.id === an.id)
  check('S1 the API: 18 children; An opened a box, 6 words, studying now; Bình 3 words', api.kids.length === 18 && apiAn.facts.boxMascotId && apiAn.facts.wordsToday === 6
    && apiAn.facts.studyingNow && api.kids.find((k) => k.id === binh.id).facts.wordsToday === 3, JSON.stringify(apiAn.facts))
  const boxName = apiAn.mascotId

  // ── Student (Bình) on a phone ────────────────────────────────────────
  const s = await newPage({ width: 390, height: 844 })
  await login(s, binh.username, '123456')
  await s.goto(`${BASE}/app/classes/${cls.id}`)
  await s.getByRole('link', { name: '🏡 Sân lớp' }).click()
  await s.getByRole('heading', { name: '🏡 Sân lớp' }).waitFor({ timeout: 15_000 })
  await s.getByTestId('yard-kid').first().waitFor({ timeout: 10_000 })
  check('Y1 every child of the class is in the yard (18)', (await s.getByTestId('yard-kid').count()) === 18)
  check('Y2 my name tag says "(em)", short names only', await s.getByTestId('yard').getByText('Thị Bình (em)').isVisible()
    && !(await s.getByTestId('yard').getByText(/Nguyễn|Trần|Lê Minh/).count()))
  const seen = new Map()
  const clashes = []
  for (let i = 0; i < 4; i++) {
    for (const [id, text] of Object.entries(await bubblesNow(s))) if (text) seen.set(id, [...(seen.get(id) ?? []), text])
    await s.waitForTimeout(700) // the bubble's pop-in is over
    clashes.push(...await bubbleClashes(s))
    if (i < 3) await s.waitForTimeout(3900)
  }
  const quiet = kids.slice(2).map((k) => k.id)
  check('Y3 my good news is always on screen', (seen.get(binh.id) ?? []).length === 4 && seen.get(binh.id).every((t) => t === '📚 Học 3 từ hôm nay'), JSON.stringify(seen.get(binh.id)))
  check("Y4 An's news takes turns on screen: the box first", (seen.get(an.id) ?? []).some((t) => /^🎁 Vừa mở được .+!$/.test(t)), JSON.stringify(seen.get(an.id)))
  check('Y5 a child with nothing today never gets a bubble (no "chưa học")', quiet.every((id) => !seen.has(id)))
  const allText = [...seen.values()].flat().join(' ') + await s.locator('ul[aria-label="Các bạn ở sân lớp"]').textContent()
  check('Y6 never a score, a rank or a mistake; the screen-reader list says the same', !/điểm|hạng|sai|chưa học/.test(allText)
    && allText.includes('Văn An: 🎁 Vừa mở được') && allText.includes('Minh Châu: đang dạo sân'))
  check('Y7 "đang học": a pencil over An and me, "2 bạn đang học"', (await s.locator('[data-studying="1"]').count()) === 2
    && await s.getByTestId('yard-live').getByText('2 bạn đang học').isVisible())
  const x1 = await walkX(s)
  await s.waitForTimeout(1200)
  const x2 = await walkX(s)
  check('Y8 the children walk around', x1.filter((x, i) => Math.abs(x - x2[i]) > 1).length >= 12, `${x1.filter((x, i) => Math.abs(x - x2[i]) > 1).length}/18 moved`)
  const tags = await s.evaluate(() => {
    const yard = document.querySelector('[data-testid="yard"]').getBoundingClientRect()
    const rects = [...document.querySelectorAll('[data-testid="yard-tag"]')].map((t) => t.getBoundingClientRect())
    const inside = rects.every((r) => r.left >= yard.left - 1 && r.right <= yard.right + 1)
    let overlaps = 0
    for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) {
      const a = rects[i], b = rects[j]
      if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) overlaps++
    }
    // No other child's body on a name tag (bubbles may pass over, they take turns).
    const kids = [...document.querySelectorAll('[data-testid="yard-kid"]')]
    let covered = 0
    for (const k of kids) {
      const tag = k.querySelector('[data-testid="yard-tag"]').getBoundingClientRect()
      for (const o of kids) {
        if (o === k) continue
        const b = o.querySelector('[data-testid="yard-body"]').getBoundingClientRect()
        // The drawing fills the middle ~70% of its box.
        const l = b.left + b.width * 0.15, r = b.right - b.width * 0.15, t = b.top + b.height * 0.15
        if (tag.left < r && l < tag.right && tag.top < b.bottom && t < tag.bottom) covered++
      }
    }
    return { inside, overlaps, covered }
  })
  check('Y9 every name tag inside the yard, none on another, none hidden behind a child; no sideways scroll at 390px',
    tags.inside && tags.overlaps === 0 && tags.covered === 0 && await noHScroll(s), JSON.stringify(tags))
  check('Y9b no good-news bubble ever covers another child\'s name, none sticks out of the yard', clashes.length === 0, JSON.stringify(clashes))
  await s.screenshot({ path: path.join(shots, 'Y_yard_mobile.png'), fullPage: true })

  // ── Reduced motion: everyone stands still ───────────────────────────
  const r = await newPage({ width: 390, height: 844 }, { reducedMotion: 'reduce' })
  await login(r, kids[5].username, '123456')
  await r.goto(`${BASE}/app/classes/${cls.id}/yard`)
  await r.getByTestId('yard-kid').first().waitFor({ timeout: 15_000 })
  check('R1 reduced motion: no walking, no hopping', await r.evaluate(() => [...document.querySelectorAll('.yard-walk, .yard-bob, .yard-hop, .yard-cloud')].every((e) => getComputedStyle(e).animationName === 'none')))

  // ── Teacher: the TV ─────────────────────────────────────────────────
  const t = await newPage({ width: 1920, height: 1080 })
  await login(t, email, 'matkhau123')
  await t.getByText('Lớp Ong Vàng').first().click()
  await t.getByRole('link', { name: /Sân lớp/ }).click()
  await t.getByRole('heading', { name: '🏡 Sân lớp' }).waitFor({ timeout: 15_000 })
  check('T1 teacher: the switch says students see the board and the yard', await t.getByText('👀 Học sinh đang xem được Bảng thi đua và Sân lớp.').isVisible())
  await t.getByRole('button', { name: '📺 Chiếu lên TV' }).click()
  await t.getByTestId('tv-yard').waitFor({ timeout: 10_000 })
  await t.waitForTimeout(800)
  const tv = await t.evaluate(() => {
    const tags = [...document.querySelectorAll('[data-testid="tv-yard"] [data-testid="yard-kid"] [data-testid="yard-tag"]')]
    return {
      n: tags.length,
      inside: tags.every((e) => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight }),
      bubbles: [...document.querySelectorAll('[data-testid="tv-yard"] [data-testid="yard-kid"]')].filter((e) => e.getAttribute('data-bubble')).length,
      fontMin: Math.min(...tags.map((e) => parseFloat(getComputedStyle(e).fontSize))),
    }
  })
  check('T2 TV: all 18 on one screen, readable from the back (name ≥ 18px), both children with news shown', tv.n === 18 && tv.inside && tv.fontMin >= 18 && tv.bubbles === 2, JSON.stringify(tv))
  const tvClash = await bubbleClashes(t, '[data-testid="tv-yard"]')
  check('T2b TV: no bubble on another child\'s name', tvClash.length === 0, JSON.stringify(tvClash))
  check('T3 TV header: class name + live count', await t.getByRole('heading', { name: '🏡 Sân lớp · Lớp Ong Vàng' }).isVisible() && await t.getByTestId('tv-yard').getByTestId('yard-live').isVisible())
  await t.screenshot({ path: path.join(shots, 'Y_yard_tv.png') })
  await t.keyboard.press('Escape')
  check('T4 Esc leaves the TV view', await ok(t.getByTestId('tv-yard').waitFor({ state: 'detached', timeout: 5000 })))
  await t.setViewportSize({ width: 1280, height: 900 })
  await t.screenshot({ path: path.join(shots, 'Y_yard_teacher_desktop.png'), fullPage: true })

  // ── Teacher closes it: students see a kind message ──────────────────
  await t.getByRole('button', { name: 'Ẩn với học sinh' }).click()
  await t.getByText(/Học sinh đang KHÔNG thấy Bảng thi đua và Sân lớp/).waitFor({ timeout: 10_000 })
  await s.reload()
  check('O1 hidden: the student sees "Cô đang tạm đóng sân lớp", nobody in it', await ok(s.getByText('Cô đang tạm đóng sân lớp').waitFor({ timeout: 10_000 })) && !(await s.getByTestId('yard-kid').count()))
  await s.goto(`${BASE}/app/classes/${cls.id}`)
  check('O2 hidden: no "Sân lớp" button on the class page', await ok(s.getByRole('heading', { name: 'Lớp Ong Vàng' }).waitFor({ timeout: 10_000 })) && !(await s.getByRole('link', { name: '🏡 Sân lớp' }).count()))
  await t.getByRole('button', { name: 'Cho học sinh xem' }).click()
  await t.getByText('👀 Học sinh đang xem được Bảng thi đua và Sân lớp.').waitFor({ timeout: 10_000 })
  check('O3 opened again', true, boxName)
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
