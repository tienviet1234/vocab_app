// Browser scenario: "Em tự học" (đợt 13 bước 5). An has a promise of the last days (history put
// straight into the scenario's own database), makes a new one, keeps it by studying for real,
// promises to listen to a lesson day, stops one made by mistake, and hands in a photo without
// being asked. The teacher sees the badge, looks, scores, comments; the record and the Excel file
// say the same. Every number is checked against the database, worked out here on its own.
// ⭐ and boxes must not move because of any of it. Phone 390px. Run via npm run e2e.
import { chromium } from 'playwright-core'
import path from 'node:path'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import { answerCurrent, apiSignUp, speechStub } from './helpers.mjs'

const XLSX = createRequire(path.resolve(import.meta.dirname, '../../package.json'))('xlsx')
const mongoose = createRequire(path.resolve(import.meta.dirname, '../../server/package.json'))('mongoose')
const oid = (s) => new mongoose.Types.ObjectId(s)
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
let n = 0

async function api(method, url, token, body) {
  const r = await fetch(`${BASE}/api${url}`, {
    method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  const json = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(`${method} ${url} → ${r.status} ${JSON.stringify(json)}`)
  return json.data
}

// Days in Vietnam time, computed here on their own (not with the app's code).
const DAY = 86_400_000
const vnDay = (ms) => new Date(ms + 7 * 3_600_000).toISOString().slice(0, 10)
const today = vnDay(Date.now())
const plus = (day, k) => new Date(Date.parse(`${day}T00:00:00Z`) + k * DAY).toISOString().slice(0, 10)
const dm = (day) => `${day.slice(8, 10)}/${day.slice(5, 7)}`
const WORDS = { cat: 'con mèo', dog: 'con chó', sun: 'mặt trời', book: 'quyển sách', tree: 'cái cây', fish: 'con cá' }

const browser = await chromium.launch({ channel: 'msedge', headless: true })
const consoleErrors = []
const pages = []
const asked = []
async function newPage(viewport = { width: 1280, height: 900 }) {
  const ctx = await browser.newContext({ viewport, locale: 'vi-VN', acceptDownloads: true })
  const page = await ctx.newPage()
  await page.addInitScript(speechStub, {})
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()) })
  page.on('pageerror', (e) => consoleErrors.push(String(e)))
  page.on('dialog', (d) => { asked.push(d.message()); void d.accept() })
  pages.push(page)
  return page
}
const noHScroll = (p) => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
async function login(p, id, password) {
  await p.goto(`${BASE}/login`)
  await p.getByLabel('Tên đăng nhập hoặc email').fill(id)
  await p.getByLabel('Mật khẩu').fill(password)
  await p.getByRole('button', { name: 'Đăng nhập' }).click()
  await p.waitForURL(/\/app/, { timeout: 15_000 })
}
/** A page of handwriting, big like a phone photo. */
const photo = (p, colour) => p.evaluate((c0) => {
  const c = document.createElement('canvas'); c.width = 1800; c.height = 2400
  const g = c.getContext('2d'); g.fillStyle = c0; g.fillRect(0, 0, 1800, 2400)
  g.fillStyle = '#223'; g.font = '64px serif'
  for (let i = 0; i < 22; i++) g.fillText(`${i + 1}. I have a cat and a dog.`, 120, 160 + i * 100)
  return c.toDataURL('image/png').split(',')[1]
}, colour)

try {
  // ── Setup ───────────────────────────────────────────────────────────
  const email = `tu.hoc.${stamp}@test.vn`
  const teacher = (await api('POST', '/auth/teachers', null, { name: 'Cô Thu', email, password: 'matkhau123', inviteCode: 'GV-DEV' })).accessToken
  const cls = await api('POST', '/classes', teacher, { name: 'Lớp Mầm Xanh' })
  const words = Object.fromEntries((await api('POST', '/vocab-words', teacher, {
    classId: cls.id, date: today, scope: 'class', kind: 'lesson', items: Object.entries(WORDS).map(([word, meaning]) => ({ word, meaning })),
  })).added.map((w) => [w.word, w.id]))
  const an = await apiSignUp(BASE, { name: 'Lê Minh An', username: `an.tuhoc.${stamp}`, joinCode: cls.joinCode })
  await apiSignUp(BASE, { name: 'Trần Thanh Bình', username: `binh.tuhoc.${stamp}`, joinCode: cls.joinCode })
  // The last 4 days: promised 5 words a day; day −4 kept, −3 only 3 words, −2 and −1 kept.
  const past = { [plus(today, -4)]: 5, [plus(today, -3)]: 3, [plus(today, -2)]: 6, [plus(today, -1)]: 5 }
  await withDb(async (db) => {
    await db.collection('studentgoals').insertOne({
      clientId: `old-${stamp}`, classId: oid(cls.id), studentId: oid(an.user.id), kind: 'dailyWords', from: plus(today, -4), to: plus(today, -1), perDay: 5, lessonDate: null,
      wordIds: [], createdOn: plus(today, -4), stoppedOn: null, createdAt: new Date(Date.parse(`${plus(today, -4)}T01:00:00Z`)),
    })
    await db.collection('reviewlogs').insertMany(Object.entries(past).flatMap(([day, k]) => Object.keys(WORDS).slice(0, k).map((w) => ({
      answerId: `ss-${stamp}-${n++}`, studentId: oid(an.user.id), classId: oid(cls.id), wordId: oid(words[w]), lessonDate: today, day, mode: 'typing', correct: true, msSpent: 5000, boxAfter: 1,
      word: w, meaning: WORDS[w], given: w, answeredAt: null, createdAt: new Date(`${day}T20:00:00+07:00`),
    }))))
  })
  /** Promised days kept, worked out from the raw answers. */
  const rightToday = () => withDb(async (db) => {
    const logs = await db.collection('reviewlogs').find({ studentId: oid(an.user.id), correct: true }).toArray()
    return new Set(logs.filter((l) => vnDay(new Date(l.answeredAt ?? l.createdAt).getTime()) === today).map((l) => String(l.wordId))).size
  })

  // ── Student: the card, the past promise ─────────────────────────────
  const s = await newPage()
  await login(s, `an.tuhoc.${stamp}`, '123456')
  await s.goto(`${BASE}/app/classes/${cls.id}`)
  const card = s.getByTestId('promises')
  await card.waitFor({ timeout: 20_000 })
  const marks = (g) => g.getByTestId('goal-days').locator('li').evaluateAll((l) => l.map((x) => x.getAttribute('data-mark')))
  check('S1 the finished promise: "Giữ lời 3/4 ngày", ✓✕✓✓ by day, badge counts the last 2 in a row',
    await card.getByText('Giữ lời 3/4 ngày').isVisible() && JSON.stringify(await marks(card.getByTestId('goal').first())) === JSON.stringify(['kept', 'missed', 'kept', 'kept'])
    && await card.getByTestId('promise-badge').getByText('Giữ lời hứa 2 ngày').isVisible())

  // ── Making a promise ────────────────────────────────────────────────
  await card.getByRole('button', { name: '🎯 Đặt lời hứa mới' }).click()
  const form = s.getByTestId('goal-form')
  check('S2 only amounts the class has enough words for (6 words → 5 a day, no 10)',
    JSON.stringify(await form.getByRole('radiogroup', { name: 'Số từ mỗi ngày' }).getByRole('radio').allTextContents()) === JSON.stringify(['5']))
  await form.getByRole('button', { name: '3 ngày', exact: true }).click()
  check('S3 the promise is read back before it is made', await form.getByText(`Em hứa: Mỗi ngày ôn 5 từ, ${dm(today)} đến ${dm(plus(today, 2))}.`).isVisible())
  await s.screenshot({ path: path.join(shots, 'S_form.png'), fullPage: true })
  await form.getByRole('button', { name: '🤝 Em hứa!' }).dblclick()
  await form.waitFor({ state: 'detached', timeout: 15_000 })
  const goalsInDb = () => withDb((db) => db.collection('studentgoals').find({ studentId: oid(an.user.id) }).toArray())
  const made = (await goalsInDb()).filter((g) => g.createdOn === today)
  check('S4 pressed twice: one promise saved, as read back', made.length === 1 && made[0].from === today && made[0].to === plus(today, 2) && made[0].perDay === 5, `${made.length}`)
  const now = card.getByTestId('goal').filter({ hasText: `${dm(today)} đến` })
  check('S5 "Hôm nay: 0/5 từ", badge still 2 (today is not over)', await ok(now.getByText('Hôm nay: 0/5 từ, còn 5 từ nữa').waitFor({ timeout: 10_000 })) && await card.getByText('Giữ lời hứa 2 ngày').isVisible())
  await card.getByRole('button', { name: '🎯 Đặt lời hứa mới' }).click()
  check('S6 a second daily promise on the same days: says why, button off', await form.getByText(/Em đang hứa "Mỗi ngày ôn 5 từ"/).isVisible() && await form.getByRole('button', { name: '🤝 Em hứa!' }).isDisabled())
  await form.getByRole('button', { name: 'Thôi' }).click()

  // ── Keeping it by studying for real ─────────────────────────────────
  await s.goto(`${BASE}/app/classes/${cls.id}/study?date=${today}`)
  for (let i = 0; i < 30; i++) {
    if (await s.getByRole('heading', { name: 'Xong buổi học!' }).isVisible()) break
    await answerCurrent(s, true, WORDS)
    await s.getByRole('button', { name: 'Tiếp →' }).click()
  }
  await s.getByRole('heading', { name: 'Xong buổi học!' }).waitFor({ timeout: 15_000 })
  await s.getByText(/câu đang chờ lưu/).waitFor({ state: 'hidden', timeout: 20_000 }).catch(() => {})
  const studied = await rightToday()
  await s.goto(`${BASE}/app/classes/${cls.id}`)
  check('S7 studied in the app → the day is kept by itself, same number as the database, badge 3',
    studied >= 5 && await ok(now.getByText(`Hôm nay: ${studied}/5 từ, giữ lời rồi!`).waitFor({ timeout: 15_000 })) && await card.getByText('Giữ lời hứa 3 ngày').isVisible()
    && JSON.stringify(await marks(now)) === JSON.stringify(['kept', 'future', 'future']), `${studied} words`)
  const points0 = (await api('GET', '/me/points', an.accessToken))
  const boxes0 = (await api('GET', '/boxes', an.accessToken)).unopened.length

  // ── A listening promise ─────────────────────────────────────────────
  await card.getByRole('button', { name: '🎯 Đặt lời hứa mới' }).click()
  await form.getByRole('radio', { name: 'Nghe & gõ hết 1 buổi' }).click()
  await form.getByRole('button', { name: '🤝 Em hứa!' }).click()
  const listen = card.getByTestId('goal').filter({ hasText: 'Nghe & gõ hết từ buổi' })
  check('S8 listening promise starts at 0/6 (answers before it do not count) with its own button',
    await ok(listen.getByText('Đã đúng 0/6 từ, còn 2 ngày').waitFor({ timeout: 10_000 })) && await listen.getByRole('link', { name: 'Nghe & gõ →' }).getAttribute('href') === `/app/classes/${cls.id}/study?date=${today}&listen=1`)
  await s.screenshot({ path: path.join(shots, 'S_class_page.png'), fullPage: true })

  // ── Made by mistake ─────────────────────────────────────────────────
  await listen.getByRole('button', { name: /Dừng lời hứa/ }).click()
  check('S9 stopped the same day: asked first, gone from the card, badge unchanged; the database keeps it',
    await ok(listen.waitFor({ state: 'detached', timeout: 10_000 })) && /không bị tính gì cả/.test(asked.at(-1) ?? '') && await card.getByText('Giữ lời hứa 3 ngày').isVisible()
    && (await goalsInDb()).some((g) => g.kind === 'listenDay' && g.stoppedOn === today))
  // Promised again, then kept by listening answers.
  const again = await api('POST', `/classes/${cls.id}/goals`, an.accessToken, { clientId: `again-${stamp}`, kind: 'listenDay', lessonDate: today, to: plus(today, 1) })
  for (const w of Object.keys(WORDS)) await api('POST', '/reviews', an.accessToken, { answerId: `li-${stamp}-${n++}`, wordId: words[w], mode: 'listenType', correct: true, msSpent: 2000, given: w, answeredAt: Date.now() })
  await s.reload()
  check('S10 every word heard right → kept', again.goals.length >= 2 && await ok(listen.getByText('Đã nghe & gõ đủ 6/6 từ, giữ lời!').waitFor({ timeout: 15_000 })))

  // ── Handing in without being asked ──────────────────────────────────
  await card.getByRole('link', { name: /Tự nộp bài cho cô/ }).click()
  await s.getByRole('heading', { name: '📤 Tự nộp bài cho cô' }).waitFor({ timeout: 15_000 })
  await s.getByRole('button', { name: '📤 Nộp cho cô' }).click()
  check('H1 empty: told what is missing, nothing sent', await s.getByText('Em ghi tên bài để cô biết đây là bài gì nhé.').isVisible() && await withDb((db) => db.collection('selfworks').countDocuments({ classId: oid(cls.id) })) === 0)
  await s.getByLabel('Đây là bài gì?').fill('Vở bài tập trang 12')
  check('H1b filled in: the old message goes away', await s.getByText('Em ghi tên bài để cô biết đây là bài gì nhé.').count() === 0)
  await s.getByTestId('self-photo-input').setInputFiles([
    { name: 'a.png', mimeType: 'image/png', buffer: Buffer.from(await photo(s, '#fffdf4'), 'base64') },
    { name: 'b.png', mimeType: 'image/png', buffer: Buffer.from(await photo(s, '#f2f8ff'), 'base64') },
  ])
  await s.getByText('📷 Ảnh bài làm (2/3)').waitFor({ timeout: 20_000 })
  await s.getByLabel('Hoặc viết bài / lời nhắn cho cô').fill('Con làm thêm bài 5 ạ.')
  await s.screenshot({ path: path.join(shots, 'H_form.png'), fullPage: true })
  await s.getByRole('button', { name: '📤 Nộp cho cô' }).dblclick()
  await s.getByText('🎉 Đã gửi cho cô!').waitFor({ timeout: 20_000 })
  const worksInDb = await withDb((db) => db.collection('selfworks').find({ classId: oid(cls.id) }).toArray())
  const photosInDb = await withDb((db) => db.collection('submissionphotos').find({ classId: oid(cls.id) }).toArray())
  check('H2 pressed twice: one hand-in, 2 photos shrunk on the device, each with its small evidence copy',
    worksInDb.length === 1 && photosInDb.length === 2 && photosInDb.every((p) => p.owner === 'self' && p.size <= 300 * 1024 && p.evidence?.size > 0 && p.evidence.size <= 60 * 1024),
    `${worksInDb.length} · ${photosInDb.map((p) => `${Math.round(p.size / 1024)}+${Math.round(p.evidence.size / 1024)} KB`).join(', ')}`)
  check('H3 the student sees it: "Cô chưa xem", the form is empty again', await ok(s.getByText('⏳ Cô chưa xem').waitFor({ timeout: 10_000 })) && await s.getByLabel('Đây là bài gì?').inputValue() === '')

  // ── Teacher ─────────────────────────────────────────────────────────
  const t = await newPage()
  await login(t, email, 'matkhau123')
  check('T1 class card: "🌱 1 bài em tự nộp chưa xem"', await ok(t.getByTestId('self-work-badge').getByText('🌱 1 bài em tự nộp chưa xem').waitFor({ timeout: 20_000 })))
  await t.goto(`${BASE}/app/classes/${cls.id}?tab=homework`)
  const study = t.getByTestId('self-study')
  await study.waitFor({ timeout: 20_000 })
  const work = study.getByTestId('self-work')
  await t.waitForFunction(() => [...document.querySelectorAll('[data-testid="self-work"] img')].length === 2 && [...document.querySelectorAll('[data-testid="self-work"] img')].every((i) => i.complete && i.naturalWidth > 0), null, { timeout: 15_000 })
  check('T2 the hand-in with both photos and the message; a score is not required', await work.getByText('Con làm thêm bài 5 ạ.').isVisible() && await work.getByRole('button', { name: '👀 Đã xem' }).isEnabled())
  await study.getByRole('button', { name: '🤝 Xem lời hứa của 1 em' }).click()
  const row = t.getByTestId('class-goals').locator(':scope > li')
  // Days kept: −4, −2, −1 and today (two promises on it, both kept) of −4…today.
  check('T3 An\'s promises: 3 days in a row, 4/5 days kept, today\'s count; Bình (none) is not listed',
    await row.count() === 1 && await row.getByText('Giữ lời hứa 3 ngày').isVisible() && await row.getByText('giữ lời 4/5 ngày').isVisible() && await row.getByText(new RegExp(`Hôm nay: ${studied}/5 từ`)).isVisible())
  await t.screenshot({ path: path.join(shots, 'T_self_study.png'), fullPage: true })
  await work.getByRole('button', { name: '👀 Đã xem' }).click()
  await study.getByRole('button', { name: /Xem lại 1 bài đã xem/ }).waitFor({ timeout: 10_000 })
  await study.getByRole('button', { name: /Xem lại 1 bài đã xem/ }).click()
  await work.getByLabel('Điểm (nếu muốn)').fill('11')
  await work.getByRole('button', { name: 'Lưu lại' }).click()
  const refused = await work.getByText(/Điểm từ 0 đến 10/).isVisible()
  await work.getByLabel('Điểm (nếu muốn)').fill('9,5')
  await work.getByLabel('Lời nhắn cho em (nếu muốn)').fill('Chăm quá, cô khen!')
  await work.getByRole('button', { name: 'Lưu lại' }).click()
  await work.getByText('✓ Đã lưu').waitFor({ timeout: 10_000 })
  const reviewed = await withDb((db) => db.collection('selfworks').findOne({ _id: worksInDb[0]._id }))
  check('T4 looked first, then 9,5 + a message: saved, the earlier look kept; 11 is refused', refused && reviewed.score === 9.5 && reviewed.comment === 'Chăm quá, cô khen!' && reviewed.reviewHistory.length === 1)

  // ── Student sees it; nothing else moved ─────────────────────────────
  await s.reload()
  check('H4 the student sees the score and the message', await ok(s.getByText('✅ 9,5 điểm').waitFor({ timeout: 15_000 })) && await s.getByText('💬 Chăm quá, cô khen!').isVisible())
  const points1 = await api('GET', '/me/points', an.accessToken)
  const listenStars = points1.total - points0.total
  const homework = await api('GET', '/me/homework', an.accessToken)
  const board = await api('GET', `/classes/${cls.id}/homework-board?date=${today}`, teacher)
  // The 6 listening answers are study and may earn their own ⭐; take a second look after them only.
  await api('POST', `/classes/${cls.id}/self-works`, an.accessToken, { clientId: `more-${stamp}`, title: 'Đặt câu', text: 'The sun is hot.' })
  const points2 = await api('GET', '/me/points', an.accessToken)
  check('Z0 no ⭐, no box, no homework from promises and self-made hand-ins', points2.total === points1.total && homework.length === 0 && board.assignments.length === 0
    && (await api('GET', '/boxes', an.accessToken)).unopened.length === boxes0, `⭐ ${points0.total} → (6 listening answers +${listenStars}) ${points1.total} → ${points2.total}`)

  // ── The record + Excel ──────────────────────────────────────────────
  await t.goto(`${BASE}/app/classes/${cls.id}/students/${an.user.id}`)
  const rec = t.getByTestId('record-self-study')
  await rec.waitFor({ timeout: 20_000 })
  check('R1 the record: all 4 promises (the cancelled one too), both hand-ins, the review before the change',
    await rec.getByText('🤝 Lời hứa của em (4)').isVisible() && await rec.getByText('Đã hủy ngay trong ngày đặt, không tính').isVisible()
    && await rec.getByText('📤 Bài em tự nộp (2)').isVisible() && await rec.getByText(/Trước khi sửa .*chỉ xem/).isVisible())
  check('R2 the log says who did what', await t.getByTestId('activity-log').getByText('Em đặt lời hứa').count() === 3 && await t.getByTestId('activity-log').getByText('Cô xem bài em tự nộp').count() === 2)
  const [download] = await Promise.all([t.waitForEvent('download', { timeout: 30_000 }), t.getByRole('button', { name: /Tải Excel/ }).click()])
  const file = path.join(shots, download.suggestedFilename())
  await download.saveAs(file)
  const wb = XLSX.readFile(file)
  const rows = (name) => XLSX.utils.sheet_to_json(wb.Sheets[name] ?? {}, { header: 1, defval: '' })
  const old = rows('Lời hứa của em').find((r) => String(r[2]).startsWith(dm(plus(today, -4))))
  check('R3 Excel: the promise day by day, the hand-in with score and message', old?.[3] === 'Giữ lời 3/4 ngày' && String(old?.[6]).includes(`${dm(plus(today, -3))}: 3/5 từ, chưa làm được`)
    && rows('Bài tự nộp').some((r) => r[1] === 'Vở bài tập trang 12' && r[3] === 2 && r[5] === 9.5 && r[6] === 'Chăm quá, cô khen!'), JSON.stringify(old))
  await t.screenshot({ path: path.join(shots, 'R_record.png'), fullPage: true })

  // ── Phone ───────────────────────────────────────────────────────────
  const m = await newPage({ width: 390, height: 844 })
  await login(m, `an.tuhoc.${stamp}`, '123456')
  await m.goto(`${BASE}/app/classes/${cls.id}`)
  await m.getByTestId('promises').waitFor({ timeout: 20_000 })
  await m.getByRole('button', { name: '🎯 Đặt lời hứa mới' }).click()
  const fits = [await noHScroll(m)]
  await m.getByTestId('promises').screenshot({ path: path.join(shots, 'P_promises.png') })
  await m.goto(`${BASE}/app/classes/${cls.id}/self-work`)
  await m.getByText('✅ 9,5 điểm').waitFor({ timeout: 15_000 })
  fits.push(await noHScroll(m))
  await m.screenshot({ path: path.join(shots, 'P_self_work.png'), fullPage: true })
  const mt = await newPage({ width: 390, height: 844 })
  await login(mt, email, 'matkhau123')
  await mt.goto(`${BASE}/app/classes/${cls.id}?tab=homework`)
  await mt.getByTestId('self-study').waitFor({ timeout: 20_000 })
  await mt.getByRole('button', { name: /Xem lời hứa của 1 em/ }).click()
  fits.push(await noHScroll(mt))
  await mt.getByTestId('self-study').screenshot({ path: path.join(shots, 'P_teacher.png') })
  check('P1 phone 390px: the card + form, the hand-in page, the teacher\'s card all fit', fits.every(Boolean), JSON.stringify(fits))
} catch (err) {
  check('SCENARIO CRASHED', false, String(err).split('\n').slice(0, 4).join(' '))
  for (const [i, p] of pages.entries()) await p.screenshot({ path: path.join(shots, `CRASH_${i}.png`), fullPage: true }).catch(() => {})
}
const relevant = consoleErrors.filter((e) => !/ERR_INTERNET_DISCONNECTED|Failed to load resource/.test(e))
check('Z1 no console errors', relevant.length === 0, relevant.slice(0, 3).join(' | '))
await browser.close()
const failed = results.filter((x) => !x.ok)
console.log(`\n${results.length - failed.length}/${results.length} passed`)
process.exit(failed.length ? 1 : 0)
