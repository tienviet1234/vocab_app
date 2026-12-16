// Browser scenario: the weekly check (đợt 13 bước 4). Four children with two weeks of history put
// straight into the scenario's own database: An steady, Bình studies fewer days, Chi's accuracy
// drops, Dũng does nothing. The teacher sees "📉 3 em đang tụt" on the class card, the reasons in
// "📊 Theo dõi" (checked against the stored snapshot), every child's numbers, the record's
// "Kiểm tra từng tuần" + the Excel sheet; answers added later do not change a week already taken;
// a student is refused; phone 390px. Run via npm run e2e.
import { chromium } from 'playwright-core'
import path from 'node:path'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import { apiSignUp } from './helpers.mjs'

const XLSX = createRequire(path.resolve(import.meta.dirname, '../../package.json'))('xlsx')
// The scenario's own in-memory database (never a real one): to write last weeks' answers.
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
const stamp = Date.now().toString(36)

async function api(method, url, token, body) {
  const r = await fetch(`${BASE}/api${url}`, {
    method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  const json = await r.json().catch(() => ({}))
  return { status: r.status, data: json.data }
}

// Days in Vietnam time, computed here on their own (not with the app's code).
const DAY = 86_400_000
const todayVN = new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10)
const plus = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10)
const mondayOf = (day) => plus(day, -((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7))
const W = plus(mondayOf(todayVN), -7)
const P = plus(W, -7)
const dm = (day) => `${day.slice(8, 10)}/${day.slice(5, 7)}`
const LABEL = `${dm(W)}–${dm(plus(W, 6))}`

const browser = await chromium.launch({ channel: 'msedge', headless: true })
const consoleErrors = []
const pages = []
async function newPage(viewport) {
  const ctx = await browser.newContext({ viewport, locale: 'vi-VN', acceptDownloads: true })
  const page = await ctx.newPage()
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()) })
  page.on('pageerror', (e) => consoleErrors.push(String(e)))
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

try {
  // ── Setup: a class of 4, two weeks of history ───────────────────────
  const email = `tuan.${stamp}@test.vn`
  const teacher = (await api('POST', '/auth/teachers', null, { name: 'Cô Thu', email, password: 'matkhau123', inviteCode: 'GV-DEV' })).data.accessToken
  const cls = (await api('POST', '/classes', teacher, { name: 'Lớp Sóc Nâu' })).data
  const kids = {}
  for (const [key, name] of [['an', 'Nguyễn Văn An'], ['binh', 'Trần Thị Bình'], ['chi', 'Lê Minh Chi'], ['dung', 'Phạm Văn Dũng']]) {
    const s = await apiSignUp(BASE, { name, username: `${key}.tuan.${stamp}`, joinCode: cls.joinCode })
    kids[key] = { id: s.user.id, token: s.accessToken, name }
  }
  let n = 0
  const answers = (key, monday, weekdays, per, right) => weekdays.flatMap((i) => {
    const day = plus(monday, i)
    return Array.from({ length: per }, (_, k) => ({
      answerId: `wk-${stamp}-${n++}`, studentId: new mongoose.Types.ObjectId(kids[key].id), classId: new mongoose.Types.ObjectId(cls.id),
      wordId: new mongoose.Types.ObjectId(), lessonDate: day, day, mode: 'typing', correct: k < right, msSpent: 6_000, boxAfter: 1,
      word: 'cat', meaning: 'con mèo', given: 'cat', answeredAt: null, createdAt: new Date(Date.parse(`${day}T03:00:00Z`)),
    }))
  })
  const all = [0, 1, 2, 3, 4, 5, 6]
  await withDb(async (db) => {
    // Answers first, then the arrival date: the server's own hourly run never sees half of it.
    await db.collection('reviewlogs').insertMany([
      ...answers('an', P, all, 10, 9), ...answers('an', W, all, 10, 9),
      ...answers('binh', P, [0, 1, 2, 3, 4], 10, 9), ...answers('binh', W, [0, 1, 2, 3], 10, 9),
      ...answers('chi', P, all, 10, 9), ...answers('chi', W, all, 10, 5),
    ])
    const long = new Date(Date.now() - 60 * DAY)
    const ids = Object.values(kids).map((k) => new mongoose.Types.ObjectId(k.id))
    await db.collection('activitylogs').updateMany({ studentId: { $in: ids } }, { $set: { createdAt: long } })
    await db.collection('users').updateMany({ _id: { $in: ids } }, { $set: { createdAt: long } })
  })

  // ── Teacher: the class card, then "📊 Theo dõi" ─────────────────────
  const t = await newPage({ width: 1280, height: 900 })
  await login(t, email, 'matkhau123')
  check('W1 class card on the teacher\'s home: "📉 3 em đang tụt"', await ok(t.getByTestId('slipping-badge').getByText('📉 3 em đang tụt').waitFor({ timeout: 20_000 })))
  await t.getByText('Lớp Sóc Nâu').first().click()
  await t.getByRole('tab', { name: '📊 Theo dõi' }).click()
  const card = t.getByTestId('weekly-check')
  await card.waitFor({ timeout: 20_000 })
  check('W2 "📉 Kiểm tra tuần" of last week (Monday → Sunday)', await t.getByRole('heading', { name: `📉 Kiểm tra tuần ${LABEL}` }).isVisible(), LABEL)

  const shown = await t.getByTestId('weekly-slipping-row').evaluateAll((rows) => rows.map((r) => ({
    id: r.getAttribute('data-student'), name: r.querySelector('a').textContent, reasons: [...r.querySelectorAll('ul li')].map((li) => li.textContent),
  })))
  const stored = await withDb((db) => db.collection('weeklychecks').find({ classId: new mongoose.Types.ObjectId(cls.id), week: W }).toArray())
  const fromDb = Object.fromEntries(stored.map((c) => [String(c.studentId), c.reasons.map((r) => r.text)]))
  check('W3 the three slipping children with the right reasons; An is not there',
    shown.length === 3 && !shown.some((r) => r.id === kids.an.id)
    && JSON.stringify(shown.find((r) => r.id === kids.binh.id)?.reasons) === JSON.stringify(['3 ngày liền không học'])
    && JSON.stringify(shown.find((r) => r.id === kids.chi.id)?.reasons) === JSON.stringify(['Đúng 35/70 câu (50%), tuần trước 63/70 câu (90%)'])
    && JSON.stringify(shown.find((r) => r.id === kids.dung.id)?.reasons) === JSON.stringify(['Cả tuần không học']),
    JSON.stringify(shown.map((r) => [r.name, r.reasons])))
  check('W4 what the page says = the snapshot stored in the database (4 children, taken once)',
    stored.length === 4 && shown.every((r) => JSON.stringify(r.reasons) === JSON.stringify(fromDb[r.id])), `${stored.length} stored`)

  await card.getByRole('button', { name: /Xem số liệu cả lớp/ }).click()
  const table = t.getByTestId('weekly-table')
  const anRow = table.getByRole('row').filter({ hasText: 'Nguyễn Văn An' })
  check('W5 every child\'s numbers beside last week (An: 7/7 days, 63/70 right = 90%)',
    (await table.getByRole('row').count()) === 5 && await anRow.getByText('7/7 (tuần trước 7)').isVisible() && await anRow.getByText('63/70 câu (90%) · tuần trước 63/70 câu (90%)').isVisible())
  await t.screenshot({ path: path.join(shots, 'W_weekly_teacher.png'), fullPage: true })

  // ── Answers added afterwards do not change a week already taken ──────
  await withDb((db) => db.collection('reviewlogs').insertMany(answers('binh', W, [4, 5, 6], 10, 10)))
  await t.reload()
  await t.getByRole('tab', { name: '📊 Theo dõi' }).click()
  await t.getByTestId('weekly-check').waitFor({ timeout: 20_000 })
  check('W6 the week stays as it was taken (evidence): Bình still listed, nothing added',
    await t.getByTestId('weekly-slipping-row').filter({ hasText: 'Trần Thị Bình' }).getByText('3 ngày liền không học').isVisible()
    && await withDb((db) => db.collection('weeklychecks').countDocuments({ classId: new mongoose.Types.ObjectId(cls.id) })) === 4)

  // ── The record of one child ─────────────────────────────────────────
  await t.getByTestId('weekly-slipping-row').filter({ hasText: 'Lê Minh Chi' }).getByRole('link').click()
  await t.getByRole('heading', { name: 'Lê Minh Chi' }).waitFor({ timeout: 20_000 })
  const weeks = t.getByTestId('record-weeks')
  check('W7 the record: "📉 Kiểm tra từng tuần" with the week and the reason',
    await weeks.getByText(LABEL).isVisible() && await weeks.getByText('Đúng 35/70 câu (50%), tuần trước 63/70 câu (90%)').isVisible())
  const [download] = await Promise.all([t.waitForEvent('download', { timeout: 30_000 }), t.getByRole('button', { name: /Tải Excel/ }).click()])
  const file = path.join(shots, download.suggestedFilename())
  await download.saveAs(file)
  const sheet = XLSX.utils.sheet_to_json(XLSX.readFile(file).Sheets['Từng tuần'] ?? {}, { header: 1, defval: '' })
  check('W8 the Excel file has the "Từng tuần" sheet with the same row',
    sheet.length === 2 && sheet[1][0] === LABEL && sheet[1][1] === '7/7' && sheet[1][4] === 35 && sheet[1][5] === 70 && sheet[1][6] === '50%' && sheet[1][10] === 'Có' && String(sheet[1][11]).includes('Đúng 35/70 câu (50%)'), JSON.stringify(sheet[1]))

  // ── Students never see it ───────────────────────────────────────────
  check('W9 a student asking for it is refused', (await api('GET', `/classes/${cls.id}/weekly-checks`, kids.an.token)).status === 403)

  // ── Phone ───────────────────────────────────────────────────────────
  const m = await newPage({ width: 390, height: 844 })
  await login(m, email, 'matkhau123')
  await m.getByText('Lớp Sóc Nâu').first().click()
  await m.getByRole('tab', { name: '📊 Theo dõi' }).click()
  await m.getByTestId('weekly-check').waitFor({ timeout: 20_000 })
  check('W10 phone 390px: the card fits, no sideways scroll', await m.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
  await m.screenshot({ path: path.join(shots, 'W_weekly_phone.png'), fullPage: true })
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
