// Browser scenario: timed tests (đợt 13 bước 3). The teacher sets a test in the "⏱️ Kiểm tra"
// tab; An does it on a phone (one question at a time, no right/wrong shown, reload in the middle
// = carry on, hands in with a blank); Bình's time runs out while the page is open (handed in
// by itself); Chi never starts. Then: results + every answer + Excel (read back), rename, close
// early, An sees the answers once it is closed, the record page, the parents' page, a test not
// open yet (student sees when, teacher can delete it). Setup goes through the API. Run via npm run e2e.
import { chromium } from 'playwright-core'
import path from 'node:path'
import fs from 'node:fs'
import { createRequire } from 'node:module'

const XLSX = createRequire(path.resolve(import.meta.dirname, '../../package.json'))('xlsx')
// The scenario's own in-memory database (never a real one): only to move Bình's deadline.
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
  if (!r.ok) throw new Error(`${method} ${url} → ${r.status} ${JSON.stringify(json)}`)
  return json.data
}
const todayVN = () => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10)
const label = (day) => `${day.slice(8, 10)}/${day.slice(5, 7)}/${day.slice(0, 4)}`

const browser = await chromium.launch({ channel: 'msedge', headless: true })
const consoleErrors = []
const dialogs = []
let promptAnswer = null
async function newPage(viewport = { width: 1280, height: 900 }) {
  const ctx = await browser.newContext({ viewport, locale: 'vi-VN', acceptDownloads: true })
  const page = await ctx.newPage()
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()) })
  page.on('pageerror', (e) => consoleErrors.push(String(e)))
  page.on('dialog', (d) => { dialogs.push(d.message()); void (d.type() === 'prompt' && promptAnswer != null ? d.accept(promptAnswer) : d.accept()) })
  return page
}
const noHScroll = (p) => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
async function login(p, id, password) {
  await p.goto(`${BASE}/login`)
  await p.getByLabel('Tên đăng nhập hoặc email').fill(id)
  await p.getByLabel('Mật khẩu').fill(password)
  await p.getByRole('button', { name: 'Đăng nhập' }).click()
}

const WORDS = { cat: 'con mèo', dog: 'con chó', bird: 'con chim', fish: 'con cá', kite: 'con diều', ball: 'quả bóng' }
const WORD_OF = Object.fromEntries(Object.entries(WORDS).map(([w, m]) => [m, w]))
/** The right (or a wrong) answer to the question on screen; returns what was locked in. */
async function answerCurrent(p, right) {
  const kind = (await p.getByTestId('test-quiz').locator('p').first().textContent()).trim()
  const prompt = (await p.getByTestId('test-prompt').textContent()).trim()
  const correct = kind === 'Chọn nghĩa của từ' ? WORDS[prompt] : WORD_OF[prompt]
  if (kind === 'Gõ từ theo nghĩa') {
    await p.getByLabel('Từ tiếng Anh em gõ').fill(right ? correct : `${correct}x`)
  } else {
    const options = await p.getByRole('radio').allTextContents()
    const pick = right ? correct : options.find((o) => o !== correct)
    await p.getByRole('radio', { name: pick, exact: true }).click()
  }
  const before = await p.getByText(/Đã chốt \d+\/\d+/).textContent()
  await p.getByRole('button', { name: 'Chốt câu này →' }).click()
  await p.getByText(/Đã chốt \d+\/\d+/).filter({ hasNotText: before }).waitFor({ timeout: 10_000 })
}

try {
  // ── Setup: a teacher, a class with 6 words today, 3 students ─────────
  const email = `kiem.tra.${stamp}@test.vn`
  const teacher = (await api('POST', '/auth/teachers', null, { name: 'Cô Hạnh', email, password: 'matkhau123', inviteCode: 'GV-DEV' })).accessToken
  const cls = await api('POST', '/classes', teacher, { name: 'Lớp Kiểm Tra' })
  const today = todayVN()
  await api('POST', '/vocab-words', teacher, { classId: cls.id, date: today, scope: 'class', kind: 'lesson', items: Object.entries(WORDS).map(([word, meaning]) => ({ word, meaning })) })
  const an = await api('POST', '/auth/students', null, { name: 'Lê Minh An', username: `an.${stamp}`, password: '123456', joinCode: cls.joinCode })
  const binh = await api('POST', '/auth/students', null, { name: 'Trần Thanh Bình', username: `binh.${stamp}`, password: '123456', joinCode: cls.joinCode })
  const chi = await api('POST', '/auth/students', null, { name: 'Phạm Bảo Chi', username: `chi.${stamp}`, password: '123456', joinCode: cls.joinCode })

  // ── A. The teacher sets a test ───────────────────────────────────────
  const t = await newPage()
  await login(t, email, 'matkhau123')
  await t.getByText('Lớp Kiểm Tra').first().click()
  await t.getByRole('tab', { name: '⏱️ Kiểm tra' }).click()
  check('A1 the tab opens, nothing set yet', await ok(t.getByText('Chưa có bài kiểm tra nào').waitFor({ timeout: 10_000 })))

  const form = t.getByTestId('new-test')
  await form.getByLabel('Tên bài').fill('Kiểm tra tuần 1')
  await form.getByRole('button', { name: `${label(today)} · 6 từ` }).click()
  await form.getByLabel('Số câu').fill('5')
  await form.getByLabel('Thời gian làm bài (phút)').fill('5')
  // Closing before opening: the server says why, nothing is made.
  const opens = await form.getByLabel('Mở lúc').inputValue()
  await form.getByLabel('Đóng lúc').fill(opens)
  await form.getByRole('button', { name: '⏱️ Tạo bài kiểm tra' }).click()
  check('A2 closing time before opening: refused with the reason', await ok(t.getByText('Giờ đóng phải sau giờ mở.').waitFor({ timeout: 10_000 })))
  await form.getByRole('button', { name: /Trong giờ học/ }).click()
  dialogs.length = 0
  await form.getByRole('button', { name: '⏱️ Tạo bài kiểm tra' }).click()
  await t.getByText('Đã tạo bài "Kiểm tra tuần 1"').waitFor({ timeout: 10_000 })
  const row = t.getByTestId('test-row').first()
  check('A3 made: confirm named the settings, the list shows it open, 0/3 done',
    /5 câu, 5 phút/.test(dialogs[0] ?? '') && /Đang mở/.test(await row.textContent()) && /0\/3/.test(await row.textContent()) && /Từ buổi/.test(await row.textContent()),
    dialogs[0])
  check('A4 "Xóa" is there while nobody started', await row.getByRole('button', { name: 'Xóa' }).isVisible())
  await t.screenshot({ path: path.join(shots, 'A_teacher_tab.png'), fullPage: true })
  const testId = (await api('GET', `/classes/${cls.id}/tests`, teacher)).items[0].id

  // ── B. An does it on a phone ─────────────────────────────────────────
  const s = await newPage({ width: 390, height: 844 })
  await login(s, an.user.username, '123456')
  await s.getByText('Lớp Kiểm Tra').first().click()
  const card = s.getByTestId('class-tests')
  await card.waitFor({ timeout: 10_000 })
  check('B1 the class page says a test is open, with "Làm bài"', /Có 1 bài kiểm tra đang mở/.test(await card.textContent()) && await card.getByRole('button', { name: 'Làm bài' }).isVisible())
  await card.getByRole('button', { name: 'Làm bài' }).click()
  await s.getByTestId('test-intro').waitFor()
  check('B2 the rules first: 1 attempt, no right/wrong until it closes', /1 lần/.test(await s.getByTestId('test-intro').textContent()) && /Cô mở đáp án sau khi bài đóng/.test(await s.getByTestId('test-intro').textContent()))
  await s.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
  await s.getByTestId('test-quiz').waitFor({ timeout: 10_000 })
  const clock1 = await s.getByTestId('test-countdown').textContent()
  check('B3 the clock runs from 5 minutes', /0[45]:\d\d/.test(clock1), clock1)
  await answerCurrent(s, true)
  await answerCurrent(s, true)
  const answeredFirst = await s.getByRole('button', { name: 'Câu 1, đã chốt' }).count()
  await s.getByRole('button', { name: 'Câu 1, đã chốt' }).click()
  const locked = s.getByText('🔒 Em đã chốt câu này. Đáp án sẽ có khi bài đóng.')
  check('B4 no right/wrong shown while doing it; a locked question cannot be changed',
    answeredFirst === 1 && await locked.isVisible() && !(await s.getByText(/✓|✗|Đúng là/).count()))
  check('B5 fits a phone screen', await noHScroll(s))
  await s.screenshot({ path: path.join(shots, 'B_student_quiz.png'), fullPage: true })
  // Reload in the middle: the same paper, 2 locked, the clock still running (not reset).
  await s.reload()
  await s.getByTestId('test-quiz').waitFor({ timeout: 10_000 })
  const clock2 = await s.getByTestId('test-countdown').textContent()
  check('B6 reload = carry on: 2/5 locked, at question 3, clock not reset',
    await s.getByText('Đã chốt 2/5').isVisible() && await s.getByText('Câu 3/5').isVisible() && clock2 <= clock1, `${clock1} → ${clock2}`)
  await answerCurrent(s, true)
  await answerCurrent(s, false)
  dialogs.length = 0
  await s.getByRole('button', { name: '📨 Nộp bài' }).click()
  await s.getByTestId('test-result').waitFor({ timeout: 10_000 })
  check('B7 hand in with 1 blank: the confirm says so; score 6/10, 3/5 right, answers hidden until it closes',
    /còn 1 câu chưa trả lời/.test(dialogs[0] ?? '') && (await s.getByTestId('test-score').textContent()).startsWith('6')
    && await s.getByText('Đúng 3/5 câu · Đã nộp').isVisible() && await s.getByText(/Cô sẽ mở đáp án khi bài đóng/).isVisible() && !(await s.getByTestId('test-review').count()),
    dialogs[0])
  await s.screenshot({ path: path.join(shots, 'B_student_result.png'), fullPage: true })
  // The student's own data before closing: no right answers in it at all.
  const attemptId = (await api('GET', `/classes/${cls.id}/tests`, an.accessToken)).items[0].attemptId
  const raw = JSON.stringify(await api('GET', `/test-attempts/${attemptId}`, an.accessToken))
  check('B8 before it closes the server sends no right answers', !/"right"|"meaning"|"word"/.test(raw))

  // ── C. Bình: the time runs out while the page is open ───────────────
  const b = await newPage({ width: 390, height: 844 })
  await login(b, binh.user.username, '123456')
  await b.waitForURL(/\/app/)
  await b.goto(`${BASE}/app/classes/${cls.id}/tests/${testId}`)
  await b.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
  await b.getByTestId('test-quiz').waitFor({ timeout: 10_000 })
  await answerCurrent(b, true)
  await withDb((db) => db.collection('testattempts').updateOne({ testId: new mongoose.Types.ObjectId(testId), studentId: new mongoose.Types.ObjectId(binh.user.id) }, { $set: { deadline: new Date(Date.now() + 6000) } }))
  await b.reload()
  await b.getByTestId('test-quiz').waitFor({ timeout: 10_000 })
  const handedItself = await ok(b.getByTestId('test-result').waitFor({ timeout: 25_000 }))
  check('C1 time up with the page open: handed in by itself, "Hết giờ", 1/5 right = 2/10',
    handedItself && await b.getByText('Đúng 1/5 câu · Hết giờ (tự nộp)').isVisible() && (await b.getByTestId('test-score').textContent()).startsWith('2'))

  // ── D. Results for the teacher ───────────────────────────────────────
  await t.reload()
  await t.getByTestId('test-row').first().waitFor()
  await t.getByTestId('test-row').first().getByRole('button', { name: '📊 Xem kết quả' }).click()
  const res = t.getByTestId('test-results')
  await res.waitFor({ timeout: 10_000 })
  const table = await res.getByTestId('test-results-table').textContent()
  check('D1 results: An 6 (Đã nộp), Bình 2 (Hết giờ), Chi not started; 2/3 done, average 4',
    /Lê Minh An.*Đã nộp6/.test(table) && /Trần Thanh Bình.*Hết giờ \(tự nộp\)2/.test(table) && /Phạm Bảo Chi.*Chưa làm/.test(table)
    && /2\/3/.test(await res.textContent()) && /Điểm trung bình4/.test(await res.textContent()), table.slice(0, 200))
  check('D2 "Xóa" is gone once somebody started', !(await t.getByTestId('test-row').first().getByRole('button', { name: 'Xóa' }).count()))
  await res.getByRole('row', { name: /Lê Minh An/ }).getByRole('button', { name: '▼ Từng câu' }).click()
  const answers = await t.getByTestId('test-answers').textContent()
  check('D3 every answer of An: 3 right, 1 wrong with the right one, 1 blank', (answers.match(/✓/g) ?? []).length === 3 && (answers.match(/✗/g) ?? []).length === 1 && /bỏ trống/.test(answers) && /\(đúng: /.test(answers))
  const [dl] = await Promise.all([t.waitForEvent('download'), res.getByRole('button', { name: /Tải Excel/ }).click()])
  const file = path.join(shots, dl.suggestedFilename())
  await dl.saveAs(file)
  const wb = XLSX.readFile(file)
  const top = XLSX.utils.sheet_to_json(wb.Sheets['Kết quả'], { header: 1 })
  const each = XLSX.utils.sheet_to_json(wb.Sheets['Từng câu'], { header: 1 })
  const anRow = top.find((r) => r[0] === 'Lê Minh An')
  check('D4 Excel: one line per student + every answer of every student',
    dl.suggestedFilename() === 'Kiem-tra-Kiem-tra-tuan-1.xlsx' && anRow?.[3] === 6 && anRow?.[4] === 3 && each.filter((r) => r[0] === 'Lê Minh An').length === 5 && each.filter((r) => r[0] === 'Trần Thanh Bình').length === 5,
    JSON.stringify(anRow))
  promptAnswer = 'Kiểm tra tuần 1 (lớp sáng)'
  await t.getByTestId('test-row').first().getByRole('button', { name: 'Đổi tên' }).click()
  promptAnswer = null
  check('D5 rename after students started', await ok(t.getByText('Kiểm tra tuần 1 (lớp sáng)').first().waitFor({ timeout: 10_000 })))
  dialogs.length = 0
  await t.getByTestId('test-row').first().getByRole('button', { name: '⏹ Đóng bài sớm' }).click()
  check('D6 close early: confirm warns, the list says closed by the teacher',
    /Đóng bài/.test(dialogs[0] ?? '') && await ok(t.getByText('Đã đóng (cô đóng sớm)').waitFor({ timeout: 10_000 })))
  await t.screenshot({ path: path.join(shots, 'D_teacher_results.png'), fullPage: true })

  // ── E. Closed: An sees each answer; Chi missed it ────────────────────
  await s.reload()
  await s.getByTestId('test-review').waitFor({ timeout: 10_000 })
  const review = await s.getByTestId('test-review').textContent()
  check('E1 once closed, An sees right/wrong and the right word', (review.match(/✓/g) ?? []).length === 3 && /Đúng là:/.test(review) && /bỏ trống/.test(review))
  await s.screenshot({ path: path.join(shots, 'E_student_review.png'), fullPage: true })
  const c = await newPage({ width: 390, height: 844 })
  await login(c, chi.user.username, '123456')
  await c.getByText('Lớp Kiểm Tra').first().click()
  await c.getByTestId('class-tests').waitFor({ timeout: 10_000 })
  check('E2 Chi (never started): "bài đã đóng", no button to start', /Em chưa làm — bài đã đóng/.test(await c.getByTestId('class-tests').textContent()) && !(await c.getByTestId('class-tests').getByRole('button').count()))

  // ── F. Record page and the log ───────────────────────────────────────
  await t.goto(`${BASE}/app/classes/${cls.id}/students/${an.user.id}`)
  const rec = t.getByTestId('record-tests')
  await rec.waitFor({ timeout: 10_000 })
  check('F1 the record lists the test with 6/10, every answer inside', /Kiểm tra tuần 1 \(lớp sáng\)/.test(await rec.textContent()) && /6\/10/.test(await rec.textContent()) && /Đúng 3\/5/.test(await rec.textContent()))
  const log = await t.getByText('Em nộp bài kiểm tra').count()
  check('F2 the log has the start and the hand-in', log >= 1 && (await t.getByText('Em bắt đầu làm bài kiểm tra').count()) >= 1)

  // ── G. Parents ───────────────────────────────────────────────────────
  const reps = await api('POST', `/classes/${cls.id}/progress-reports`, teacher, { studentIds: [an.user.id, chi.user.id], days: 7, sections: ['tests'] })
  const p = await newPage({ width: 390, height: 844 })
  await p.goto(`${BASE}/phieu/${reps.find((r) => r.studentId === an.user.id)?.token ?? reps[0].token}`)
  const pt = p.getByTestId('report-tests')
  await pt.waitFor({ timeout: 10_000 })
  const ptText = await pt.textContent()
  check('G1 parents: the score, no questions or answers', /Đã làm 1\/1 bài · điểm trung bình 6\/10/.test(ptText) && /Đã làm/.test(ptText) && !/con mèo|cat\b/.test(await p.content()), ptText.slice(0, 160))
  check('G2 parents page fits a phone', await noHScroll(p))
  await p.screenshot({ path: path.join(shots, 'G_parent_tests.png'), fullPage: true })
  const chiRep = reps.find((r) => r.studentId === chi.user.id)
  if (chiRep) {
    await p.goto(`${BASE}/phieu/${chiRep.token}`)
    await p.getByTestId('report-tests').waitFor({ timeout: 10_000 })
    check('G3 a missed test says "Không làm"', /Không làm/.test(await p.getByTestId('report-tests').textContent()))
  } else check('G3 a missed test says "Không làm"', false, 'no studentId on the made reports')

  // ── H. A test not open yet: the student sees when; the teacher can delete it ──
  const tomorrow = Date.now() + 24 * 3600_000
  await api('POST', `/classes/${cls.id}/tests`, teacher, { title: 'Kiểm tra tuần 2', dates: [], questionCount: 4, kinds: ['typing'], minutes: 5, opensAt: new Date(tomorrow).toISOString(), closesAt: new Date(tomorrow + 3600_000).toISOString() })
  await s.goto(`${BASE}/app/classes/${cls.id}`)
  const soon = s.getByTestId('test-item').filter({ hasText: 'Kiểm tra tuần 2' })
  await soon.waitFor({ timeout: 10_000 })
  check('H1 student: "Mở lúc …", no button yet', /Mở lúc/.test(await soon.textContent()) && !(await soon.getByRole('button').count()))
  await t.goto(`${BASE}/app/classes/${cls.id}?tab=tests`)
  const second = t.getByTestId('test-row').filter({ hasText: 'Kiểm tra tuần 2' })
  await second.waitFor({ timeout: 10_000 })
  await second.getByRole('button', { name: 'Xóa' }).click()
  check('H2 teacher deletes the test nobody started', await ok(second.waitFor({ state: 'detached', timeout: 10_000 })))

  const relevant = consoleErrors.filter((e) => !/Failed to load resource/.test(e))
  check('Z1 no errors in the pages', relevant.length === 0, relevant.slice(0, 3).join(' | '))
} catch (err) {
  check('scenario ran to the end', false, String(err?.stack ?? err))
} finally {
  await browser.close()
}

const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} đạt`)
process.exit(failed.length ? 1 : 0)
