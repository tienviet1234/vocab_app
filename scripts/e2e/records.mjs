// Browser scenario: "Hồ sơ học tập" (đợt 13 bước 2). The teacher opens the class's
// "🗂️ Hồ sơ & nhật ký" tab, one student's record (sessions → every answer, what was typed,
// minutes per day, the week map, homework with every hand-in and the replaced grade, words
// written, the log), downloads the Excel file (read back here), prints, opens it on a phone,
// opens a REMOVED student's record from the log; parents see "🕒 Nhật ký học". Setup goes
// through the API. Run via npm run e2e.
import { chromium } from 'playwright-core'
import path from 'node:path'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import { apiSignUp } from './helpers.mjs'

const XLSX = createRequire(path.resolve(import.meta.dirname, '../../package.json'))('xlsx')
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
const MIN = 60_000

const browser = await chromium.launch({ channel: 'msedge', headless: true })
const consoleErrors = []
async function newPage(viewport = { width: 1280, height: 900 }) {
  const ctx = await browser.newContext({ viewport, locale: 'vi-VN', acceptDownloads: true })
  const page = await ctx.newPage()
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()) })
  page.on('pageerror', (e) => consoleErrors.push(String(e)))
  page.on('dialog', (d) => d.accept())
  return page
}
const noHScroll = (p) => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
async function login(p, id, password) {
  await p.goto(`${BASE}/login`)
  await p.getByLabel('Tên đăng nhập hoặc email').fill(id)
  await p.getByLabel('Mật khẩu').fill(password)
  await p.getByRole('button', { name: 'Đăng nhập' }).click()
}

try {
  // ── Setup: a teacher, a class, 2 words, An studies twice (one typo), writes a word, hands in twice ──
  const email = `ho.so.${stamp}@test.vn`
  const teacher = (await api('POST', '/auth/teachers', null, { name: 'Cô Thu', email, password: 'matkhau123', inviteCode: 'GV-DEV' })).accessToken
  const cls = await api('POST', '/classes', teacher, { name: 'Lớp Hồ Sơ' })
  const today = todayVN()
  const words = Object.fromEntries((await api('POST', '/vocab-words', teacher, {
    classId: cls.id, date: today, scope: 'class', kind: 'lesson', items: [{ word: 'cat', meaning: 'con mèo' }, { word: 'dog', meaning: 'con chó' }],
  })).added.map((w) => [w.word, w.id]))
  const an = await apiSignUp(BASE, { name: 'Lê Minh An', username: `an.${stamp}`, joinCode: cls.joinCode })
  const binh = await apiSignUp(BASE, { name: 'Trần Thanh Bình', username: `binh.${stamp}`, joinCode: cls.joinCode })
  const t0 = Date.now() - 50 * MIN
  let n = 0
  const answer = (who, word, correct, at, given) => api('POST', '/reviews', who.accessToken, { answerId: `rec-${stamp}-${n++}`, wordId: words[word], mode: 'typing', correct, msSpent: 30_000, given, answeredAt: at })
  await answer(an, 'cat', true, t0, 'cat')
  await answer(an, 'dog', false, t0 + MIN, 'dok')
  await answer(an, 'dog', true, t0 + 30 * MIN, 'dog')
  await answer(binh, 'cat', true, t0, 'cat')
  await api('POST', '/vocab-words', an.accessToken, { classId: cls.id, date: today, scope: 'student', kind: 'notMemorized', items: [{ word: 'kite', meaning: 'con diều' }] })
  const hw = await api('POST', `/classes/${cls.id}/assignments`, teacher, { date: today, dueAt: new Date(Date.now() + 30 * 3600_000).toISOString(), items: [{ kind: 'sentences', title: 'Đặt câu', instructions: 'Đặt 1 câu.' }] })
  await api('PUT', `/assignments/${hw[0].id}/submission`, an.accessToken, { text: 'I has a cat.' })
  const sub = await api('PUT', `/assignments/${hw[0].id}/submission`, an.accessToken, { text: 'I have a cat.' })
  await api('PUT', `/submissions/${sub.id}/grade`, teacher, { score: 6 })
  await api('PUT', `/submissions/${sub.id}/grade`, teacher, { score: 8, comment: 'Đã sửa đúng' })

  // ── A. The class tab and one record ─────────────────────────────────
  const t = await newPage()
  await login(t, email, 'matkhau123')
  await t.getByText('Lớp Hồ Sơ').first().click()
  await t.getByRole('tab', { name: '🗂️ Hồ sơ & nhật ký' }).click()
  const list = t.getByTestId('record-students')
  check('A1 the tab lists every student; the class log has the grades and hand-ins with the student named',
    await ok(list.waitFor({ timeout: 15_000 })) && await list.getByRole('link').count() === 2
    && await ok(t.getByTestId('activity-log').getByText('Chấm bài').first().waitFor({ timeout: 15_000 }))
    && await t.getByTestId('activity-log').getByText(/6 → 8 điểm/).isVisible()
    && await t.getByTestId('activity-log').getByRole('link', { name: 'Lê Minh An' }).first().isVisible())
  await t.screenshot({ path: path.join(shots, 'A_records_tab.png'), fullPage: true })

  await list.getByRole('link', { name: /Lê Minh An/ }).click()
  const rec = t.getByTestId('student-record')
  await rec.waitFor({ timeout: 15_000 })
  const sessions = t.getByTestId('record-session')
  check('A2 the record: 2 sessions, 3 answers, the typo shown as the student typed it',
    await ok(sessions.first().waitFor({ timeout: 15_000 })) && await sessions.count() === 2
    && await rec.getByText('3 · 67%').isVisible() && await rec.getByText('(em: “dok”)').isVisible(),
    `${await sessions.count()} sessions`)
  check('A3 30 days by default: one bar per day, the week map drawn',
    await t.getByTestId('record-day-bars').getByRole('listitem').count() === 30 && await t.getByTestId('record-heat').getByRole('cell').count() === 7 * 24)
  await sessions.nth(1).getByRole('button', { name: '▼ Xem từng câu' }).click()
  const table = sessions.nth(1).getByTestId('record-answers')
  check('A4 "Xem từng câu": each answer with time, the word, what was typed, right / wrong',
    await ok(table.waitFor({ timeout: 15_000 })) && await table.locator('tbody tr').count() === 2
    && /dok/.test(await table.textContent()) && /✗ Sai/.test(await table.textContent()) && /con chó/.test(await table.textContent()))
  const hwCard = t.getByTestId('record-homework')
  await hwCard.getByText('2 lần nộp · chấm lại 1 lần').click()
  check('A5 homework: both hand-ins and the grade that was replaced',
    await hwCard.getByText('I has a cat.').isVisible() && await hwCard.getByText('I have a cat.').first().isVisible()
    && await hwCard.getByText(/Điểm cũ 6/).isVisible() && await hwCard.getByText('Điểm 8', { exact: true }).isVisible())
  check('A6 words the student wrote, and the log about the student',
    await t.getByTestId('record-notebook').getByText('kite').isVisible()
    && await rec.getByTestId('activity-log').getByText('Em nộp bài').count() === 2)
  await t.screenshot({ path: path.join(shots, 'A_record.png'), fullPage: true })

  // Excel: downloaded, read back.
  const [download] = await Promise.all([t.waitForEvent('download', { timeout: 30_000 }), t.getByRole('button', { name: /Tải Excel/ }).click()])
  const file = path.join(shots, download.suggestedFilename())
  await download.saveAs(file)
  const wb = XLSX.readFile(file)
  const rows = (name) => XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, defval: '' })
  const answersSheet = rows('Từng câu trả lời')
  check('A7 Excel: 10 sheets, every answer (with "dok"), both hand-ins, the log',
    /^Ho-so-Le-Minh-An-/.test(download.suggestedFilename())
    && JSON.stringify(wb.SheetNames) === JSON.stringify(['Tổng quan', 'Buổi học', 'Từng câu trả lời', 'Bài tập', 'Bài kiểm tra', 'Từ em tự soạn', 'Nhật ký', 'Từng tuần', 'Lời hứa của em', 'Bài tự nộp'])
    && answersSheet.length === 4 && answersSheet.some((r) => r.includes('dok') && r.includes('Sai'))
    && rows('Bài tập')[1].includes(2) && rows('Nhật ký').length >= 5,
    `${download.suggestedFilename()} · ${answersSheet.length - 1} answers`)

  await t.getByRole('radio', { name: '180 ngày' }).click()
  check('A8 180 days (everything kept)', await ok(rec.getByText(/^[12]\/180$/).waitFor({ timeout: 15_000 })))
  await t.emulateMedia({ media: 'print' })
  check('A9 print: no menu, no buttons, the record stays',
    !(await t.locator('header').first().isVisible()) && !(await t.getByRole('button', { name: /Tải Excel/ }).isVisible()) && await rec.getByText('Lê Minh An').first().isVisible())
  await t.pdf({ path: path.join(shots, 'A_record_print.pdf'), format: 'A4', printBackground: true }).catch(() => {})
  await t.emulateMedia({ media: 'screen' })

  // From the monitoring table too.
  await t.goto(`${BASE}/app/classes/${cls.id}?tab=monitoring`)
  await t.getByRole('link', { name: 'Trần Thanh Bình' }).first().click()
  check('A10 "📊 Theo dõi": a student name opens their record', await ok(rec.getByRole('heading', { name: 'Trần Thanh Bình' }).waitFor({ timeout: 15_000 })))

  // A removed student: still readable, from the class log.
  await api('DELETE', `/classes/${cls.id}/students/${binh.user.id}`, teacher)
  await t.goto(`${BASE}/app/classes/${cls.id}?tab=records`)
  await t.getByTestId('activity-log').getByText('Xóa em khỏi lớp').waitFor({ timeout: 15_000 })
  await t.getByTestId('activity-log').getByRole('link', { name: 'Trần Thanh Bình' }).first().click()
  check('A11 a removed student: the record still opens, marked "Em đã rời lớp", with their answers',
    await ok(rec.getByText('Em đã rời lớp').waitFor({ timeout: 15_000 })) && await sessions.count() === 1)

  // Another teacher cannot.
  const other = (await api('POST', '/auth/teachers', null, { name: 'Cô Khác', email: `khac.${stamp}@test.vn`, password: 'matkhau123', inviteCode: 'GV-DEV' }))
  const o = await newPage()
  await login(o, `khac.${stamp}@test.vn`, 'matkhau123')
  await o.waitForURL(/\/app/)
  await o.goto(`${BASE}/app/classes/${cls.id}/students/${an.user.id}`)
  check('A12 another teacher: an error page with a way back, no data', await ok(o.getByTestId('page-error').waitFor({ timeout: 15_000 })) && !(await o.getByText('dok').count()))
  void other

  // Phone.
  const ph = await newPage({ width: 390, height: 844 })
  await login(ph, email, 'matkhau123')
  await ph.waitForURL(/\/app/)
  await ph.goto(`${BASE}/app/classes/${cls.id}/students/${an.user.id}`)
  await ph.getByTestId('record-session').first().waitFor({ timeout: 15_000 })
  check('A13 phone: the record fits the screen', await noHScroll(ph))
  await ph.screenshot({ path: path.join(shots, 'A_record_phone.png'), fullPage: true })

  // ── B. Parents' "🕒 Nhật ký học" ─────────────────────────────────────
  const [rep] = await api('POST', `/classes/${cls.id}/progress-reports`, teacher, { studentIds: [an.user.id], days: 7, sections: ['studyLog'] })
  const parent = await newPage({ width: 390, height: 844 })
  await parent.goto(`${BASE}/phieu/${rep.token}`)
  const log = parent.getByTestId('report-study-log')
  check('B1 parents: the study log with the same 2 sessions, no wrong words, nothing else',
    await ok(log.waitFor({ timeout: 15_000 })) && await log.getByRole('listitem').count() === 2
    && /2\s*buổi tự học/.test(await log.textContent()) && !(await parent.getByText('dok').count()) && !(await parent.getByTestId('report-words').count()))
  check('B2 parents on a phone: fits the screen', await noHScroll(parent))
  await parent.screenshot({ path: path.join(shots, 'B_parent_study_log.png'), fullPage: true })

  // Refused calls on purpose (a refresh with no session yet → 401, another teacher → 403) show up as "Failed to load resource".
  const relevant = consoleErrors.filter((e) => !/Failed to load resource/.test(e))
  check('C1 no errors in the pages', relevant.length === 0, relevant.slice(0, 3).join(' | '))
} catch (err) {
  check('scenario ran to the end', false, String(err?.stack ?? err))
} finally {
  await browser.close()
}

const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} đạt`)
process.exit(failed.length ? 1 : 0)
