// Browser scenario for phase 7: "Xếp loại từ" (graded by the server, teacher report)
// + students' own word groups (teacher looks only). Run via npm run e2e.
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
  await ctx.addInitScript(speechStub)
  const page = await ctx.newPage()
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()) })
  page.on('pageerror', (e) => consoleErrors.push(String(e)))
  page.on('dialog', (d) => d.accept())
  pages.push(page)
  return page
}
const stamp = Date.now().toString(36)
const classSection = (p) => p.locator('div.rounded-3xl', { has: p.getByRole('heading', { name: /Từ của buổi học/ }) })
const noHScroll = (p) => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
const WORDS = { cat: 'con mèo', run: 'chạy', happy: 'vui', water: 'nước', quickly: 'nhanh', dog: 'con chó' }
// What the right box is for each word (dictionary: water = noun + verb → either is right).
const RIGHT = { cat: 'Danh từ (n)', run: 'Động từ (v)', happy: 'Tính từ (adj)', water: 'Động từ (v)' }

async function paste(cs, text, count) {
  await cs.getByRole('tab', { name: '📋 Dán nhiều từ' }).click()
  await cs.locator('textarea').fill(text)
  await cs.getByRole('button', { name: `Lưu ${count} từ` }).click()
  await cs.getByText(`Đã lưu ${count} từ.`).waitFor({ timeout: 15_000 })
}

try {
  // ── Teacher: class, words of 2 days, boxes ─────────────────────────
  const t = await newPage()
  await t.goto(`${BASE}/register`)
  await t.getByLabel('Họ tên').fill('Cô Thu')
  await t.getByLabel('Email').fill(`thu.${stamp}@test.vn`)
  await t.getByLabel('Mật khẩu').fill('matkhau123')
  await t.getByLabel('Mã mời giáo viên').fill('GV-DEV')
  await t.getByRole('button', { name: 'Tạo tài khoản' }).click()
  await t.getByRole('button', { name: '+ Tạo lớp mới' }).first().click()
  await t.getByLabel('Tên lớp').fill('Lớp Loại Từ')
  await t.getByRole('button', { name: 'Tạo lớp', exact: true }).click()
  await t.getByText('Lớp Loại Từ').first().click()
  await t.getByRole('tab', { name: '📚 Từ vựng' }).waitFor()
  await paste(classSection(t), Object.entries(WORDS).filter(([w]) => w !== 'dog').map(([w, m]) => `${w} - ${m}`).join('\n'), 5)
  await t.getByLabel('Chọn ngày học khác').fill('2026-11-28')
  await t.getByRole('heading', { name: /28\/11\/2026/ }).waitFor()
  await paste(classSection(t), `dog - ${WORDS.dog}`, 1)

  await t.getByRole('tab', { name: '🧩 Loại từ & nhóm' }).click()
  const boxesGroup = t.getByRole('group', { name: 'Các hộp loại từ của lớp' })
  await boxesGroup.waitFor()
  const pressed = await boxesGroup.locator('button[aria-pressed="true"]').allTextContents()
  check('T1 default boxes 1. Danh từ 2. Động từ 3. Tính từ', pressed.join('|') === '1. Danh từ (n)|2. Động từ (v)|3. Tính từ (adj)', pressed.join('|'))
  check('T1b words left out are named (quickly = adverb)', await ok(t.getByText(/1 từ của lớp chưa có loại từ thuộc các hộp.*quickly/).waitFor({ timeout: 10_000 })))
  check('T1c empty report says nobody did it yet', await t.getByText(/Chưa em nào làm bài xếp loại từ/).isVisible())
  // Fewer than 2 boxes cannot be saved.
  await boxesGroup.getByRole('button', { name: /Động từ/ }).click()
  await boxesGroup.getByRole('button', { name: /Tính từ/ }).click()
  check('T2 one box: warned, save disabled', await t.getByText('Chọn từ 2 đến 4 hộp.').isVisible() && await t.getByRole('button', { name: 'Lưu các hộp' }).isDisabled())
  // Add Trạng từ → quickly joins the exercise; then back to the 3 defaults.
  await boxesGroup.getByRole('button', { name: /Động từ/ }).click()
  await boxesGroup.getByRole('button', { name: /Trạng từ/ }).click()
  await t.getByRole('button', { name: 'Lưu các hộp' }).click()
  check('T2b saved: Danh từ, Động từ, Trạng từ', await ok(t.getByText(/Đã lưu\. Từ giờ học sinh xếp vào: Danh từ \(n\) \/ Động từ \(v\) \/ Trạng từ \(adv\)/).waitFor({ timeout: 10_000 })))
  // Adverb box in, adjective box out: quickly joins the exercise, happy is now the word left out.
  check('T2c left-out word follows the boxes (happy, not quickly)', await ok(t.getByText(/1 từ của lớp chưa có loại từ thuộc các hộp nên không có trong bài \(VD: happy\)/).waitFor({ timeout: 10_000 })))
  await boxesGroup.getByRole('button', { name: /Trạng từ/ }).click()
  await boxesGroup.getByRole('button', { name: /Tính từ/ }).click()
  await t.getByRole('button', { name: 'Lưu các hộp' }).click()
  await t.getByText(/Đã lưu\. Từ giờ học sinh xếp vào: Danh từ \(n\) \/ Động từ \(v\) \/ Tính từ \(adj\)/).waitFor({ timeout: 10_000 })
  await t.getByRole('tab', { name: /Học sinh & mã lớp/ }).click()
  const code = (await t.getByTestId('join-code').textContent()).trim()

  // ── Student: sort a day ─────────────────────────────────────────────
  const s = await newPage({ width: 390, height: 844 })
  await s.goto(`${BASE}/join?code=${code}`)
  await s.getByLabel('Họ tên của em').fill('Phạm Gia Huy')
  await s.getByLabel('Tên đăng nhập').fill(`giahuy.${stamp}`)
  await s.getByLabel('Mật khẩu', { exact: true }).fill('123456')
  await s.getByLabel('Nhập lại mật khẩu').fill('123456')
  await s.getByRole('button', { name: 'Tạo tài khoản và vào lớp' }).click()
  await s.getByText('Xem từ cô dạy và ghi từ vào sổ của em.').click({ timeout: 15_000 })
  const sortBtn = s.getByRole('button', { name: '🧩 Xếp loại từ (4 từ)' })
  check('S1 day button counts the 4 sortable words (not quickly)', await ok(sortBtn.waitFor({ timeout: 10_000 })))
  check('S1b no "luyện lại" before any mistake', !(await s.getByRole('button', { name: /Luyện lại .* từ em xếp sai/ }).count()))
  await sortBtn.click()

  const seen = []
  let firstRun = true
  for (let i = 0; i < 10; i++) {
    const done = s.getByRole('heading', { name: 'Xong bài xếp loại từ!' })
    await s.getByTestId('sort-word').or(done).first().waitFor({ timeout: 15_000 })
    if (await done.isVisible()) break
    const word = (await s.getByTestId('sort-word').textContent()).trim()
    seen.push(word)
    if (i === 0) await s.screenshot({ path: path.join(shots, 'S2_sort_question.png'), fullPage: true })
    if (word === 'run' && firstRun) {
      firstRun = false
      await s.getByRole('button', { name: 'Danh từ (n)' }).click() // wrong on purpose
      const fb = await s.getByRole('status').textContent()
      check('S2 wrong answer: told the right box, word comes back', fb.includes('Chưa đúng') && fb.includes('“run” là Động từ (v).') && fb.includes('quay lại cuối bài'), fb)
      await s.screenshot({ path: path.join(shots, 'S2_sort_wrong.png'), fullPage: true })
    } else if (word === 'happy') {
      await s.keyboard.press('3') // keyboard: box 3 = Tính từ
    } else {
      await s.getByRole('button', { name: RIGHT[word] }).click()
    }
    if (word === 'water') check('S3 "water" (noun + verb) right in Động từ', (await s.getByRole('status').textContent()).includes('Đúng rồi'))
    await s.getByRole('button', { name: 'Tiếp →' }).click()
  }
  check('S4 round = the 4 words, run again at the end', seen.length === 5 && seen[4] === 'run' && ['cat', 'happy', 'run', 'water'].every((w) => seen.includes(w)), seen.join(','))
  check('S4b summary: 3/4 right first time, run listed', await s.getByText('Đúng ngay lần đầu: 3/4 từ').isVisible()
    && (await s.getByRole('list', { name: 'Các từ em xếp nhầm' }).textContent()).includes('run: em chọn Danh từ, đúng là Động từ (v)'))
  check('M1 sort page fits 390px', await noHScroll(s))
  await s.screenshot({ path: path.join(shots, 'S4_sort_done.png'), fullPage: true })

  // S5 "luyện lại" while OFFLINE: answers wait on the device, then reach the server
  await s.getByRole('button', { name: 'Về lớp' }).click()
  const retryBtn = s.getByRole('button', { name: '🧩 Luyện lại 1 từ em xếp sai' })
  check('S5 class page offers to practise the 1 wrong word', await ok(retryBtn.waitFor({ timeout: 15_000 })))
  await retryBtn.click()
  await s.getByTestId('sort-word').waitFor()
  check('S5b the round is just "run"', (await s.getByTestId('sort-word').textContent()).trim() === 'run')
  await s.context().setOffline(true)
  await s.getByRole('button', { name: 'Động từ (v)' }).click()
  await s.getByRole('button', { name: 'Tiếp →' }).click()
  check('S5c offline: answer kept on the device, said plainly', await ok(s.getByText('⏳ 1 câu đang chờ lưu lên máy chủ — đừng lo, máy vẫn giữ.').waitFor({ timeout: 15_000 })))
  await s.context().setOffline(false)
  check('S5d back online: sent by itself', await ok(s.getByText(/câu đang chờ lưu/).waitFor({ state: 'hidden', timeout: 30_000 })))
  await s.getByRole('button', { name: 'Về lớp' }).click()
  await s.getByRole('button', { name: '📂 Nhóm từ của em' }).waitFor({ timeout: 10_000 })
  await s.waitForTimeout(1500)
  check('S5e nothing left to practise', !(await s.getByRole('button', { name: /Luyện lại .* từ em xếp sai/ }).count()))

  // ── Student: own groups ─────────────────────────────────────────────
  await s.getByRole('button', { name: '📂 Nhóm từ của em' }).click()
  await s.getByRole('heading', { name: '✨ Tạo nhóm đầu tiên của em' }).waitFor({ timeout: 10_000 })
  await s.getByLabel('Tên nhóm').fill('Con vật')
  await s.getByRole('radio', { name: '🐾' }).click()
  await s.getByRole('button', { name: 'Tạo nhóm' }).click()
  check('G1 group created and selected', await ok(s.getByRole('heading', { name: /🐾 Con vật \(0 từ\)/ }).waitFor({ timeout: 10_000 })))
  await s.getByLabel('Tên nhóm').fill('con VẬT')
  check('G2 same name refused while typing', await ok(s.getByText('Em đã có nhóm tên này rồi.').waitFor({ timeout: 10_000 }))
    && await s.getByRole('button', { name: 'Tạo nhóm' }).isDisabled())
  await s.getByLabel('Tên nhóm').fill('')
  check('G2b message gone once the name is cleared', await ok(s.getByText('Em đã có nhóm tên này rồi.').waitFor({ state: 'hidden', timeout: 5_000 })))

  await s.getByRole('button', { name: '➕ Thêm từ vào nhóm' }).click()
  await s.getByLabel('Tìm từ').fill('con cho') // typed without accents
  const chip = (w) => s.locator('button[aria-pressed]', { hasText: new RegExp(`^(✓ )?${w} ·`) })
  await chip('dog').waitFor({ timeout: 10_000 })
  check('G3 search without accents finds "con chó" from another day', (await s.locator('button[aria-pressed]').count()) === 1)
  await chip('dog').click()
  await s.getByLabel('Tìm từ').fill('')
  await s.getByLabel('Loại từ').selectOption({ label: 'Danh từ (n)' })
  check('G3b filter by part of speech: nouns only', !(await chip('run').count()) && await chip('cat').isVisible())
  await chip('cat').click()
  await s.getByRole('button', { name: 'Thêm 2 từ vào nhóm' }).click()
  await s.getByRole('heading', { name: /🐾 Con vật \(2 từ\)/ }).waitFor({ timeout: 10_000 })
  check('G4 two words of two days in the group', await s.getByText('28/11').first().isVisible())

  await s.getByRole('button', { name: 'Đổi tên' }).click()
  await s.getByLabel('Tên nhóm').first().fill('Động vật')
  await s.getByRole('radio', { name: '🌳' }).first().click()
  await s.getByRole('button', { name: 'Lưu', exact: true }).click()
  check('G5 renamed, new icon', await ok(s.getByRole('heading', { name: /🌳 Động vật \(2 từ\)/ }).waitFor({ timeout: 10_000 })))
  await s.getByRole('button', { name: 'Bỏ dog khỏi nhóm' }).click()
  check('G6 word taken out', await ok(s.getByRole('heading', { name: /🌳 Động vật \(1 từ\)/ }).waitFor({ timeout: 10_000 })))
  check('M2 groups page fits 390px', await noHScroll(s))
  await s.screenshot({ path: path.join(shots, 'G_groups_mobile.png'), fullPage: true })

  await s.getByRole('button', { name: '▶ Học nhóm này' }).click()
  check('G7 study the group: its title', await ok(s.getByText('🌳 Học nhóm "Động vật"').waitFor({ timeout: 10_000 })))
  for (let i = 0; i < 6; i++) {
    const done = s.getByRole('heading', { name: 'Xong buổi học!' })
    if (await done.isVisible()) break
    await answerCurrent(s, true, WORDS)
    await s.getByRole('button', { name: 'Tiếp →' }).click()
    await s.waitForTimeout(300)
  }
  check('G7b group session finished', await ok(s.getByRole('heading', { name: 'Xong buổi học!' }).waitFor({ timeout: 10_000 })))

  // ── Teacher: results + groups (look only) ───────────────────────────
  // The teacher's page was opened before the student joined: switching tab must pick them up.
  await t.getByRole('tab', { name: '🧩 Loại từ & nhóm' }).click()
  check('T2d student who joined while the page was open is listed', await ok(t.getByRole('tab', { name: '👧 Học sinh & mã lớp (1)' }).waitFor({ timeout: 10_000 })))
  const table = t.getByRole('table', { name: 'Kết quả xếp loại từ từng em' })
  await table.waitFor({ timeout: 10_000 })
  const row = table.locator('tr', { hasText: 'Phạm Gia Huy' })
  await row.waitFor({ timeout: 10_000 })
  const cells = (await row.locator('td').allTextContents()).map((c) => c.trim())
  // 4 first answers (3 right) + the practice round (1 right, sent after being offline) = 5 answers, 4 right.
  check('T3 student row: 5 answers, 80%, 0 still wrong', cells[1] === '5' && cells[2] === '80%' && cells[3] === '0', cells.join(' | '))
  await t.getByRole('button', { name: 'Xem từ Phạm Gia Huy xếp sai' }).click()
  const mistakes = await t.getByRole('list', { name: 'Từ Phạm Gia Huy xếp sai' }).textContent()
  check('T3b mistake shown with what was picked, marked fixed', mistakes.includes('✅') && mistakes.includes('run: em chọn Danh từ — đúng là Động từ (v)') && mistakes.includes('đã xếp đúng lại'), mistakes)
  check('T3c class-wide: run is the confused word', (await t.getByRole('list', { name: 'Từ cả lớp hay xếp nhầm' }).textContent()).includes('run — đúng là Động từ (v); 1 em nhầm'))
  await t.getByLabel('Xem nhóm từ của học sinh').selectOption({ label: 'Phạm Gia Huy' })
  check('T4 teacher sees the student’s group', await ok(t.getByText(/🌳 Động vật/).waitFor({ timeout: 10_000 })) && await t.getByText('con mèo').isVisible())
  check('T4b teacher cannot change it (no buttons)', !(await t.getByRole('button', { name: /Bỏ .* khỏi nhóm/ }).count()))
  await t.screenshot({ path: path.join(shots, 'T_sorting_tab.png'), fullPage: true })

  // ── Shared device: the student signs out, the teacher signs in on the same browser ──
  // Student and teacher views of a class share a cache key; the student's cached copy
  // (no student list, no join code) must not reach the teacher's page.
  const classPath = new URL(t.url()).pathname
  await s.goto(`${BASE}/app/classes/${classPath.split('/')[3]}`)
  await s.getByRole('button', { name: '📂 Nhóm từ của em' }).waitFor({ timeout: 10_000 })
  await s.getByRole('button', { name: 'Đăng xuất' }).click()
  await s.getByLabel('Tên đăng nhập hoặc email').fill(`thu.${stamp}@test.vn`)
  await s.getByLabel('Mật khẩu').fill('matkhau123')
  await s.getByRole('button', { name: 'Đăng nhập' }).click()
  // Login returns to the class page the student was on — an in-app navigation, so the cache survives (a reload would hide the bug).
  check('L1 shared device: teacher signed in after the student sees the full class page', await ok(s.getByRole('tab', { name: '👧 Học sinh & mã lớp (1)' }).waitFor({ timeout: 10_000 })))
} catch (err) {
  check('SCENARIO CRASHED', false, String(err).split('\n').slice(0, 3).join(' '))
  for (const [i, p] of pages.entries()) await p.screenshot({ path: path.join(shots, `CRASH_${i}.png`), fullPage: true }).catch(() => {})
} finally {
  // Offline on purpose in S5: the browser logs the failed request.
  const real = consoleErrors.filter((e) => !/status of 40[134]/.test(e) && !/ERR_INTERNET_DISCONNECTED|Failed to load resource/.test(e))
  check('Z1 no console errors', real.length === 0, real.slice(0, 3).join(' | '))
  await browser.close()
  const failed = results.filter((r) => !r.ok)
  console.log(`\n${results.length - failed.length}/${results.length} passed`)
  process.exit(failed.length ? 1 : 0)
}
