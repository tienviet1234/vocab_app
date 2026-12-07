// Sample screenshots with realistic demo data (not a test). Regenerate with:
//   E2E_ONLY=anh-mau node scripts/e2e/run.mjs docs     → docs/anh-mau/*.png
import { chromium } from 'playwright-core'
import path from 'node:path'
import fs from 'node:fs'
import { answerCurrent, speechStub } from './helpers.mjs'

const BASE = process.env.E2E_BASE ?? 'http://localhost:5174'
const out = process.argv[2]
fs.mkdirSync(out, { recursive: true })
const stamp = Date.now().toString(36)
const DESKTOP = { width: 1280, height: 860 }
const PHONE = { width: 390, height: 844 }

const browser = await chromium.launch({ channel: 'msedge', headless: true })
const errors = []
async function newPage(viewport) {
  const ctx = await browser.newContext({ viewport, locale: 'vi-VN' })
  await ctx.addInitScript(speechStub)
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('dialog', (d) => d.accept())
  return page
}
/** Full-page shots: un-stick the header so it is not stamped in the middle of the image. */
async function shot(page, name, { full = false } = {}) {
  if (full) await page.addStyleTag({ content: 'header { position: static !important; }' })
  await page.waitForTimeout(400)
  await page.screenshot({ path: path.join(out, `${name}.png`), fullPage: full })
  console.log(`  ✓ ${name}.png`)
}
const iso = (offset) => { const d = new Date(); d.setDate(d.getDate() + offset); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }

const TODAY_WORDS = {
  apple: 'quả táo', banana: 'quả chuối', orange: 'quả cam', grape: 'quả nho', watermelon: 'quả dưa hấu',
}
const PASTE_TODAY = [
  'apple - quả táo - I eat an apple every morning.',
  'banana - quả chuối - Monkeys love bananas.',
  'orange - quả cam - This orange is very sweet.',
  'grape - quả nho - Grapes can be green or purple.',
  'watermelon - quả dưa hấu - We eat watermelon in summer.',
].join('\n')
const PAST_DAYS = [
  { offset: -2, words: 'cat: con mèo\ndog: con chó\nrabbit: con thỏ\nbird: con chim' },
  { offset: -5, words: 'red - màu đỏ\nblue - màu xanh dương\nyellow - màu vàng\ngreen - màu xanh lá' },
]

try {
  // ── Login screen ────────────────────────────────────────────────────
  const guest = await newPage(DESKTOP)
  await guest.goto(`${BASE}/login`)
  await guest.getByRole('heading', { name: 'Đăng nhập' }).waitFor()
  await shot(guest, '01-dang-nhap')

  // ── Teacher sets up the class ───────────────────────────────────────
  const t = await newPage(DESKTOP)
  await t.goto(`${BASE}/register`)
  await t.getByLabel('Họ tên').fill('Cô Lan')
  await t.getByLabel('Email').fill(`colan.${stamp}@demo.vn`)
  await t.getByLabel('Mật khẩu').fill('matkhau123')
  await t.getByLabel('Mã mời giáo viên').fill('GV-DEV')
  await t.getByRole('button', { name: 'Tạo tài khoản' }).click()
  await t.getByRole('button', { name: '+ Tạo lớp mới' }).first().click()
  await t.getByLabel('Tên lớp').fill('Lớp 3A – Thứ 2/4/6')
  await t.getByRole('button', { name: 'Tạo lớp', exact: true }).click()
  await t.getByText('Lớp 3A – Thứ 2/4/6').first().click()

  for (const d of PAST_DAYS) {
    await t.getByLabel('Chọn ngày học khác').fill(iso(d.offset))
    await t.getByRole('heading', { level: 2 }).filter({ hasText: iso(d.offset).slice(8, 10) }).waitFor()
    await t.getByRole('tab', { name: '📋 Dán nhiều từ' }).first().click()
    await t.locator('textarea').first().fill(d.words)
    await t.getByRole('button', { name: /^Lưu \d+ từ$/ }).click()
    await t.getByText(/Đã lưu \d+ từ\./).first().waitFor()
  }
  await t.getByRole('tab', { name: /Hôm nay/ }).click()
  await t.getByRole('tab', { name: '📋 Dán nhiều từ' }).first().click()
  await t.locator('textarea').first().fill(`${PASTE_TODAY}\napple - trùng`)
  await t.getByRole('button', { name: 'Lưu 5 từ' }).waitFor()
  await t.locator('div.rounded-3xl', { has: t.getByRole('heading', { name: /Từ của buổi học/ }) }).scrollIntoViewIfNeeded()
  await shot(t, '03-gv-dan-tu-tu-excel', { full: true })
  await t.getByRole('button', { name: 'Lưu 5 từ' }).click()
  await t.getByText('Đã lưu 5 từ.').waitFor()

  await t.getByRole('tab', { name: /Học sinh & mã lớp/ }).click()
  const code = (await t.getByTestId('join-code').textContent()).trim()

  // ── Students join ───────────────────────────────────────────────────
  async function join(name, user) {
    const p = await newPage(PHONE)
    await p.goto(`${BASE}/join?code=${code}`)
    await p.getByLabel('Họ tên của em').fill(name)
    await p.getByLabel('Tên đăng nhập').fill(`${user}.${stamp}`)
    await p.getByLabel('Mật khẩu', { exact: true }).fill('123456')
    await p.getByLabel('Nhập lại mật khẩu').fill('123456')
    return p
  }
  const bao = await join('Nguyễn Bảo Anh', 'bao.anh')
  await shot(bao, '02-hs-vao-lop-bang-ma')
  await bao.getByRole('button', { name: 'Tạo tài khoản và vào lớp' }).click()
  await bao.getByText('Chào Nguyễn Bảo Anh!').waitFor()

  const others = []
  for (const [name, user] of [['Trần Minh Khang', 'minh.khang'], ['Lê Gia Hân', 'gia.han'], ['Phạm Đức Huy', 'duc.huy']]) {
    const p = await join(name, user)
    await p.getByRole('button', { name: 'Tạo tài khoản và vào lớp' }).click()
    await p.getByText(`Chào ${name}!`).waitFor()
    others.push(p)
  }

  // Bảo Anh adds notebook words, then studies today's lesson (one mistake).
  await bao.getByText('Xem từ cô dạy và ghi từ vào sổ của em.').click({ timeout: 15000 })
  await bao.getByRole('heading', { name: /Từ cô dạy \(5\)/ }).waitFor()
  await bao.getByRole('radio', { name: /Em chưa hiểu trong bài tập/ }).click()
  await bao.getByRole('tab', { name: '📋 Dán nhiều từ' }).click()
  await bao.locator('textarea').fill('sweet - ngọt\nsummer: mùa hè')
  await bao.getByRole('button', { name: 'Lưu 2 từ' }).click()
  await bao.getByText('Đã lưu 2 từ.').waitFor()
  await shot(bao, '05-hs-trang-lop', { full: true })

  const words = { ...TODAY_WORDS, sweet: 'ngọt', summer: 'mùa hè' }
  await bao.getByRole('button', { name: '▶ Học 7 từ của ngày này' }).click()
  await bao.getByText('✨ Từ mới').waitFor()
  await shot(bao, '06-hs-the-lat-tu-moi')
  await bao.getByRole('button', { name: 'Em nhớ rồi, kiểm tra thôi →' }).click()
  await bao.locator('.text-4xl').first().waitFor()
  await shot(bao, '07-hs-cau-hoi')
  await answerCurrent(bao, false, words)
  await shot(bao, '08-hs-tra-loi-sai')
  await bao.getByRole('button', { name: 'Tiếp →' }).click()
  for (let i = 0; i < 7; i++) {
    await answerCurrent(bao, true, words)
    if (i === 2) await shot(bao, '09-hs-tra-loi-dung')
    await bao.getByRole('button', { name: 'Tiếp →' }).click()
  }
  await bao.getByText('🎁 Em có 1 hộp chưa bóc!').waitFor({ timeout: 15000 })
  await shot(bao, '10-hs-xong-buoi-hoc', { full: true })

  await bao.getByText('Bóc ngay →').click()
  await bao.getByRole('heading', { name: '🎁 Hộp mù' }).waitFor()
  await shot(bao, '11-hs-hop-mu', { full: true })
  await bao.getByRole('button', { name: 'Bóc hộp thường' }).click()
  await bao.getByRole('button', { name: '✨ Bóc hộp!' }).click()
  await bao.getByTestId('revealed-name').waitFor({ timeout: 15000 })
  await bao.waitForTimeout(700)
  await shot(bao, '12-hs-boc-hop-ra-linh-vat')

  // Minh Khang studies part of the lesson with mistakes; Gia Hân does it all; Đức Huy does nothing.
  const [khang, han] = others
  for (const [p, right, n] of [[khang, false, 3], [han, true, 5]]) {
    await p.getByText('Xem từ cô dạy và ghi từ vào sổ của em.').click({ timeout: 15000 })
    await p.getByRole('button', { name: '▶ Học 5 từ của ngày này' }).click()
    for (let i = 0; i < n; i++) {
      await answerCurrent(p, right, TODAY_WORDS)
      await p.getByRole('button', { name: 'Tiếp →' }).click()
    }
    if (!right) await p.getByRole('button', { name: '← Thoát' }).click()
    else await p.getByText('✓ Đã lưu hết kết quả').waitFor({ timeout: 15000 })
  }
  await khang.waitForTimeout(1500)

  // ── Teacher views ───────────────────────────────────────────────────
  await t.goto(`${BASE}/app`)
  await t.getByText('Lớp 3A – Thứ 2/4/6').first().click()
  await t.getByRole('heading', { name: /Từ của buổi học \(5\)/ }).waitFor()
  await shot(t, '04-gv-tu-vung-theo-ngay', { full: true })
  await t.getByRole('tab', { name: '📊 Theo dõi' }).click()
  await t.getByTestId('monitoring-grid').waitFor({ timeout: 15000 })
  await shot(t, '13-gv-theo-doi', { full: true })

  const tp = await newPage(PHONE)
  await tp.goto(t.url())
  await tp.getByText('Không mở được').count() // (cookie is per context: log in on the phone)
  await tp.goto(`${BASE}/login?next=${encodeURIComponent(new URL(t.url()).pathname + '?tab=monitoring')}`)
  await tp.getByLabel('Tên đăng nhập hoặc email').fill(`colan.${stamp}@demo.vn`)
  await tp.getByLabel('Mật khẩu').fill('matkhau123')
  await tp.getByRole('button', { name: 'Đăng nhập' }).click()
  await tp.getByTestId('monitoring-grid').waitFor({ timeout: 15000 })
  await shot(tp, '14-gv-theo-doi-dien-thoai', { full: true })

  console.log(errors.length ? `\n✖ page errors: ${errors.slice(0, 3).join(' | ')}` : '\n✔ sample screenshots ready')
  process.exitCode = errors.length ? 1 : 0
} catch (err) {
  console.error('✖', String(err).split('\n').slice(0, 3).join(' '))
  process.exitCode = 1
} finally {
  await browser.close()
}
