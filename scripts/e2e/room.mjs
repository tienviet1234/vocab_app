// Browser scenario: a test in class by the projected code (đợt 14). The teacher makes it and
// projects the code; An scans on a phone (name + animal), Bình types the digits, Chi is already
// logged in, Dũng is let in by hand and Em never comes. The teacher starts: every paper opens by
// itself. An leaves the screen twice and answers right → "Nên hỏi lại"; the teacher asks and
// writes it down. Nothing of that reaches the student or the board. Run via npm run e2e.
import { chromium } from 'playwright-core'
import fs from 'node:fs'
import path from 'node:path'
import { encode } from 'uqr'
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
    method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined,
  })
  const json = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(`${method} ${url} → ${r.status} ${JSON.stringify(json)}`)
  return json.data
}
const todayVN = () => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10)
const WORDS = { cat: 'con mèo', dog: 'con chó', bird: 'con chim', fish: 'con cá', kite: 'con diều', ball: 'quả bóng' }
const WORD_OF = Object.fromEntries(Object.entries(WORDS).map(([w, m]) => [m, w]))

const browser = await chromium.launch({ channel: 'msedge', headless: true })
const consoleErrors = []
const dialogs = []
const PHONE = { width: 390, height: 780 }
async function newPage(viewport) {
  const ctx = await browser.newContext({ viewport, locale: 'vi-VN' })
  const page = await ctx.newPage()
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()) })
  page.on('pageerror', (e) => consoleErrors.push(String(e)))
  page.on('dialog', (d) => { dialogs.push(d.message()); void d.accept() })
  return page
}
/** A camera film (one 1280×720 picture, y4m) of a code stuck on a grey wall, `side` pixels wide. */
function film(file, text, side) {
  const W = 1280, H = 720
  const y = Buffer.alloc(W * H, 120)
  const { data, size } = encode(text, { ecc: 'M', border: 2 })
  const x0 = (W - side) >> 1, y0 = (H - side) >> 1
  for (let j = 0; j < side; j += 1) for (let i = 0; i < side; i += 1) y[(y0 + j) * W + x0 + i] = data[Math.floor((j * size) / side)][Math.floor((i * size) / side)] ? 25 : 235
  fs.writeFileSync(file, Buffer.concat([Buffer.from(`YUV4MPEG2 W${W} H${H} F10:1 Ip A1:1 C420jpeg\nFRAME\n`), y, Buffer.alloc((W * H) / 2, 128)]))
}
async function cameraPage(file, allow = true) {
  const b = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${file}`, ...(allow ? ['--use-fake-ui-for-media-stream'] : ['--deny-permission-prompts'])] })
  const ctx = await b.newContext({ viewport: PHONE, locale: 'vi-VN', ...(allow ? { permissions: ['camera'] } : {}) })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => consoleErrors.push(String(e)))
  return { page, close: () => b.close() }
}
const noHScroll = (p) => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
async function login(p, id, password) {
  await p.goto(`${BASE}/login`)
  await p.getByLabel('Tên đăng nhập hoặc email').fill(id)
  await p.getByLabel('Mật khẩu').fill(password)
  await p.getByRole('button', { name: 'Đăng nhập' }).click()
  await p.waitForURL(/\/app/)
}
/** The page says it is hidden / shown again, as a phone does when the child opens another app. */
const setHidden = (p, hidden) => p.evaluate((h) => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (h ? 'hidden' : 'visible') })
  document.dispatchEvent(new Event('visibilitychange'))
}, hidden)
async function answerCurrent(p, right) {
  const kind = (await p.getByTestId('test-quiz').locator('[data-card] p').first().textContent()).trim()
  const prompt = (await p.getByTestId('test-prompt').textContent()).trim()
  const correct = kind === 'Chọn nghĩa của từ' ? WORDS[prompt] : WORD_OF[prompt]
  const options = await p.getByRole('radio').allTextContents()
  await p.getByRole('radio', { name: right ? correct : options.find((o) => o !== correct), exact: true }).click()
  const before = await p.getByText(/Đã chốt \d+\/\d+/).textContent()
  await p.getByRole('button', { name: 'Chốt câu này →' }).click()
  await p.getByText(/Đã chốt \d+\/\d+/).filter({ hasNotText: before }).waitFor({ timeout: 10_000 })
}

try {
  const teacher = await api('POST', '/auth/teachers', null, { name: 'Cô Lan', email: `phong.${stamp}@a.vn`, password: 'matkhau123', inviteCode: 'GV-DEV' })
  const cls = await api('POST', '/classes', teacher.accessToken, { name: 'Lớp Chiếu Mã' })
  const ids = {}
  for (const [u, name] of [['an', 'Lê Bảo An'], ['binh', 'Trần Thanh Bình'], ['chi', 'Võ Quỳnh Chi'], ['dung', 'Lý Tiến Dũng'], ['em', 'Đỗ Gia Em']]) {
    ids[u] = (await apiSignUp(BASE, { joinCode: cls.joinCode, username: `${u}.${stamp}`, name })).user.id
  }
  await api('POST', '/vocab-words', teacher.accessToken, { classId: cls.id, date: todayVN(), scope: 'class', kind: 'lesson', items: Object.entries(WORDS).map(([word, meaning]) => ({ word, meaning })) })

  // ── The teacher makes it and projects the code ──
  const t = await newPage({ width: 1366, height: 768 })
  await login(t, `phong.${stamp}@a.vn`, 'matkhau123')
  await t.goto(`${BASE}/app/classes/${cls.id}?tab=tests`)
  const form = t.getByTestId('new-test')
  await form.getByLabel('Tên bài').fill('Dò bài đầu giờ')
  await form.getByLabel('Số câu').fill('5')
  await form.getByLabel('Thời gian làm bài (phút)').fill('5')
  await form.getByLabel('Gõ từ theo nghĩa').uncheck()
  await form.getByRole('button', { name: '📺 Chiếu mã tại lớp' }).click()
  check('Chọn chiếu mã: không phải gõ giờ mở / đóng', !(await form.getByLabel('Mở lúc').isVisible()) && (await form.getByText('Mã đổi sau mỗi 30 giây').isVisible()))
  await form.getByRole('button', { name: '📺 Tạo và chiếu mã' }).click()
  await t.getByTestId('room-board').waitFor()
  const testId = t.url().split('/tests/')[1].split('/')[0]
  const qr = async () => t.getByTestId('room-qr').getAttribute('data-qr-value')
  const digits = async () => (await t.getByTestId('room-code').textContent()).replace(/\s/g, '')
  await t.getByTestId('room-qr').waitFor()
  check('Bảng có mã QR + 6 số, cùng một mã', (await qr()).endsWith(`/thi#${await digits()}`) && /^\d{6}$/.test(await digits()), await qr())
  check('Chưa ai vào: không bấm bắt đầu được', await t.getByRole('button', { name: 'Đợi các em vào...' }).isDisabled())
  const box = await t.getByTestId('room-qr').boundingBox()
  check('Mã QR to, nhìn được từ cuối lớp', box.height >= 380, `${Math.round(box.height)}px`)
  await t.screenshot({ path: `${shots}/01-bang-cho.png` })

  // ── An scans: name → animal ──
  const an = await newPage(PHONE)
  await an.goto(await qr())
  await an.getByTestId('room-names').waitFor()
  check('An quét: hiện tên cả lớp, mã không nằm lại trên địa chỉ', (await an.getByTestId('room-names').getByRole('button').count()) === 5 && !an.url().includes('#'), an.url())
  await an.screenshot({ path: `${shots}/02-chon-ten.png` })
  await an.getByRole('button', { name: 'Lê Bảo An' }).click()
  await an.getByRole('radio', { name: 'Thỏ Bông' }).click()
  check('Chọn sai con vật: báo còn mấy lần', await ok(an.getByText('còn 2 lần').waitFor({ timeout: 10_000 })))
  await an.getByRole('radio').first().click()
  await an.getByTestId('test-waiting').waitFor()
  check('An vào phòng chờ, có tên mình', await an.getByText('Lê Bảo An, em đã vào phòng').isVisible())
  check('Phòng chờ không tràn ngang điện thoại', await noHScroll(an))
  await an.screenshot({ path: `${shots}/03-phong-cho.png`, fullPage: true })

  // ── Bình types the digits; Chi is logged in already ──
  const binh = await newPage(PHONE)
  await binh.goto(`${BASE}/thi`)
  await binh.getByLabel('Hoặc gõ 6 số trên bảng').fill('12 34')
  check('Thiếu số: chưa cho bấm', await binh.getByRole('button', { name: 'Vào phòng' }).isDisabled())
  const good = await digits()
  await binh.getByLabel('Hoặc gõ 6 số trên bảng').fill(good === '111111' ? '222222' : '111111')
  await binh.getByRole('button', { name: 'Vào phòng' }).click()
  check('Mã sai / mã cũ: bảo quét lại', await ok(binh.getByText('Em quét lại mã đang hiện trên bảng').waitFor({ timeout: 10_000 })))
  const now = await digits()
  await binh.getByLabel('Hoặc gõ 6 số trên bảng').fill(`${now.slice(0, 3)} ${now.slice(3)}`)
  await binh.getByRole('button', { name: 'Vào phòng' }).click()
  await binh.getByRole('button', { name: 'Trần Thanh Bình' }).click()
  await binh.getByRole('radio').first().click()
  await binh.getByTestId('test-waiting').waitFor()
  const chi = await newPage(PHONE)
  await login(chi, `chi.${stamp}`, '123456')
  await chi.goto(`${BASE}/app/classes/${cls.id}`)
  check('Trang lớp của em: bài tại lớp bảo quét mã', await ok(chi.getByText('Quét mã cô chiếu trên bảng để vào').waitFor({ timeout: 10_000 })))
  await chi.goto(await qr())
  await chi.getByRole('button', { name: 'Đúng rồi, vào phòng' }).click()
  check('Chi đã đăng nhập sẵn: chỉ cần xác nhận', await ok(chi.getByTestId('test-waiting').waitFor({ timeout: 10_000 })))

  // ── "Em không có Zalo": the page scans by itself ──
  const reel = path.resolve(shots, 'camera.y4m')
  film(reel, 'https://example.com/khuyen-mai', 400)
  const shop = await cameraPage(reel)
  await shop.page.goto(`${BASE}/login`)
  await shop.page.getByRole('button', { name: '📷 Quét mã ngay tại đây' }).click()
  await shop.page.getByRole('button', { name: '📷 Quét mã trên bảng' }).click()
  check('Quét nhầm mã khác: báo, không mở trang lạ', (await ok(shop.page.getByText('Đây không phải mã trên bảng').waitFor({ timeout: 20_000 }))) && shop.page.url().startsWith(BASE))
  await shop.page.screenshot({ path: `${shots}/02b-may-quet.png` })
  await shop.page.getByRole('button', { name: 'Tắt camera' }).click()
  check('Tắt camera là tắt hẳn', !(await shop.page.getByTestId('qr-scanner').isVisible()))
  await shop.close()
  // Small in the picture = a child far from the board.
  film(reel, await qr(), 150)
  const far = await cameraPage(reel)
  await far.page.goto(`${BASE}/thi`)
  await far.page.getByRole('button', { name: '📷 Quét mã trên bảng' }).click()
  check('Máy quét trong trang đọc được mã trên bảng, kể cả ngồi xa', await ok(far.page.getByTestId('room-names').waitFor({ timeout: 20_000 })))
  await far.close()
  const no = await cameraPage(reel, false)
  await no.page.goto(`${BASE}/thi`)
  await no.page.getByRole('button', { name: '📷 Quét mã trên bảng' }).click()
  check('Không cho dùng camera: chỉ sang gõ 6 số', (await ok(no.page.getByText('Em gõ 6 số trên bảng vào ô bên dưới').waitFor({ timeout: 10_000 }))) && (await no.page.getByLabel('Hoặc gõ 6 số trên bảng').isVisible()))
  await no.page.screenshot({ path: `${shots}/02c-khong-camera.png` })
  await no.close()
  fs.rmSync(reel, { force: true })

  // ── The board: who is in, who is missing, let in by hand, start ──
  check('Bảng đếm 3/5 em đã vào', await ok(t.getByText('3/5 em đã vào').waitFor({ timeout: 10_000 })))
  check('Tên em chưa vào không tự hiện lên bảng', !(await t.getByText('Đỗ Gia Em').isVisible()))
  await t.getByRole('button', { name: 'Xem 2 em chưa vào' }).click()
  await t.getByRole('button', { name: 'Cho Lý Tiến Dũng vào phòng' }).click()
  check('Cô cho Dũng vào bằng tay', await ok(t.getByText('4/5 em đã vào').waitFor({ timeout: 10_000 })))
  await t.getByRole('button', { name: '▲ Ẩn' }).click()
  await t.getByRole('button', { name: '▶ Bắt đầu' }).click()
  check('Hỏi lại trước khi bắt đầu, nêu số em chưa vào', await t.getByText('Còn 1 em chưa vào').isVisible())
  await t.screenshot({ path: `${shots}/04-bang-du-em.png` })
  await t.getByRole('button', { name: 'Bắt đầu luôn' }).click()
  const opened = await Promise.all([an, binh, chi].map((p) => ok(p.getByTestId('test-quiz').waitFor({ timeout: 15_000 }))))
  check('Cô bấm: bài tự mở trên cả 3 máy', opened.every(Boolean), opened.join(','))
  check('Bảng chuyển sang đồng hồ, mã nhỏ lại cho em vào muộn', (await ok(t.getByTestId('room-clock').waitFor({ timeout: 10_000 }))) && /^0[45]:\d\d$/.test((await t.getByTestId('room-clock').textContent()).trim()) && (await t.getByTestId('room-qr').boundingBox()).height < box.height)
  check('Trên bài có tên em', (await an.getByTestId('test-who').textContent()) === 'Bài của Lê Bảo An')
  check('Không bôi đen chép chữ được', (await an.getByTestId('test-quiz').evaluate((e) => getComputedStyle(e).userSelect)) === 'none')
  await an.screenshot({ path: `${shots}/05-lam-bai.png`, fullPage: true })

  // ── An leaves the screen twice and comes back right ──
  const teacherPhone = await newPage(PHONE)
  await login(teacherPhone, `phong.${stamp}@a.vn`, 'matkhau123')
  await teacherPhone.goto(`${BASE}/app/classes/${cls.id}?tab=tests`)
  await teacherPhone.getByRole('button', { name: '📊 Xem kết quả' }).click()
  await teacherPhone.getByTestId('test-results-table').waitFor()
  for (let i = 0; i < 2; i += 1) {
    await setHidden(an, true)
    if (i === 0) {
      check('Cô thấy ngay An rời màn hình', await ok(teacherPhone.getByText(/^Rời màn hình \d+ giây$/).waitFor({ timeout: 12_000 })))
      await teacherPhone.screenshot({ path: `${shots}/06-co-theo-doi.png`, fullPage: true })
    } else await an.waitForTimeout(3600)
    await setHidden(an, false)
    await an.waitForTimeout(400)
    await answerCurrent(an, true)
  }
  for (let i = 0; i < 3; i += 1) await answerCurrent(an, true)
  await an.getByRole('button', { name: '📨 Nộp bài' }).click()
  await an.getByTestId('test-result').waitFor()
  // The first question had been on screen for long: only the next three are quick.
  for (let i = 0; i < 4; i += 1) await answerCurrent(binh, true)
  check('Bấm vội 3 câu liền: nhắc nhẹ em đọc kỹ', await ok(binh.getByText('Từ từ thôi').waitFor({ timeout: 5000 })))
  await binh.screenshot({ path: `${shots}/07-nhac-doc-ky.png`, fullPage: true })
  check('Bảng đếm em đã nộp', await ok(t.getByText('1/4 em đã nộp').waitFor({ timeout: 10_000 })))
  const wall = await t.getByTestId('room-board').textContent()
  check('Bảng chiếu không lộ điểm, không lộ ai rời màn hình', !/Rời màn hình|hỏi lại|\/10/.test(wall))
  await t.screenshot({ path: `${shots}/08-bang-dang-lam.png` })

  // ── "Nên hỏi lại" ──
  const ask = teacherPhone.getByTestId('ask-again')
  check('Cô thấy khung Nên hỏi lại, đúng An', (await ok(ask.waitFor({ timeout: 12_000 }))) && (await ask.getByTestId('ask-row').count()) === 1 && (await ask.getByText('Lê Bảo An').isVisible()))
  const askText = await ask.textContent()
  check('Nêu lý do + từ để hỏi miệng, không có chữ "gian lận"', /2 câu: rời màn hình rồi quay lại trả lời đúng/.test(askText) && /Hỏi thử: /.test(askText) && !/gian lận/i.test(askText))
  await ask.getByRole('button', { name: 'Em chưa thuộc' }).click()
  check('Ghi lại kết quả hỏi', await ok(ask.getByText('Đã hỏi: chưa thuộc').waitFor({ timeout: 10_000 })))
  check('Điểm của An giữ nguyên 10', await teacherPhone.getByTestId('test-results-table').getByRole('row', { name: /Lê Bảo An/ }).getByText('10', { exact: true }).isVisible())
  check('Màn của cô không tràn ngang điện thoại', await noHScroll(teacherPhone))
  await teacherPhone.screenshot({ path: `${shots}/09-nen-hoi-lai.png`, fullPage: true })
  const anText = await an.locator('body').textContent()
  check('Máy của An không thấy gì về việc này', !/hỏi lại|rời màn hình/i.test(anText))

  // ── Ends ──
  await teacherPhone.getByRole('button', { name: '⏹ Đóng bài sớm' }).click()
  check('Đóng bài: bảng báo hết giờ, mã biến mất', (await ok(t.getByText('Hết giờ').waitFor({ timeout: 10_000 }))) && !(await t.getByTestId('room-qr').isVisible()))
  await t.getByRole('button', { name: '📊 Xem kết quả' }).click()
  check('Bảng về lại thẻ Kiểm tra của lớp', await ok(t.getByTestId('test-list').waitFor({ timeout: 10_000 })))
  await api('GET', `/tests/${testId}/results`, teacher.accessToken).then((r) => {
    const em = r.rows.find((x) => x.student.id === ids.em)
    check('Em không vào: ghi là chưa vào', em.attempt === null && em.live.state === 'absent')
  })
  const expected = consoleErrors.filter((e) => /40[0149]|Failed to load resource/.test(e))
  check('Không lỗi lạ trong trình duyệt', consoleErrors.length === expected.length, consoleErrors.filter((e) => !expected.includes(e)).slice(0, 3).join(' | '))
} catch (err) {
  check('Kịch bản chạy hết', false, String(err).slice(0, 600))
} finally {
  await browser.close()
}
const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} passed`)
process.exit(failed.length ? 1 : 0)
