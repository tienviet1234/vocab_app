// Browser scenario for phase 1 (accounts + classes). Run from vocab_app root:
//   node scripts/e2e/accounts.mjs <shotsDir>   (dev servers running: mongo, api, vite)
import { chromium } from 'playwright-core'
import { speechStub } from './helpers.mjs'
import path from 'node:path'
import fs from 'node:fs'

const BASE = process.env.E2E_BASE ?? 'http://localhost:5174'
const shots = process.argv[2]
fs.mkdirSync(shots, { recursive: true })
const results = []
const check = (name, cond, detail = '') => { results.push({ name, ok: !!cond, detail }); console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`) }

const browser = await chromium.launch({ channel: 'msedge', headless: true })
const consoleErrors = []
async function newPage(viewport = { width: 1280, height: 860 }) {
  const ctx = await browser.newContext({ viewport, locale: 'vi-VN' })
  await ctx.addInitScript(speechStub)
  const page = await ctx.newPage()
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()) })
  page.on('pageerror', (e) => consoleErrors.push(String(e)))
  return { ctx, page }
}
const stamp = Date.now().toString(36)
const ok = (p) => p.then(() => true, () => false)

try {
  // ── A. Teacher sign-up ──────────────────────────────────────────────
  const { page: t } = await newPage()
  await t.goto(`${BASE}/register`)
  await t.getByLabel('Họ tên').fill('Cô Lan')
  await t.getByLabel('Email').fill(`lan.${stamp}@test.vn`)
  await t.getByLabel('Mật khẩu').fill('matkhau123')
  await t.getByLabel('Mã mời giáo viên').fill('SAI-MA')
  await t.getByRole('button', { name: 'Tạo tài khoản' }).click()
  await t.getByText('Mã mời giáo viên không đúng.').waitFor({ timeout: 5000 })
  check('A1 wrong invite code shows server message', true)
  await t.getByLabel('Mã mời giáo viên').fill('GV-DEV')
  await t.getByRole('button', { name: 'Tạo tài khoản' }).click()
  await t.getByText('Chào Cô Lan!').waitFor({ timeout: 5000 })
  check('A2 teacher lands on home after sign-up', true)
  await t.screenshot({ path: path.join(shots, 'A_teacher_empty.png') })

  // ── E. Double click "Tạo lớp" creates ONE class ─────────────────────
  await t.getByRole('button', { name: '+ Tạo lớp mới' }).first().click()
  await t.getByLabel('Tên lớp').fill('Lớp 3A')
  await t.getByRole('button', { name: 'Tạo lớp', exact: true }).dblclick()
  await t.getByText('Lớp 3A').first().waitFor()
  await t.waitForTimeout(800)
  const classCount = await t.evaluate(async () => {
    const r = await fetch('/api/auth/refresh', { method: 'POST', credentials: 'include' })
    const { data } = await r.json()
    const list = await fetch('/api/classes', { headers: { Authorization: `Bearer ${data.accessToken}` } })
    return (await list.json()).data.length
  })
  check('E1 double-click creates exactly 1 class', classCount === 1, `classes=${classCount}`)
  // The evaluate above rotated the refresh cookie in the same browser — the app must keep working.
  await t.reload()
  await t.getByText('Lớp 3A').first().waitFor({ timeout: 5000 })
  check('E2 still logged in after reload (cookie rotation ok)', true)

  await t.getByText('Lớp 3A').first().click()
  // Class page opens on "Từ vựng"; the join code lives on the students tab (URL keeps ?tab=students).
  await t.getByRole('tab', { name: /Học sinh & mã lớp/ }).click()
  const code = (await t.getByTestId('join-code').textContent()).trim()
  check('A3 class page shows a 6-char join code', /^[A-Z2-9]{6}$/.test(code), code)
  await t.screenshot({ path: path.join(shots, 'A_class_detail.png'), fullPage: true })
  const classUrl = t.url()

  // ── B. A PARENT opens the child's account from the class link (15/12: name + secret animal) ──
  const { page: s, ctx: sctx } = await newPage({ width: 390, height: 844 })
  await s.goto(`${BASE}/join?code=${code.toLowerCase()}`)
  await s.getByText('Con sẽ vào lớp').waitFor({ timeout: 5000 })
  check('B1 join link previews the class (lowercase code accepted)', await s.getByText('Lớp 3A').isVisible())
  check('B1b only the child\'s name + the secret animal: no consent step, no parent fields (owner 15/12)',
    !(await s.getByTestId('consent-text').count()) && !(await s.getByLabel(/phụ huynh/i).count()) && !(await s.getByRole('checkbox').count()))
  check('B1c no field asks for a birth date, phone or address', !(await s.getByLabel(/ngày sinh|điện thoại|địa chỉ/i).count()))
  const termsLink = s.getByTestId('terms-line').getByRole('link', { name: 'Điều khoản sử dụng' })
  check('B1d one line under the button: pressing it = the parent agrees to the terms (opens in a new tab)',
    /Bấm "Tạo thẻ cho con" là phụ huynh đồng ý với/.test(await s.getByTestId('terms-line').textContent())
    && (await termsLink.getAttribute('href')) === '/dieu-khoan' && (await termsLink.getAttribute('target')) === '_blank')
  const [terms] = await Promise.all([s.context().waitForEvent('page'), termsLink.click()])
  check('B1e the terms page opens without an account, the form stays', await ok(terms.getByRole('heading', { name: 'Điều khoản sử dụng' }).waitFor({ timeout: 10000 }))
    && /App lưu gì về con/.test(await terms.getByTestId('terms').textContent()) && await s.getByLabel('Họ tên của con').isVisible())
  await terms.close()
  const username = `bao.anh.${stamp}`
  await s.getByLabel('Họ tên của con').fill('Nguyễn Bảo Anh')
  await s.getByText('Con lớn, muốn thêm tên đăng nhập').click()
  await s.getByLabel('Tên đăng nhập của con').fill(username)
  await s.getByLabel('Mật khẩu của con').fill('123456')
  await s.getByRole('button', { name: 'Tạo thẻ cho con' }).click()
  check('B2 nothing is created without a secret animal', await ok(s.getByText('Chọn con vật bí mật cùng con.').waitFor({ timeout: 5000 })))
  await s.screenshot({ path: path.join(shots, 'B_join_mobile.png'), fullPage: true })
  await s.getByRole('radio', { name: 'Mèo Mướp', exact: true }).click()
  await s.getByRole('button', { name: 'Tạo thẻ cho con' }).click()
  await s.getByTestId('card-ready').waitFor({ timeout: 10000 })
  const cardUrl = await s.getByTestId('card-qr').getAttribute('data-qr-value')
  check('B4 the child card: short name + a QR holding /the#<token>', /\/the#[A-Za-z0-9_-]{43}$/.test(cardUrl ?? '')
    && /Bảo Anh/.test(await s.getByTestId('login-card').textContent()) && !/Mèo Mướp/.test(await s.getByTestId('login-card').textContent()), cardUrl)
  check('B4b the QR spoken label is not the address (the card is a key)', !(await s.getByRole('img', { name: /the#/ }).count()))
  await s.screenshot({ path: path.join(shots, 'B_card_ready_mobile.png'), fullPage: true })
  await s.getByRole('button', { name: 'Cho con vào học ngay trên máy này' }).click()
  await s.getByText('Chào Nguyễn Bảo Anh!').waitFor({ timeout: 5000 })
  check('B5 the child lands on home, class listed', await s.getByText('Lớp 3A').waitFor({ timeout: 5000 }).then(() => true))
  const overflow = await s.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
  check('G1 no horizontal scroll at 390px', !overflow)
  await s.screenshot({ path: path.join(shots, 'B_student_home_mobile.png'), fullPage: true })

  // ── C. Reload keeps the student signed in ───────────────────────────
  await s.reload()
  await s.getByText('Chào Nguyễn Bảo Anh!').waitFor({ timeout: 5000 })
  check('C1 student stays logged in after F5', true)

  // ── F. Same class URL shows the STUDENT view — no code, no classmates ─
  await s.goto(classUrl)
  await s.getByRole('heading', { name: /Từ cô dạy/ }).waitFor({ timeout: 5000 })
  check('F1 student on the class URL gets the student view only',
    !(await s.getByTestId('join-code').count()) && !(await s.getByRole('button', { name: 'Đặt lại mật khẩu' }).count()))
  await s.goto(`${BASE}/app`)
  await s.getByText('Chào Nguyễn Bảo Anh!').waitFor({ timeout: 5000 })

  // ── D. Teacher sees the student, resets password ────────────────────
  await t.reload()
  await t.getByText('Nguyễn Bảo Anh').waitFor({ timeout: 5000 })
  check('D1 teacher sees new student in list', await t.getByText(`@${username}`).isVisible())
  await t.getByRole('button', { name: 'Đặt lại mật khẩu' }).click()
  await t.getByLabel('Mật khẩu mới cho Nguyễn Bảo Anh').fill('moi999')
  await t.getByRole('button', { name: 'Lưu mật khẩu' }).click()
  await t.getByText('Mật khẩu mới của Nguyễn Bảo Anh: moi999').waitFor({ timeout: 5000 })
  check('D2 reset confirmed only after server success', true)

  // Student's session was revoked: next refresh must send them to login.
  await s.reload()
  await s.getByRole('heading', { name: 'Đăng nhập' }).waitFor({ timeout: 5000 })
  check('D3 reset logs the student out on their device', true)
  await s.getByLabel('Tên đăng nhập hoặc email').fill(username)
  await s.getByLabel('Mật khẩu').fill('123456')
  await s.getByRole('button', { name: 'Đăng nhập' }).click()
  check('D4 old password refused', await s.getByText('Sai tên đăng nhập/email hoặc mật khẩu.').waitFor({ timeout: 5000 }).then(() => true))
  await s.getByLabel('Mật khẩu').fill('moi999')
  await s.getByRole('button', { name: 'Đăng nhập' }).click()
  await s.getByText('Chào Nguyễn Bảo Anh!').waitFor({ timeout: 5000 })
  check('D5 new password works', true)

  // ── L. The login card on another device: scan → right animal → in; teacher reissues → old card dead ──
  const { page: k, ctx: kctx } = await newPage({ width: 390, height: 844 })
  await k.goto(cardUrl)
  await k.getByText('Chào Bảo Anh!').waitFor({ timeout: 10000 })
  check('L1 the scan greets the child and wipes the token from the address', !new URL(k.url()).hash && new URL(k.url()).pathname === '/the')
  await k.getByRole('radio', { name: 'Cú Chữ', exact: true }).click()
  check('L2 a wrong animal: try again, tries left shown', await ok(k.getByText('Chưa đúng con vật của em. Thử lại nhé (còn 4 lần).').waitFor({ timeout: 5000 })))
  await k.screenshot({ path: path.join(shots, 'L_card_login_mobile.png'), fullPage: true })
  await k.getByRole('radio', { name: 'Mèo Mướp', exact: true }).click()
  await k.getByText('Chào Nguyễn Bảo Anh!').waitFor({ timeout: 10000 })
  check('L3 the right animal logs the child in', true)
  await t.reload()
  const row = t.locator('li', { hasText: `@${username}` })
  await row.waitFor({ timeout: 5000 })
  check('L4 teacher sees: card issued, animal set (never which animal)',
    /Thẻ cấp/.test(await row.getByTestId('card-status').textContent())
    && /Đã có con vật/.test(await row.getByTestId('picture-status').textContent())
    && !/Mèo Mướp/.test(await row.textContent()))
  check('L5 the class QR opens the join page of this class', (await t.getByTestId('class-qr').getAttribute('data-qr-value'))?.endsWith(`/join?code=${code}`))
  t.once('dialog', (d) => d.accept())
  await row.getByRole('button', { name: 'Cấp thẻ mới' }).click()
  await t.getByTestId('card-sheet').waitFor({ timeout: 10000 })
  const newCard = await t.getByTestId('card-sheet').getByTestId('card-qr').getAttribute('data-qr-value')
  check('L6 a new card for the child, shown once in the print sheet', /\/the#/.test(newCard ?? '') && newCard !== cardUrl)
  await t.screenshot({ path: path.join(shots, 'L_teacher_card_sheet.png'), fullPage: true })
  await t.locator('.print-sheet').getByRole('button', { name: 'Đóng', exact: true }).click()
  await k.goto(cardUrl)
  check('L7 the old card stops working at once', await ok(k.getByText(/Thẻ này không dùng được nữa/).waitFor({ timeout: 10000 })))
  await k.goto(newCard)
  await k.getByText('Chào Bảo Anh!').waitFor({ timeout: 10000 })
  await k.getByRole('radio', { name: 'Mèo Mướp', exact: true }).click()
  check('L8 the new card works', await ok(k.getByText('Chào Nguyễn Bảo Anh!').waitFor({ timeout: 10000 })))
  await kctx.close()

  // ── H. Join a 2nd class from the student home ───────────────────────
  await t.goto(`${BASE}/app`)
  await t.getByRole('button', { name: '+ Tạo lớp mới' }).click()
  await t.getByLabel('Tên lớp').fill('Lớp 4B')
  await t.getByRole('button', { name: 'Tạo lớp', exact: true }).click()
  await t.getByText('Lớp 4B').waitFor()
  await t.getByText('Lớp 4B').click()
  await t.getByRole('tab', { name: /Học sinh & mã lớp/ }).click()
  const code2 = (await t.getByTestId('join-code').textContent()).trim()
  await s.getByLabel('Vào thêm lớp khác').fill(code2.slice(0, 3) + ' ' + code2.slice(3))
  await s.getByRole('button', { name: 'Vào lớp', exact: true }).click()
  await s.getByText('Đã vào lớp Lớp 4B!').waitFor({ timeout: 5000 })
  check('H1 student joins 2nd class with spaced code', await s.getByText('Lớp 4B').first().isVisible())

  // ── I. Regenerate code: old link stops working ──────────────────────
  t.once('dialog', (d) => d.accept())
  await t.getByRole('button', { name: 'Đổi mã' }).click()
  await t.waitForFunction((old) => document.querySelector('[data-testid=join-code]')?.textContent?.trim() !== old, code2)
  const { page: g } = await newPage()
  await g.goto(`${BASE}/join?code=${code2}`)
  check('I1 old code refused after regenerate', await g.getByText('Mã lớp không đúng hoặc lớp đã đóng.').waitFor({ timeout: 5000 }).then(() => true))

  // ── J. Logout ───────────────────────────────────────────────────────
  await s.getByRole('button', { name: 'Đăng xuất' }).click()
  await s.getByRole('heading', { name: 'Đăng nhập' }).waitFor({ timeout: 5000 })
  await s.goto(`${BASE}/app`)
  check('J1 after logout /app goes to login', await s.getByRole('heading', { name: 'Đăng nhập' }).waitFor({ timeout: 5000 }).then(() => true))
  // K: logging in from a deep link must land on that page, not on home (bug fixed 03/12).
  await s.goto(`${BASE}/login?next=${encodeURIComponent('/app/boxes')}`)
  await s.getByLabel('Tên đăng nhập hoặc email').fill(username)
  await s.getByLabel('Mật khẩu').fill('moi999')
  await s.getByRole('button', { name: 'Đăng nhập' }).click()
  check('K1 login with ?next= lands on that page', await s.getByRole('heading', { name: '🎁 Hộp mù' }).waitFor({ timeout: 10000 }).then(() => new URL(s.url()).pathname === '/app/boxes', () => false))
  await s.goto(`${BASE}/login?next=${encodeURIComponent('//evil.example')}`)
  check('K2 already logged in + foreign next → stays in the app', await s.getByText('Chào Nguyễn Bảo Anh!').waitFor({ timeout: 10000 }).then(() => new URL(s.url()).origin === BASE, () => false))
  await sctx.close()
} catch (err) {
  check('SCENARIO CRASHED', false, String(err).split('\n')[0])
} finally {
  // 401s from refresh with no cookie / wrong password are expected network noise, not app errors.
  const real = consoleErrors.filter((e) => !/status of 40[134]/.test(e))
  check('Z1 no console errors', real.length === 0, real.slice(0, 3).join(' | '))
  await browser.close()
  const failed = results.filter((r) => !r.ok)
  console.log(`\n${results.length - failed.length}/${results.length} passed`)
  process.exit(failed.length ? 1 : 0)
}
