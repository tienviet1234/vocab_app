// Whole-system check on the REAL app (https://so-tu-six.vercel.app → Render → Atlas).
// The owner runs it on their own machine: it asks for the teacher invite code with hidden
// typing (never printed, never saved, never sent anywhere but the app's own sign-up).
//
// What it creates: 2 test teacher accounts, 3 test student accounts, 2 classes named
// "[THỬ] …", 4 words, 1 homework, 1 promise, 1 self-made hand-in (text, no photo), a few answers / ⭐ / boxes (the class yard reads them, writes nothing). Every password is random and
// kept only in memory, so nobody can sign in to these accounts afterwards. At the end the
// students are taken out of the classes and both classes are CLOSED (the app has no
// "delete class"). Real classes and real students are never read or touched.
//
//   node scripts/live/smoke.mjs            (asks before creating anything)
import readline from 'node:readline'
import crypto from 'node:crypto'
import { chromium } from 'playwright-core'

// LOCAL = run by `npm run e2e` (scripts/e2e/livecheck.mjs) against its own throw-away stack,
// so this script is itself tested before the owner runs it on the real app.
const LOCAL = process.env.LIVE_TEST_LOCAL === '1' && /^http:\/\/localhost:\d+$/.test(process.env.E2E_BASE ?? '')
const BASE = LOCAL ? process.env.E2E_BASE : 'https://so-tu-six.vercel.app'
const API = `${BASE}/api`
const results = []
const check = (name, cond, detail = '') => { results.push({ name, ok: !!cond }); console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`) }
const stamp = Date.now().toString(36)
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date())
const secret = () => crypto.randomBytes(12).toString('base64url')
const answerId = () => `live-${stamp}-${crypto.randomBytes(4).toString('hex')}`

function ask(question, hidden = false) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true })
  if (hidden) rl._writeToOutput = (s) => { if (s.includes(question)) process.stdout.write(s) }
  return new Promise((resolve) => rl.question(question, (a) => { rl.close(); if (hidden) process.stdout.write('\n'); resolve(a.trim()) }))
}

async function call(method, path, token, body, query) {
  const url = new URL(`${API}${path}`)
  for (const [k, v] of Object.entries(query ?? {})) url.searchParams.set(k, v)
  const res = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  let json = null
  try { json = await res.json() } catch { /* empty body */ }
  return { status: res.status, body: json, data: json?.data }
}
const isOk = (s) => s >= 200 && s < 300
const isNo = (s) => s === 401 || s === 403 || s === 404

console.log(`
Kiểm tra toàn hệ thống trên app THẬT: ${BASE}
Lệnh sẽ tạo 2 tài khoản cô + 3 tài khoản học sinh THỬ (mật khẩu ngẫu nhiên, không ai đăng nhập lại được)
và 2 lớp "[THỬ] …". Chạy xong: các em thử ra khỏi lớp, 2 lớp thử được ĐÓNG. Không đụng lớp/học sinh thật.
`)
if (!LOCAL && (await ask('Gõ CO rồi Enter để chạy, phím khác để thôi: ')).toUpperCase() !== 'CO') { console.log('Đã thôi, không tạo gì.'); process.exit(0) }
const invite = LOCAL ? 'GV-DEV' : await ask('Mã mời giáo viên (gõ không hiện chữ): ', true)
if (!invite) { console.log('Chưa nhập mã mời.'); process.exit(1) }

const cleanup = []
let browser
try {
  // ── 0. Wake the server (Render free sleeps) ──────────────────────────
  let up = false
  for (let i = 0; i < 18 && !up; i++) {
    up = (await call('GET', '/health').catch(() => ({ status: 0 }))).status === 200
    if (!up) await new Promise((r) => setTimeout(r, 5000))
  }
  check('0 server answers through Vercel → Render', up)
  if (!up) throw new Error('server not reachable')

  // ── 1. People ─────────────────────────────────────────────────────────
  const tPass = secret(), sPass = secret()
  const teacher = async (name, who) => {
    const r = await call('POST', '/auth/teachers', null, { name, email: `kiemtra.${who}.${stamp}@example.com`, password: tPass, inviteCode: invite })
    if (r.status !== 201) throw new Error(`teacher sign-up refused (${r.status}): ${r.body?.message ?? ''}`)
    return r.data.accessToken
  }
  const tA = await teacher('Cô Kiểm Tra (thử)', 'a')
  const tB = await teacher('Cô Bên Cạnh (thử)', 'b')
  const A = (await call('POST', '/classes', tA, { name: `[THỬ] Kiểm tra ${today}` })).data
  const B = (await call('POST', '/classes', tB, { name: `[THỬ] Lớp bên cạnh ${today}` })).data
  cleanup.push(async () => { await call('PUT', `/classes/${A.id}`, tA, { archived: true }); await call('PUT', `/classes/${B.id}`, tB, { archived: true }) })
  const student = async (code, name, who) => {
    // A parent opens the child's account from the class code (15/12); the test child also gets a password.
    const r = await call('POST', '/auth/family-signups', null, {
      joinCode: code, childName: name, picture: 'meo-muop', username: `thu.${stamp}.${who}`, password: sPass, sameNameOk: true,
    })
    if (r.status !== 201) throw new Error(`family sign-up refused (${r.status}): ${r.body?.message ?? ''}`)
    const l = await call('POST', '/auth/sessions', null, { identifier: `thu.${stamp}.${who}`, password: sPass })
    if (l.status !== 200) throw new Error(`student login refused (${l.status})`)
    return { token: l.data.accessToken, id: l.data.user.id, username: `thu.${stamp}.${who}`, card: r.data.cardToken }
  }
  const an = await student(A.joinCode, 'Em An (thử)', 'an')
  const binh = await student(A.joinCode, 'Em Bình (thử)', 'binh')
  const chi = await student(B.joinCode, 'Em Chi (thử)', 'chi')
  cleanup.unshift(async () => {
    for (const s of [an, binh]) await call('DELETE', `/classes/${A.id}/students/${s.id}`, tA)
    await call('DELETE', `/classes/${B.id}/students/${chi.id}`, tB)
  })
  check('1 two test teachers, two [THỬ] classes, three test students', !!A?.id && !!B?.id)
  {
    const look = await call('POST', '/auth/card-lookups', null, { token: an.card })
    const wrong = await call('POST', '/auth/card-sessions', null, { token: an.card, picture: 'cu-chu' })
    const right = await call('POST', '/auth/card-sessions', null, { token: an.card, picture: 'meo-muop' })
    check('1c login card: scan shows the child, wrong animal refused, right animal logs in', look.status === 200 && wrong.status === 401 && right.status === 200, `${look.status}/${wrong.status}/${right.status}`)
  }

  // Reminder keys (docs/NHAC-BAI-TAP.md). Only the PUBLIC key is ever sent out; a valid one is a
  // P-256 point (65 bytes, first byte 0x04) = 87 base64url chars starting with "B". Never print it whole.
  const pushKey = await call('GET', '/push-key', an.token)
  const pk = pushKey.data?.publicKey
  if (LOCAL) console.log(`INFO  1b reminder keys on the local test server: ${pk ? 'set' : 'none (normal on this machine)'}`)
  else check('1b reminder keys (VAPID) are set on the server', pushKey.status === 200 && typeof pk === 'string' && /^B[A-Za-z0-9_-]{86}$/.test(pk),
    pushKey.status !== 200 ? `HTTP ${pushKey.status}`
      : !pk ? 'chưa có khóa — làm theo docs/NHAC-BAI-TAP.md (thiếu VAPID_PUBLIC_KEY hoặc VAPID_PRIVATE_KEY trên Render)'
        : `${pk.length} ký tự, bắt đầu "${pk.slice(0, 4)}…"${/^B[A-Za-z0-9_-]{86}$/.test(pk) ? '' : ' — không giống khóa công khai, kiểm tra lại đã dán đúng Public Key chưa'}`)

  const words = { apple: 'quả táo', cat: 'con mèo', dog: 'con chó', book: 'quyển sách' }
  const added = await call('POST', '/vocab-words', tA, { classId: A.id, date: today, scope: 'class', kind: 'lesson', items: Object.entries(words).map(([word, meaning]) => ({ word, meaning })) })
  check('2 words saved (built-in dictionary filled IPA / word type)', added.status === 201 && added.data.added.length === 4
    && added.data.added.some((w) => w.ipaUS || (w.pos && w.pos.length)), `${added.status}`)
  const wordIds = (added.data?.added ?? []).map((w) => w.id)
  const hw = await call('POST', '/assignments', tA, { classId: A.id, date: today, kind: 'sentences', instructions: 'Đặt 1 câu với từ mới (thử).', dueAt: new Date(Date.now() + 30 * 3600_000).toISOString() })
  check('3 homework given', hw.status === 201)

  // ── 2. Nobody sees what is not theirs ────────────────────────────────
  const refusals = [
    ['another teacher → class A', await call('GET', `/classes/${A.id}`, tB)],
    ['another teacher → words of A', await call('GET', '/vocab-words', tB, null, { classId: A.id, date: today })],
    ['another teacher → homework board of A', await call('GET', `/classes/${A.id}/homework-board`, tB, null, { date: today })],
    ['another teacher → monitoring of A', await call('GET', `/classes/${A.id}/monitoring`, tB)],
    ['student of another class → class A', await call('GET', `/classes/${A.id}`, chi.token)],
    ['student of another class → leaderboard of A', await call('GET', `/classes/${A.id}/leaderboard`, chi.token)],
    ['student of another class → homework of A', await call('GET', `/assignments/${hw.data.id}`, chi.token)],
    ['student of another class → answer a word of A', await call('POST', '/reviews', chi.token, { answerId: answerId(), wordId: wordIds[0], mode: 'typing', correct: true, msSpent: 800 })],
    ['student → give homework', await call('POST', '/assignments', an.token, { classId: A.id, date: today, kind: 'photo', instructions: 'x', dueAt: new Date(Date.now() + 3600_000).toISOString() })],
    ['another teacher → parents report of A', await call('POST', `/classes/${A.id}/progress-reports`, tB, { studentIds: [an.id], days: 7, sections: ['stars'] })],
    ['student → parents report', await call('POST', `/classes/${A.id}/progress-reports`, an.token, { studentIds: [an.id], days: 7, sections: ['stars'] })],
    ['student → reset a classmate password', await call('PUT', `/classes/${A.id}/students/${binh.id}/password`, an.token, { password: 'abcdef' })],
    ['not signed in → class A', await call('GET', `/classes/${A.id}`, null)],
    ['another teacher → class yard of A', await call('GET', `/classes/${A.id}/yard`, tB)],
    ['student of another class → class yard of A', await call('GET', `/classes/${A.id}/yard`, chi.token)],
    ['not signed in → class yard of A', await call('GET', `/classes/${A.id}/yard`, null)],
    ['another teacher → weekly check of A', await call('GET', `/classes/${A.id}/weekly-checks`, tB)],
    ['student → weekly check of own class', await call('GET', `/classes/${A.id}/weekly-checks`, an.token)],
    ['another teacher → promises of A', await call('GET', `/classes/${A.id}/goals`, tB)],
    ['student of another class → promises of A', await call('GET', `/classes/${A.id}/goals`, chi.token)],
    ['another teacher → self-made work of A', await call('GET', `/classes/${A.id}/self-works`, tB)],
    ['student of another class → hand in work to A', await call('POST', `/classes/${A.id}/self-works`, chi.token, { clientId: answerId(), title: 'x', text: 'x', photos: [] })],
  ]
  for (const [name, r] of refusals) check(`4 refused: ${name}`, isNo(r.status), String(r.status))

  // ── 3. The chain ──────────────────────────────────────────────────────
  for (const w of wordIds) await call('POST', '/reviews', an.token, { answerId: answerId(), wordId: w, mode: 'typing', correct: true, msSpent: 900 })
  const anPts = (await call('GET', '/me/points', an.token)).data
  check('5 study → ⭐', anPts?.total > 0, `${anPts?.total} ⭐`)
  const anBoxes = (await call('GET', '/boxes', an.token)).data
  check('6 a finished lesson day → a box', anBoxes?.unopened.length >= 1)
  const opened = await call('POST', `/boxes/${anBoxes.unopened[0].id}/opening`, an.token)
  check('7 opening the box → a mascot (twice = the same one)', !!opened.data?.mascotId
    && (await call('POST', `/boxes/${anBoxes.unopened[0].id}/opening`, an.token)).data?.mascotId === opened.data.mascotId)
  const handIn = await call('PUT', `/assignments/${hw.data.id}/submission`, binh.token, { text: 'I have a cat.' })
  check('8 homework handed in on time → a homework box at once', handIn.status === 200 && handIn.data.earnedBoxes?.length === 1)
  const binhPts = (await call('GET', '/me/points', binh.token)).data.total
  check('9 on time → +20 ⭐', binhPts >= 20, `${binhPts} ⭐`)
  const basket = await call('POST', `/classes/${A.id}/assignments`, tA, {
    date: today, dueAt: new Date(Date.now() + 30 * 3600_000).toISOString(),
    items: [{ kind: 'photo', title: 'Bài 1 (thử)', instructions: 'Chụp vở bài 1 (thử).' }, { kind: 'photo', title: 'Bài 2 (thử)', instructions: 'Chụp vở bài 2 (thử).' }],
  })
  check('9b two workbook photos given in one click, each with its own name', basket.status === 201 && basket.data?.map((a) => a.title).join('|') === 'Bài 1 (thử)|Bài 2 (thử)')
  const board = (await call('GET', `/classes/${A.id}/leaderboard`, tA)).data.students
  check('10 the leaderboard lists both students', board.length === 2)
  check('11 nothing past due → nobody to follow up', (await call('GET', `/classes/${A.id}/homework-followups`, tA)).data?.students.length === 0)
  // Sân lớp (16/12): today's good news only, short names, follows the leaderboard switch.
  const yardT = await call('GET', `/classes/${A.id}/yard`, tA)
  const yardKids = yardT.data?.kids ?? []
  const yardText = JSON.stringify(yardT.body ?? {})
  const anKid = yardKids.find((k) => k.id === an.id), binhKid = yardKids.find((k) => k.id === binh.id)
  check('11b class yard: both children with short names only (no login name, no ⭐ / rank / score)',
    yardT.status === 200 && yardKids.length === 2 && anKid?.shortName === 'An (thử)'
      && !yardText.includes(an.username) && !yardText.includes('Em An') && !/"(total|rank|points|stars|score)"/.test(yardText), `${yardT.status}, ${yardKids.length} em`)
  check("11c class yard: today's good news — An studied 4 words + opened a box, Bình handed in on time",
    anKid?.facts.wordsToday === 4 && anKid?.facts.boxMascotId === opened.data?.mascotId && binhKid?.facts.homeworkOnTime >= 1,
    JSON.stringify({ an: anKid?.facts, binh: binhKid?.facts }))
  // Weekly check (13.4): the class teacher opens it; children who arrived today are not in last week's.
  const weekly = await call('GET', `/classes/${A.id}/weekly-checks`, tA)
  check('11e weekly check: the teacher opens it, children who joined today are not in last week', weekly.status === 200 && Array.isArray(weekly.data?.rows) && weekly.data.rows.length === 0, `${weekly.status}`)
  const switched = await call('PUT', `/classes/${A.id}`, tA, { leaderboardOn: false })
  const offStudent = await call('GET', `/classes/${A.id}/yard`, an.token)
  const offTeacher = await call('GET', `/classes/${A.id}/yard`, tA)
  await call('PUT', `/classes/${A.id}`, tA, { leaderboardOn: true })
  check('11d leaderboard switched off: students see an empty yard, the teacher still sees everyone',
    isOk(switched.status) && offStudent.data?.on === false && offStudent.data?.kids.length === 0 && offTeacher.data?.kids.length === 2,
    `${switched.status}/${offStudent.data?.kids?.length}/${offTeacher.data?.kids?.length}`)
  // Em tự học (13.5): own promises + work handed in without being asked. No ⭐, no boxes.
  const starsBefore = (await call('GET', '/me/points', an.token)).data?.total
  const promised = await call('POST', `/classes/${A.id}/goals`, an.token, { clientId: answerId(), kind: 'listenDay', lessonDate: today, to: today })
  const goalId = promised.data?.goals?.[0]?.id
  const seenByTeacher = (await call('GET', `/classes/${A.id}/goals`, tA)).data?.students ?? []
  const seenByBinh = (await call('GET', `/classes/${A.id}/goals`, binh.token)).data?.goals ?? []
  check('11f a student makes a promise: the teacher sees it, a classmate does not',
    promised.status === 201 && !!goalId && seenByTeacher.length === 1 && seenByTeacher[0].studentId === an.id && seenByBinh.length === 0, `${promised.status}`)
  const stolen = await call('PATCH', `/goals/${goalId}`, binh.token, { stopped: true })
  const teacherStops = await call('PATCH', `/goals/${goalId}`, tA, { stopped: true })
  check('11g nobody else can stop that promise (classmate, teacher)', isNo(stolen.status) && isNo(teacherStops.status), `${stolen.status}/${teacherStops.status}`)
  const workBody = { clientId: answerId(), title: 'Đặt câu (thử)', text: 'The cat is on the book.', photos: [] }
  const work = await call('POST', `/classes/${A.id}/self-works`, an.token, workBody)
  await call('POST', `/classes/${A.id}/self-works`, an.token, workBody)
  const waiting = (await call('GET', `/classes/${A.id}/self-works`, tA)).data?.items ?? []
  check('11h work handed in without being asked (sent twice = once): the teacher sees it', work.status === 201 && waiting.length === 1 && waiting[0].text === workBody.text, `${work.status}, ${waiting.length} bài`)
  const notHers = await call('PUT', `/self-works/${work.data?.id}/review`, tB, { score: 1, comment: 'x' })
  const ownScore = await call('PUT', `/self-works/${work.data?.id}/review`, an.token, { score: 10, comment: 'x' })
  const looked = await call('PUT', `/self-works/${work.data?.id}/review`, tA, { score: 9.5, comment: 'Chăm quá! (thử)' })
  const mine = (await call('GET', `/classes/${A.id}/self-works`, an.token)).data?.items?.[0]
  check('11i only the class teacher can score it, the student sees the score',
    isNo(notHers.status) && isNo(ownScore.status) && looked.status === 200 && mine?.score === 9.5, `${notHers.status}/${ownScore.status}/${looked.status}`)
  const starsAfter = (await call('GET', '/me/points', an.token)).data?.total
  check('11j no ⭐ from promises or self-made work', starsBefore === starsAfter, `${starsBefore} → ${starsAfter}`)
  // A test in class by the projected code (17/12). Never started, then deleted: nothing stays.
  const room = await call('POST', `/classes/${A.id}/tests`, tA, {
    title: 'Chiếu mã (thử)', dates: [today], questionCount: 3, kinds: ['typing'], minutes: 5, opensAt: new Date().toISOString(), closesAt: new Date().toISOString(), room: true,
  })
  const roomId = room.data?.id
  const wall = await call('GET', `/tests/${roomId}/room`, tA)
  const spies = [await call('GET', `/tests/${roomId}/room`, tB), await call('GET', `/tests/${roomId}/room`, an.token)]
  check('11k the code on the board: 6 digits, only for the class teacher', room.status === 201 && /^\d{6}$/.test(wall.data?.code ?? '') && spies.every((r) => isNo(r.status)), `${room.status}/${wall.status}/${spies.map((r) => r.status).join('/')}`)
  const notIn = await call('POST', `/tests/${roomId}/attempts`, an.token, {})
  const scanned = await call('POST', '/room-codes', null, { code: wall.data?.code })
  const inRoom = await call('POST', '/room-entries', an.token, { ticket: scanned.data?.ticket })
  const outsider = await call('POST', '/room-entries', chi.token, { ticket: scanned.data?.ticket })
  const early = await call('POST', `/tests/${roomId}/attempts`, an.token, {})
  check('11l scan → names of the class → in the room; nobody starts before the teacher', notIn.body?.code === 'ROOM_NOT_JOINED' && scanned.data?.students?.length === 2
    && inRoom.status === 200 && isNo(outsider.status) && early.body?.code === 'ROOM_WAITING', `${notIn.status}/${scanned.status}/${inRoom.status}/${outsider.status}/${early.status}`)
  check('11m the trial room is deleted', isOk((await call('DELETE', `/tests/${roomId}`, tA)).status))
  await call('DELETE', `/classes/${A.id}/students/${binh.id}`, tA)
  check('12 removed from the class: keeps every ⭐ (homework bonus too)', (await call('GET', '/me/points', binh.token)).data.total === binhPts)
  check('13 …and cannot open the class any more', isNo((await call('GET', `/classes/${A.id}`, binh.token)).status))
  const fresh = (await call('POST', `/classes/${A.id}/join-code`, tA)).data.joinCode
  check('14 new join code: the old one stops working', (await call('GET', `/join-codes/${A.joinCode}`)).status === 404 && (await call('GET', `/join-codes/${fresh}`)).status === 200)
  check('15 the student joins again with the new code', (await call('POST', '/class-memberships', binh.token, { joinCode: fresh })).status === 201)
  await call('PUT', `/classes/${A.id}`, tA, { archived: true })
  check('16 closed class: nobody new joins, students keep studying', (await call('GET', `/join-codes/${fresh}`)).status === 404
    && isOk((await call('GET', `/classes/${A.id}/study-items`, an.token, null, { date: today })).status))
  await call('PUT', `/classes/${A.id}`, tA, { archived: false })
  const report = await call('POST', `/classes/${A.id}/progress-reports`, tA, { studentIds: [an.id], days: 7, sections: ['stars', 'homework'], note: 'Phiếu thử.' })
  const reportToken = report.data?.[0]?.token ?? ''
  const shared = await call('GET', `/shared-reports/${reportToken}`, null)
  const sharedText = JSON.stringify(shared.body ?? {})
  check('16b parents report: a private link, opened with no account, only the chosen parts',
    report.status === 201 && shared.status === 200 && !!shared.data?.data?.stars && !shared.data?.data?.words && !sharedText.includes(an.username), `${report.status}/${shared.status}`)

  // ── 4. The pages themselves, in Edge ─────────────────────────────────
  browser = await chromium.launch({ channel: 'msedge', headless: true })
  const errors = []
  const page = async () => {
    const p = await (await browser.newContext({ locale: 'vi-VN', viewport: { width: 390, height: 844 } })).newPage()
    p.on('pageerror', (e) => errors.push(String(e)))
    p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()) })
    return p
  }
  // A slow moment on this machine or the network must not throw away the rest of the run: one page
  // gets a second try, said out loud. Slow twice = the run stops and names the page.
  const visit = async (p, url) => {
    for (let tries = 1; ; tries++) {
      const from = Date.now()
      try { await p.goto(url, { timeout: 45_000 }); return } catch (err) {
        const where = url.replace(BASE, '').replace(/^\/phieu\/.*/, '/phieu/…')
        if (tries === 2) throw new Error(`page ${where} did not open twice: ${String(err?.message ?? err).split('\n')[0]}`)
        console.log(`INFO  page ${where} did not open in ${Math.round((Date.now() - from) / 1000)}s, trying once more`)
      }
    }
  }
  const s = await page()
  await visit(s, `${BASE}/login`)
  await s.getByLabel('Tên đăng nhập hoặc email').fill(an.username)
  await s.getByLabel('Mật khẩu').fill(sPass)
  await s.getByRole('button', { name: 'Đăng nhập' }).click()
  check('17 the student signs in on the real site and sees the class', await s.getByText(`[THỬ] Kiểm tra`).first().waitFor({ timeout: 30_000 }).then(() => true, () => false))
  await visit(s, `${BASE}/app/boxes`)
  check('18 boxes page: the collection by sets', await s.getByTestId('set-vuon-nho').waitFor({ timeout: 20_000 }).then(() => true, () => false))
  await visit(s, `${BASE}/app/classes/${A.id}/leaderboard`)
  check('19 leaderboard page opens', await s.getByRole('heading', { name: '🏆 Bảng thi đua' }).waitFor({ timeout: 20_000 }).then(() => true, () => false))
  await visit(s, `${BASE}/app/classes/${A.id}/yard`)
  const yardShown = await s.getByTestId('yard-kid').nth(1).waitFor({ timeout: 20_000 }).then(() => true, () => false)
  check('19b class yard page: both children walk in the yard, my own tag says "(em)", my good news is on',
    yardShown && (await s.getByTestId('yard-kid').count()) === 2 && await s.getByTestId('yard').getByText('An (thử) (em)').isVisible()
      && !!(await s.locator(`[data-testid="yard-kid"][data-kid="${an.id}"]`).getAttribute('data-bubble')))
  await visit(s, `${BASE}/app/classes/${B.id}`)
  check('20 opening the other class: refused with a way home', await s.getByTestId('page-error').waitFor({ timeout: 20_000 }).then(() => true, () => false))
  await visit(s, `${BASE}/app/classes/${A.id}/self-work`)
  check('20e self-made work page: the hand-in with its score', await s.getByTestId('my-self-work').getByText('9,5 điểm').waitFor({ timeout: 20_000 }).then(() => true, () => false))
  const parent = await page()
  await visit(parent, `${BASE}/phieu/${reportToken}`)
  check('20b a parent opens the link on a phone, no login', await parent.getByTestId('report-stars').waitFor({ timeout: 20_000 }).then(() => true, () => false)
    && !(await parent.getByTestId('report-words').count()))
  const tv = await (await browser.newContext({ locale: 'vi-VN', viewport: { width: 1920, height: 1080 } })).newPage()
  tv.on('pageerror', (e) => errors.push(String(e)))
  await visit(tv, `${BASE}/login`)
  await tv.getByLabel('Tên đăng nhập hoặc email').fill(`kiemtra.a.${stamp}@example.com`)
  await tv.getByLabel('Mật khẩu').fill(tPass)
  await tv.getByRole('button', { name: 'Đăng nhập' }).click()
  await tv.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 30_000 })
  await visit(tv, `${BASE}/app/classes/${A.id}/yard?tv=1`)
  check('20d the teacher puts the class yard on the TV: full screen, both children',
    await tv.getByTestId('tv-yard').getByTestId('yard-kid').nth(1).waitFor({ timeout: 20_000 }).then(() => true, () => false)
      && (await tv.getByTestId('tv-yard').getByTestId('yard-kid').count()) === 2)
  await call('DELETE', `/progress-reports/${report.data[0].id}`, tA)
  check('20c taken back: the link stops at once', (await call('GET', `/shared-reports/${reportToken}`, null)).status === 410)
  check('21 no errors in the pages', errors.length === 0, errors.slice(0, 2).join(' | '))
} catch (err) {
  check('RUN STOPPED', false, String(err?.message ?? err).split('\n')[0])
} finally {
  if (browser) await browser.close().catch(() => {})
  for (const step of cleanup) await step().catch(() => {})
  if (cleanup.length) console.log('\nĐã dọn: các em thử ra khỏi lớp, 2 lớp [THỬ] đã ĐÓNG.')
}
const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} đạt${failed.length ? ` — ${failed.length} KHÔNG ĐẠT` : ''}`)
process.exit(failed.length ? 1 : 0)
