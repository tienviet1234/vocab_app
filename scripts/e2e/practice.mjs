// Browser scenario for phase 8: listening questions ("🎧 Nghe & gõ"), difficult words
// ("😣 Luyện từ khó"), "⚡ Ôn nhanh 60 giây" (graded again by the server). Run via npm run e2e.
import { chromium } from 'playwright-core'
import path from 'node:path'
import fs from 'node:fs'
import { answerCurrent, lastSpoken, speechStub } from './helpers.mjs'

const BASE = process.env.E2E_BASE ?? 'http://localhost:5174'
const shots = process.argv[2]
fs.mkdirSync(shots, { recursive: true })
const results = []
const check = (name, cond, detail = '') => { results.push({ name, ok: !!cond, detail }); console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`) }
const ok = (p) => p.then(() => true, () => false)

const browser = await chromium.launch({ channel: 'msedge', headless: true })
const consoleErrors = []
const pages = []
async function newPage(viewport = { width: 1280, height: 900 }, speech = {}) {
  const ctx = await browser.newContext({ viewport, locale: 'vi-VN' })
  await ctx.addInitScript(speechStub, speech)
  const page = await ctx.newPage()
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()) })
  page.on('pageerror', (e) => consoleErrors.push(String(e)))
  page.on('dialog', (d) => d.accept())
  pages.push(page)
  return page
}
const stamp = Date.now().toString(36)
const noHScroll = (p) => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
const WORDS = { cat: 'con mèo', dog: 'con chó', run: 'chạy', happy: 'vui', water: 'nước', book: 'quyển sách' }
const WORD_OF = Object.fromEntries(Object.entries(WORDS).map(([w, m]) => [m, w]))
const done = (p) => p.getByRole('heading', { name: 'Xong buổi học!' })
/** Open the class from the home page (the card may still be settling: click again if needed). */
async function openClass(p) {
  for (let i = 0; i < 3; i++) {
    await p.getByText('Lớp Nghe').last().click()
    if (await ok(p.waitForURL(/\/app\/classes\/[a-f0-9]{24}/, { timeout: 5000 }))) return
  }
}
/** The word of the feedback just shown. */
const feedbackWord = async (p) => (await p.getByRole('status').filter({ hasText: /Đúng rồi|Chưa đúng/ }).locator('b').first().textContent()).trim()

try {
  // ── Setup: teacher, 6 words today, a student ─────────────────────────
  const t = await newPage()
  await t.goto(`${BASE}/register`)
  await t.getByLabel('Họ tên').fill('Cô Mai')
  await t.getByLabel('Email').fill(`mai.${stamp}@test.vn`)
  await t.getByLabel('Mật khẩu').fill('matkhau123')
  await t.getByLabel('Mã mời giáo viên').fill('GV-DEV')
  await t.getByRole('button', { name: 'Tạo tài khoản' }).click()
  await t.getByRole('button', { name: '+ Tạo lớp mới' }).first().click()
  await t.getByLabel('Tên lớp').fill('Lớp Nghe')
  await t.getByRole('button', { name: 'Tạo lớp', exact: true }).click()
  await t.getByText('Lớp Nghe').first().click()
  await t.getByRole('tab', { name: '📋 Dán nhiều từ' }).first().click()
  await t.locator('textarea').first().fill(Object.entries(WORDS).map(([w, m]) => `${w} - ${m}`).join('\n'))
  await t.getByRole('button', { name: 'Lưu 6 từ' }).click()
  await t.getByText('Đã lưu 6 từ.').waitFor({ timeout: 15_000 })
  await t.getByRole('tab', { name: /Học sinh & mã lớp/ }).click()
  const code = (await t.getByTestId('join-code').textContent()).trim()

  const s = await newPage({ width: 390, height: 844 })
  const username = `vy.${stamp}`
  await s.goto(`${BASE}/join?code=${code}`)
  await s.getByLabel('Họ tên của em').fill('Đỗ Tường Vy')
  await s.getByLabel('Tên đăng nhập').fill(username)
  await s.getByLabel('Mật khẩu', { exact: true }).fill('123456')
  await s.getByLabel('Nhập lại mật khẩu').fill('123456')
  await s.getByRole('button', { name: 'Tạo tài khoản và vào lớp' }).click()
  await openClass(s)
  const classUrl = s.url()
  check('P1 nothing to practise yet: no speed review, no difficult words', await ok(s.getByRole('button', { name: '▶ Học 6 từ của ngày này' }).waitFor({ timeout: 10_000 }))
    && !(await s.getByRole('button', { name: /Ôn nhanh/ }).count()) && !(await s.getByRole('button', { name: /từ khó/ }).count()))
  await s.getByRole('radio', { name: /Anh-Anh/ }).click()

  // ── A. Listening: "🎧 Nghe & gõ" — every first answer wrong, every second try right ──
  await s.getByRole('button', { name: '🎧 Nghe & gõ' }).click()
  await s.getByText('✨ Từ mới').waitFor({ timeout: 15_000 })
  await s.getByRole('button', { name: '🔊 Nghe', exact: true }).click()
  const normal = await lastSpoken(s)
  await s.getByRole('button', { name: '🐢 Nghe chậm' }).click()
  const slow = await lastSpoken(s)
  check('L1 flashcard reads the word: the accent chosen (Anh-Anh), slower on 🐢', normal?.lang === 'en-GB' && normal?.voice === 'Test UK' && normal.rate === 0.9 && slow.rate === 0.6 && WORDS[normal.text], JSON.stringify([normal, slow]))
  const kinds = []
  let typedSeen = false
  for (let i = 0; i < 12; i++) {
    if (await done(s).isVisible()) break
    const before = await s.evaluate(() => window.__spoken.length)
    const card = s.getByRole('button', { name: 'Em nhớ rồi, kiểm tra thôi →' })
    await card.or(s.getByRole('button', { name: '🔊 Nghe lại' })).first().waitFor({ timeout: 15_000 })
    if (await card.isVisible()) await card.click()
    await s.getByRole('button', { name: '🔊 Nghe lại' }).waitFor({ timeout: 10_000 })
    await s.waitForFunction((n) => window.__spoken.length > n, before, { timeout: 10_000 })
    const heard = (await lastSpoken(s)).text
    if (i === 0) {
      check('L2 the question reads the word by itself and does not show it', !(await s.getByText(heard, { exact: true }).count()) && await s.getByText('🎧 Nghe và chọn nghĩa đúng').isVisible())
      await s.screenshot({ path: path.join(shots, 'L_listen_choose.png') })
    }
    if (!typedSeen && await s.getByLabel('Gõ từ em nghe được').isVisible()) {
      typedSeen = true
      check('L3 "nghe rồi gõ": its own box, the letter hint', await s.getByText('🎧 Nghe và gõ từ em nghe được').isVisible() && await s.getByLabel('Gợi ý').textContent() === [...heard].map((ch, k) => (k === 0 ? ch : '_')).join(' '))
      await s.screenshot({ path: path.join(shots, 'L_listen_type.png') })
    }
    kinds.push(await answerCurrent(s, i >= 6, WORDS))
    check(`L4.${i} feedback names the word that was read`, await feedbackWord(s) === heard, heard)
    await s.keyboard.press('Enter')
  }
  check('L5 the whole session was listening questions', kinds.length === 12 && kinds.every((k) => k.startsWith('listen')), kinds.join(','))
  check('L6 session finished, 0/6 right first time, all saved', await ok(done(s).waitFor({ timeout: 10_000 }))
    && await s.getByText('0/6').isVisible() && await ok(s.getByText('✓ Đã lưu hết kết quả').waitFor({ timeout: 15_000 })))
  if (!typedSeen) console.log('INFO  no "nghe rồi gõ" question came up this time (random) — covered by unit tests')

  // "Em không nghe được lúc này": the same word asked another way, no more listening.
  await s.goto(classUrl)
  await s.getByRole('button', { name: '🎧 Nghe & gõ' }).click()
  await s.getByRole('button', { name: '🔊 Nghe lại' }).waitFor({ timeout: 15_000 })
  await s.getByRole('button', { name: '🔇 Em không nghe được lúc này' }).click()
  check('L7 cannot listen: a normal question instead', await ok(s.locator('.text-4xl').first().waitFor({ timeout: 5000 })) && !(await s.getByRole('button', { name: '🔊 Nghe lại' }).count()))
  await answerCurrent(s, true, WORDS)
  await s.keyboard.press('Enter')
  await s.locator('.text-4xl').first().waitFor({ timeout: 10_000 })
  check('L7b and no listening for the rest of the session', !(await s.getByRole('button', { name: '🔊 Nghe lại' }).count()))
  check('M1 study page fits 390px', await noHScroll(s))
  await s.getByRole('button', { name: '← Thoát' }).click()

  // A device with no English voice: no listening button, the listening link falls back.
  const q = await newPage({ width: 390, height: 844 }, { voices: false })
  await q.goto(`${BASE}/login`)
  await q.getByLabel('Tên đăng nhập hoặc email').fill(username)
  await q.getByLabel('Mật khẩu').fill('123456')
  await q.getByRole('button', { name: 'Đăng nhập' }).click()
  await openClass(q)
  await q.getByRole('button', { name: '▶ Học 6 từ của ngày này' }).waitFor({ timeout: 10_000 })
  check('L8 no English voice: no "Nghe & gõ" button', !(await q.getByRole('button', { name: '🎧 Nghe & gõ' }).count()))
  const dayHref = await q.locator('a', { has: q.getByRole('button', { name: '▶ Học 6 từ của ngày này' }) }).getAttribute('href')
  await q.goto(`${BASE}${dayHref}&listen=1`)
  check('L8b the listening link says so and asks normal questions', await ok(q.getByText(/Máy này chưa đọc được tiếng Anh thành tiếng/).waitFor({ timeout: 10_000 }))
    && await ok(q.locator('.text-4xl').first().waitFor({ timeout: 10_000 })) && !(await q.getByRole('button', { name: /Nghe/ }).count()))

  // ── B. Difficult words: 3 words wrong twice more today → difficult ──
  await s.goto(classUrl)
  await s.getByRole('button', { name: '▶ Học 6 từ của ngày này' }).click()
  const wrong = new Set()
  for (let i = 0; i < 12; i++) {
    if (await ok(done(s).waitFor({ timeout: 1500 }))) break
    const right = i >= 3 && i < 6
    await answerCurrent(s, right, WORDS)
    if (!right) wrong.add(await feedbackWord(s))
    await s.keyboard.press('Enter')
  }
  await done(s).waitFor({ timeout: 10_000 })
  await s.getByText('✓ Đã lưu hết kết quả').waitFor({ timeout: 15_000 })
  await s.goto(classUrl)
  check('D1 class page: "Luyện 3 từ khó"', await ok(s.getByRole('button', { name: '😣 Luyện 3 từ khó' }).waitFor({ timeout: 10_000 })), [...wrong].join(','))
  await s.getByRole('button', { name: '😣 Luyện 3 từ khó' }).click()
  await s.getByText('😣 Luyện từ khó').first().waitFor({ timeout: 10_000 })
  const asked = new Set()
  for (let i = 0; i < 6; i++) {
    if (await ok(done(s).waitFor({ timeout: 1500 }))) break
    await answerCurrent(s, true, WORDS)
    asked.add(await feedbackWord(s))
    await s.keyboard.press('Enter')
  }
  check('D2 the difficult session = exactly the 3 words missed', asked.size === 3 && [...asked].every((w) => wrong.has(w)) && await done(s).isVisible(), `${[...asked]} vs ${[...wrong]}`)
  await s.getByText('✓ Đã lưu hết kết quả').waitFor({ timeout: 15_000 })

  // ── C. Ôn nhanh 60 giây (the clock is driven by the test) ───────────
  await s.clock.install()
  await s.goto(classUrl)
  await s.getByRole('button', { name: '⚡ Ôn nhanh 60 giây' }).click()
  check('C1 intro: 6 studied words, no best yet', await ok(s.getByText('Chọn đúng càng nhiều câu càng tốt trong 60 giây, với 6 từ em đã học.').waitFor({ timeout: 10_000 }))
    && !(await s.getByText(/Kỷ lục:/).count()))
  await s.getByRole('button', { name: 'Bắt đầu!' }).click()
  const rightOption = async () => {
    const prompt = (await s.getByTestId('speed-prompt').textContent()).trim()
    const label = await s.locator('.font-extrabold', { hasText: /Nghĩa của từ|Từ nào có nghĩa là/ }).first().textContent()
    return label.includes('Nghĩa của từ') ? WORDS[prompt] : WORD_OF[prompt]
  }
  const options = s.locator('button:has(span.rounded-lg)')
  const optionTexts = async () => (await options.allTextContents()).map((x) => x.slice(1).trim())
  // Each answer brings new option buttons: wait for the old ones to go before reading the next question.
  const answered = async (act) => {
    const old = await options.first().elementHandle()
    await act()
    await s.waitForFunction((el) => !el.isConnected, old, { timeout: 5000 })
  }
  const play = async (right) => {
    const want = await rightOption()
    const texts = await optionTexts()
    await answered(() => options.nth(texts.indexOf(right ? want : texts.find((x) => x !== want))).click())
  }
  await play(true); await play(true); await play(true)
  check('C2 three right in a row: streak shown', await ok(s.getByText('✓ Đúng · 🔥 3 câu liền').waitFor({ timeout: 5000 })))
  await s.clock.runFor(5_000)
  check('C2b the clock counts down', await ok(s.getByLabel('Thời gian còn lại').filter({ hasText: '⏱ 55 giây' }).waitFor({ timeout: 5000 })))
  const missedPrompt = (await s.getByTestId('speed-prompt').textContent()).trim()
  await play(false)
  const missedWord = WORDS[missedPrompt] ? missedPrompt : WORD_OF[missedPrompt]
  check('C3 a wrong pick shows the right pair, the game goes on', await ok(s.getByText(`✗ ${missedWord} = ${WORDS[missedWord]}`).waitFor({ timeout: 5000 })))
  // Number keys pick too.
  const want = await rightOption()
  const key = String((await optionTexts()).indexOf(want) + 1)
  await answered(() => s.keyboard.press(key))
  check('C4 keys 1–4 answer', await ok(s.getByLabel('Số câu đúng').filter({ hasText: '✓ 4' }).waitFor({ timeout: 5000 })))
  await play(true); await play(true)
  check('M2 speed page fits 390px', await noHScroll(s))
  await s.screenshot({ path: path.join(shots, 'C_speed_playing.png') })
  await s.clock.fastForward(61_000)
  check('C5 time up: 6/7 right, a new best, the missed word listed', await ok(s.getByRole('heading', { name: 'Hết giờ!' }).waitFor({ timeout: 10_000 }))
    && await s.getByText('6', { exact: true }).isVisible() && await s.getByText(/\/7 câu/).isVisible()
    && await s.getByText('🎉 Kỷ lục mới của em!').isVisible()
    && (await s.getByRole('list', { name: 'Từ em chọn nhầm' }).textContent()).includes(missedWord))
  await s.screenshot({ path: path.join(shots, 'C_speed_done.png') })

  // Second round offline: kept on the device, sent when back online; not a new best.
  await s.getByRole('button', { name: 'Chơi lại' }).click()
  await play(true); await play(true)
  await s.context().setOffline(true)
  await s.clock.fastForward(61_000)
  await s.getByRole('heading', { name: 'Hết giờ!' }).waitFor({ timeout: 10_000 })
  check('C6 lower score: no new-best message', !(await s.getByText('🎉 Kỷ lục mới của em!').count()))
  check('C7 offline: the round waits on the device', await ok(s.getByText('⏳ 1 câu đang chờ lưu lên máy chủ — đừng lo, máy vẫn giữ.').waitFor({ timeout: 15_000 })))
  await s.context().setOffline(false)
  check('C7b back online: sent', await ok(s.getByText(/câu đang chờ lưu/).waitFor({ state: 'hidden', timeout: 30_000 })))
  await s.reload()
  check('C8 the server kept the best: 6 (graded again, not 2)', await ok(s.getByText('🏆 Kỷ lục: 6').waitFor({ timeout: 10_000 })))
} catch (err) {
  check('SCENARIO CRASHED', false, String(err).split('\n').slice(0, 3).join(' '))
  for (const [i, p] of pages.entries()) await p.screenshot({ path: path.join(shots, `CRASH_${i}.png`), fullPage: true }).catch(() => {})
}
const relevant = consoleErrors.filter((e) => !/ERR_INTERNET_DISCONNECTED|Failed to load resource/.test(e))
check('Z1 no console errors', relevant.length === 0, relevant.slice(0, 3).join(' | '))
await browser.close()
const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} passed`)
process.exit(failed.length ? 1 : 0)
