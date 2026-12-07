// Browser scenario for phase 6 (pronunciation US/UK + part of speech). Run via npm run e2e.
// Every expected IPA below is what the app's own dictionary returns (checked with lookupWord).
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
const notebookSection = (p) => p.locator('div.rounded-3xl', { has: p.getByRole('heading', { name: /Sổ từ của em/ }) })
const teacherWordsSection = (p) => p.locator('div.rounded-3xl', { has: p.getByRole('heading', { name: /Từ cô dạy/ }) })
// `has` is matched INSIDE each li, so it must be a page-relative locator, not one chained from `sec`.
const row = (sec, word) => sec.locator('li', { has: sec.page().locator('span.text-lg', { hasText: new RegExp(`^${word}$`) }) })
const text = async (loc) => (await loc.textContent()) ?? ''

const WORDS = {
  giraffe: 'con hươu cao cổ', run: 'chạy', zxqv: 'từ lạ', tomato: 'cà chua',
  banana: 'quả chuối', beautiful: 'đẹp', water: 'nước', cat: 'con mèo', apple: 'quả táo', cherry: 'quả anh đào',
}

/** Type one word in the "Gõ từng từ" form and wait for the dictionary status line. */
async function typeWord(sec, word, status) {
  await sec.getByLabel('Từ tiếng Anh').fill(word)
  await sec.getByLabel('Nghĩa', { exact: true }).fill(WORDS[word])
  await sec.getByText(status).waitFor({ timeout: 10_000 })
}
/** Save the typed word and wait until THAT word is listed ("Đã lưu 1 từ." may still show from the last one). */
async function add(sec) {
  const word = await sec.getByLabel('Từ tiếng Anh').inputValue()
  await sec.getByRole('button', { name: 'Thêm', exact: true }).click()
  await row(sec, word.trim()).waitFor({ timeout: 10_000 })
  for (let i = 0; i < 50 && (await sec.getByLabel('Từ tiếng Anh').inputValue()) !== ''; i++) await sec.page().waitForTimeout(200)
}
const AUTO = 'App tự điền từ từ điển — kiểm tra lại nhé.'

try {
  // ── Teacher ─────────────────────────────────────────────────────────
  const t = await newPage()
  await t.goto(`${BASE}/register`)
  await t.getByLabel('Họ tên').fill('Cô Mai')
  await t.getByLabel('Email').fill(`mai.${stamp}@test.vn`)
  await t.getByLabel('Mật khẩu').fill('matkhau123')
  await t.getByLabel('Mã mời giáo viên').fill('GV-DEV')
  await t.getByRole('button', { name: 'Tạo tài khoản' }).click()
  await t.getByRole('button', { name: '+ Tạo lớp mới' }).first().click()
  await t.getByLabel('Tên lớp').fill('Lớp Phiên Âm')
  await t.getByRole('button', { name: 'Tạo lớp', exact: true }).click()
  await t.getByText('Lớp Phiên Âm').first().click()
  await t.getByRole('tab', { name: '📚 Từ vựng' }).waitFor()
  const cs = classSection(t)

  // D1 typed word: dictionary fills both accents + part of speech before saving
  await typeWord(cs, 'giraffe', AUTO)
  const us1 = await cs.getByLabel('🇺🇸 Phiên âm Anh-Mỹ').inputValue()
  const uk1 = await cs.getByLabel('🇬🇧 Phiên âm Anh-Anh').inputValue()
  const noun1 = await cs.getByRole('button', { name: 'Danh từ (n)' }).getAttribute('aria-pressed')
  check('D1 typing "giraffe" fills US + UK + noun', us1 === 'dʒəˈræf' && uk1 === 'dʒɪˈrɑːf' && noun1 === 'true', `${us1} | ${uk1} | ${noun1}`)
  await t.screenshot({ path: path.join(shots, 'D1_type_autofill.png'), fullPage: true })
  await add(cs)
  const g = await text(row(cs, 'giraffe'))
  check('D1b saved word shows both pronunciations + "n"', g.includes('/dʒəˈræf/') && g.includes('/dʒɪˈrɑːf/') && await row(cs, 'giraffe').getByLabel('Danh từ').isVisible(), g)
  check('D1c form cleared, details editor gone', !(await cs.getByLabel('🇺🇸 Phiên âm Anh-Mỹ').count()))

  // D2 teacher edits before saving: kept exactly as edited
  await typeWord(cs, 'run', AUTO)
  await cs.getByLabel('🇺🇸 Phiên âm Anh-Mỹ').fill('rʌn')
  await cs.getByRole('button', { name: 'Danh từ (n)' }).click()
  check('D2 edit marks "Đã sửa tay"', await cs.getByText('Đã sửa tay — sẽ lưu đúng như trên.').isVisible())
  await add(cs)
  const runRow = row(cs, 'run')
  check('D2b saved with verb + noun, same IPA shown once', await runRow.getByLabel('Động từ').isVisible() && await runRow.getByLabel('Danh từ').isVisible() && (await text(runRow)).split('/rʌn/').length === 2, await text(runRow))

  // D3 unknown word: said plainly, saved without details
  await typeWord(cs, 'zxqv', 'Từ điển của app không có từ này — gõ tay nếu cần.')
  check('D3 unknown word reported', true)
  await add(cs)
  await t.waitForTimeout(1500) // let the button's dictionary check finish
  check('D3b no fill button for a word the dictionary cannot fill', !(await cs.getByRole('button', { name: /Điền phiên âm/ }).count()))

  // D4 teacher clears the details on purpose → saved EMPTY (server must not refill)
  await typeWord(cs, 'tomato', AUTO)
  check('D4 tomato US is the American form', (await cs.getByLabel('🇺🇸 Phiên âm Anh-Mỹ').inputValue()) === 'təˈmeɪtoʊ')
  await cs.getByLabel('🇺🇸 Phiên âm Anh-Mỹ').fill('')
  await cs.getByLabel('🇬🇧 Phiên âm Anh-Anh').fill('')
  await cs.getByRole('button', { name: 'Danh từ (n)' }).click()
  await add(cs)
  check('D4b cleared details stay empty after save', !(await text(row(cs, 'tomato'))).includes('/'))

  // D5 fill button: counts only what the dictionary CAN fill (tomato, not the unknown zxqv),
  // fills it, reports the unknown one, never touches the edited one
  const fillBtn = cs.getByRole('button', { name: /Điền phiên âm & loại từ còn trống \(1 từ\)/ })
  check('D5 fill button counts only the fillable word', await ok(fillBtn.waitFor({ timeout: 5000 })))
  await fillBtn.click()
  check('D5b result names filled + unknown counts', await ok(cs.getByText('Đã điền cho 1 từ. 1 từ còn ô trống mà từ điển của app không có — gõ tay ở nút Sửa.').waitFor({ timeout: 10_000 })))
  check('D5e button gone once nothing is fillable', !(await cs.getByRole('button', { name: /Điền phiên âm/ }).count()))
  const tom = await text(row(cs, 'tomato'))
  check('D5c tomato now filled', tom.includes('/təˈmeɪtoʊ/') && tom.includes('/təˈmɑːtəʊ/'), tom)
  check('D5d manually edited "run" unchanged', (await text(runRow)).includes('/rʌn/') && await runRow.getByLabel('Danh từ').isVisible())

  // D6 paste: "(n)" → part of speech, inline /ipa/ → both accents, dictionary for the rest, edit a row
  await cs.getByRole('tab', { name: '📋 Dán nhiều từ' }).click()
  await cs.locator('textarea').fill(`banana (n): ${WORDS.banana}\nbeautiful - ${WORDS.beautiful}\nwater /ˈwɔːtər/ - ${WORDS.water}`)
  await cs.getByRole('button', { name: 'Lưu 3 từ' }).waitFor()
  const table = cs.locator('table')
  await table.getByText('/bəˈnænə/').waitFor({ timeout: 10_000 })
  const tableText = await text(table)
  check('D6 preview shows dictionary IPA with "tự điền"', tableText.includes('/bəˈnɑːnə/') && tableText.includes('/ˈbjuːtəfəl/') && (await table.getByText('tự điền').count()) >= 2, tableText.slice(0, 200))
  check('D6b inline /ipa/ kept, meaning clean', tableText.includes('/ˈwɔːtər/') && !tableText.includes('(n)'))
  await t.screenshot({ path: path.join(shots, 'D6_paste_preview.png'), fullPage: true })
  await cs.getByRole('button', { name: 'Sửa phiên âm beautiful' }).click()
  await cs.getByLabel('🇺🇸 Phiên âm Anh-Mỹ').fill('ˈbjuːtɪfl')
  await cs.getByRole('button', { name: 'Sửa phiên âm beautiful' }).click() // "Xong"
  check('D6c row edit shown in preview', (await text(table)).includes('/ˈbjuːtɪfl/'))
  await cs.getByRole('button', { name: 'Lưu 3 từ' }).click()
  await cs.getByText('Đã lưu 3 từ.').waitFor({ timeout: 10_000 })
  const ban = row(cs, 'banana')
  check('D6d banana saved: meaning clean + noun + IPA', (await text(ban)).includes(WORDS.banana) && !(await text(ban)).includes('(n)') && await ban.getByLabel('Danh từ').isVisible() && (await text(ban)).includes('/bəˈnænə/'))
  check('D6e edited + inline IPA saved', (await text(row(cs, 'beautiful'))).includes('/ˈbjuːtɪfl/') && (await text(row(cs, 'water'))).includes('/ˈwɔːtər/'))

  // D7 accent choice: per device, survives a reload
  await t.getByRole('radio', { name: '🇬🇧 Anh-Anh' }).click()
  const gUk = await text(row(cs, 'giraffe'))
  check('D7 "Anh-Anh" shows only the UK form', gUk.includes('/dʒɪˈrɑːf/') && !gUk.includes('/dʒəˈræf/'), gUk)
  await t.reload()
  await row(classSection(t), 'giraffe').waitFor({ timeout: 10_000 })
  const gUk2 = await text(row(classSection(t), 'giraffe'))
  check('D7b choice remembered after reload', gUk2.includes('/dʒɪˈrɑːf/') && !gUk2.includes('/dʒəˈræf/') && await t.getByRole('radio', { name: '🇬🇧 Anh-Anh' }).getAttribute('aria-checked') === 'true')
  await t.getByRole('radio', { name: '🇺🇸 Anh-Mỹ' }).click()
  check('D7c "Anh-Mỹ" shows only the US form', (await text(row(classSection(t), 'giraffe'))).includes('/dʒəˈræf/') && !(await text(row(classSection(t), 'giraffe'))).includes('/dʒɪˈrɑːf/'))
  await t.getByRole('radio', { name: /Cả hai/ }).click()

  // D8 edit a saved word's pronunciation + part of speech (server keeps it after reload)
  const cs2 = classSection(t)
  await cs2.getByRole('button', { name: 'Sửa zxqv' }).click()
  const form = cs2.locator('li form')
  await form.getByLabel('🇺🇸 Phiên âm Anh-Mỹ').fill('ˈzɪk.svi')
  await form.getByRole('button', { name: 'Danh từ (n)' }).click()
  await form.getByRole('button', { name: 'Lưu', exact: true }).click()
  await row(cs2, 'zxqv').getByLabel('Danh từ').waitFor({ timeout: 10_000 })
  await t.reload()
  const z = row(classSection(t), 'zxqv')
  await z.waitFor({ timeout: 10_000 })
  check('D8 edited details saved on the server', (await text(z)).includes('/ˈzɪk.svi/') && await z.getByLabel('Danh từ').isVisible(), await text(z))
  check('D8b UK still empty (unknown) but no endless fill button', !(await classSection(t).getByRole('button', { name: /Điền phiên âm/ }).count()))
  await t.screenshot({ path: path.join(shots, 'D8_teacher_list.png'), fullPage: true })

  // D9 typing the NEXT word while the previous one is still saving: nothing typed is lost,
  // and the next word gets its OWN dictionary details (not the previous word's edit).
  await classSection(t).getByRole('tab', { name: '⌨️ Gõ từng từ' }).click().catch(() => {})
  const c9 = classSection(t)
  await t.route('**/api/vocab-words', async (route) => {
    if (route.request().method() === 'POST') await new Promise((r) => setTimeout(r, 1500))
    await route.continue()
  })
  await typeWord(c9, 'apple', AUTO)
  await c9.getByLabel('🇺🇸 Phiên âm Anh-Mỹ').fill('ˈæp.əl') // manual edit of apple only
  await c9.getByRole('button', { name: 'Thêm', exact: true }).click()
  await c9.getByLabel('Từ tiếng Anh').fill('cherry')
  await c9.getByLabel('Nghĩa', { exact: true }).fill(WORDS.cherry)
  await row(c9, 'apple').waitFor({ timeout: 10_000 })
  await t.unroute('**/api/vocab-words')
  check('D9 next word typed during the save is kept', (await c9.getByLabel('Từ tiếng Anh').inputValue()) === 'cherry' && (await c9.getByLabel('Nghĩa', { exact: true }).inputValue()) === WORDS.cherry)
  await c9.getByText(AUTO).waitFor({ timeout: 10_000 })
  check('D9b next word gets its own details, not the previous edit', (await c9.getByLabel('🇺🇸 Phiên âm Anh-Mỹ').inputValue()) === 'ˈtʃeri')
  await add(c9)
  check('D9c both saved with their own pronunciation', (await text(row(c9, 'apple'))).includes('/ˈæp.əl/') && (await text(row(c9, 'cherry'))).includes('/ˈtʃeri/'))

  await t.getByRole('tab', { name: /Học sinh & mã lớp/ }).click()
  const code = (await t.getByTestId('join-code').textContent()).trim()

  // ── Student ─────────────────────────────────────────────────────────
  const s = await newPage({ width: 390, height: 844 })
  await s.goto(`${BASE}/join?code=${code}`)
  await s.getByLabel('Họ tên của em').fill('Lê Bảo Anh')
  await s.getByLabel('Tên đăng nhập').fill(`baoanh.${stamp}`)
  await s.getByLabel('Mật khẩu', { exact: true }).fill('123456')
  await s.getByLabel('Nhập lại mật khẩu').fill('123456')
  await s.getByRole('button', { name: 'Tạo tài khoản và vào lớp' }).click()
  await s.getByText('Xem từ cô dạy và ghi từ vào sổ của em.').click({ timeout: 15_000 })
  await s.getByRole('heading', { name: /Từ cô dạy \(9\)/ }).waitFor({ timeout: 10_000 })
  const tw = teacherWordsSection(s)
  check('S1 student sees pronunciation + POS of teacher words (both accents by default)', (await text(row(tw, 'giraffe'))).includes('/dʒəˈræf/') && (await text(row(tw, 'giraffe'))).includes('/dʒɪˈrɑːf/') && await row(tw, 'giraffe').getByLabel('Danh từ').isVisible())
  check('S1b no fill button for teacher words', !(await s.getByRole('button', { name: /Điền phiên âm/ }).count()))

  // S2 own word saved without details → student fills only their own
  const ns = notebookSection(s)
  await typeWord(ns, 'cat', AUTO)
  await ns.getByLabel('🇺🇸 Phiên âm Anh-Mỹ').fill('')
  await ns.getByLabel('🇬🇧 Phiên âm Anh-Anh').fill('')
  await ns.getByRole('button', { name: 'Danh từ (n)' }).click()
  await add(ns)
  const sFill = ns.getByRole('button', { name: /Điền phiên âm & loại từ còn trống \(1 từ\)/ })
  check('S2 fill button for the student’s own word', await ok(sFill.waitFor({ timeout: 5000 })))
  await sFill.click()
  await ns.getByText('Đã điền cho 1 từ.').waitFor({ timeout: 10_000 })
  check('S2b own word filled', (await text(row(ns, 'cat'))).includes('/kæt/') && await row(ns, 'cat').getByLabel('Danh từ').isVisible(), await text(row(ns, 'cat')))
  check('M1 student page has no horizontal scroll at 390px', !(await s.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)))
  await s.screenshot({ path: path.join(shots, 'S_student_mobile.png'), fullPage: true })

  // S3 study: pronunciation on the card + under a shown English word + after answering,
  // NEVER under a meaning (it would give the answer away).
  await s.getByRole('button', { name: /Học 10 từ của ngày này/ }).click()
  const sound = s.getByTestId('word-sound')
  const card = s.getByRole('button', { name: 'Em nhớ rồi, kiểm tra thôi →' })
  const meanings = new Set(Object.values(WORDS))
  let cards = 0, cardsWithSound = 0, wordPrompts = 0, wordPromptsWithSound = 0, meaningPrompts = 0, leaks = 0, feedbacks = 0, feedbackWithSound = 0
  for (let i = 0; i < 40; i++) {
    const done = s.getByRole('heading', { name: 'Xong buổi học!' })
    await card.or(s.locator('.text-4xl')).or(done).first().waitFor({ timeout: 30_000 })
    if (await done.isVisible()) break
    if (await card.isVisible()) {
      cards += 1
      if (await sound.count()) cardsWithSound += 1
      if (i === 0) await s.screenshot({ path: path.join(shots, 'S3_flashcard.png'), fullPage: true })
      await card.click()
    }
    await s.locator('.text-4xl').first().waitFor({ timeout: 30_000 })
    const prompt = (await s.locator('.text-4xl').first().textContent()).trim()
    if (meanings.has(prompt)) { meaningPrompts += 1; if (await sound.count()) leaks += 1 }
    else { wordPrompts += 1; if (await sound.count()) wordPromptsWithSound += 1 }
    await answerCurrent(s, true, WORDS)
    const next = s.getByRole('button', { name: 'Tiếp →' })
    await next.waitFor({ timeout: 10_000 })
    feedbacks += 1
    if (await sound.count()) feedbackWithSound += 1
    await next.click()
  }
  const finished = await s.getByRole('heading', { name: 'Xong buổi học!' }).isVisible()
  // Every word now has a pronunciation (zxqv was given one in D8), so every card / word prompt / feedback shows it.
  check('S3 session finished', finished, `${feedbacks} answers`)
  check('S3b every flashcard shows pronunciation', cards === 10 && cardsWithSound === cards, `${cardsWithSound}/${cards}`)
  check('S3c word prompts show pronunciation', wordPromptsWithSound === wordPrompts, `${wordPromptsWithSound}/${wordPrompts}`)
  check('S3d NO pronunciation under a meaning before answering', leaks === 0, `${meaningPrompts} meaning prompts, ${leaks} leaks`)
  check('S3e every answer feedback shows pronunciation', feedbacks >= 10 && feedbackWithSound === feedbacks, `${feedbackWithSound}/${feedbacks}`)
  check('M2 study page has no horizontal scroll at 390px', !(await s.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)))
} catch (err) {
  check('SCENARIO CRASHED', false, String(err).split('\n').slice(0, 3).join(' '))
  for (const [i, p] of pages.entries()) await p.screenshot({ path: path.join(shots, `CRASH_${i}.png`), fullPage: true }).catch(() => {})
} finally {
  const real = consoleErrors.filter((e) => !/status of 40[134]/.test(e))
  check('Z1 no console errors', real.length === 0, real.slice(0, 3).join(' | '))
  await browser.close()
  const failed = results.filter((r) => !r.ok)
  console.log(`\n${results.length - failed.length}/${results.length} passed`)
  process.exit(failed.length ? 1 : 0)
}
