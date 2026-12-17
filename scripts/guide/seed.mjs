// node scripts/guide/seed.mjs — a class that looks lived in: 12 MADE-UP children, 4 weeks of lessons,
// study, homework, tests, promises, boxes. Everything goes through the real API with the server's
// clock moved day by day (clock.mjs), so every number in the app agrees with every other.
// Only ever talks to the local guide stack (stack.mjs). Writes guide-data.json for record.mjs.
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { chromium } from 'playwright-core'

const root = path.resolve(import.meta.dirname, '../..')
const need = createRequire(path.join(root, 'server/package.json'))
const jwt = need('jsonwebtoken')
const mongoose = need('mongoose')
const API = 'http://localhost:4191/api'
const DAY = 86_400_000
const vnDay = (ms) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date(ms))
const today = vnDay(Date.now())
const plus = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10)
const at = (d, hhmm) => Date.parse(`${d}T${hhmm}:00+07:00`)
const weekday = (d) => new Date(`${d}T00:00:00Z`).getUTCDay()
// The same class every time the video is made.
let state = 20261217
const rnd = () => { state = (state * 1664525 + 1013904223) % 4294967296; return state / 4294967296 }
const pick = (a) => a[Math.floor(rnd() * a.length)]
const sample = (a, n) => [...a].sort(() => rnd() - 0.5).slice(0, n)
let seq = 0
const id = (p) => `guide-${p}-${String(++seq).padStart(6, '0')}`
const clock = (ms) => fetch(`http://127.0.0.1:4192/now${ms ? `?t=${ms}` : ''}`).then((r) => { if (!r.ok) throw new Error('clock') })
const tokenOf = (sub, role) => jwt.sign({ sub, role, exp: Math.floor(Date.now() / 1000) + 90 * 86400 }, 'e2e-access')
async function api(method, url, token, body) {
  const r = await fetch(API + url, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined })
  const json = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(`${method} ${url} → ${r.status} ${json.message ?? ''} ${JSON.stringify(json.errors ?? '')}`)
  return json.data
}

const LESSONS = [
  [['mother', 'mẹ'], ['father', 'bố'], ['sister', 'chị, em gái'], ['brother', 'anh, em trai'], ['baby', 'em bé'], ['family', 'gia đình'], ['love', 'yêu thương'], ['happy', 'vui vẻ']],
  [['school', 'trường học'], ['teacher', 'giáo viên'], ['book', 'quyển sách'], ['pencil', 'bút chì'], ['read', 'đọc'], ['write', 'viết'], ['desk', 'bàn học'], ['friend', 'bạn bè']],
  [['cat', 'con mèo'], ['dog', 'con chó'], ['bird', 'con chim'], ['fish', 'con cá'], ['rabbit', 'con thỏ'], ['elephant', 'con voi'], ['run', 'chạy'], ['big', 'to, lớn']],
  [['apple', 'quả táo'], ['banana', 'quả chuối'], ['milk', 'sữa'], ['bread', 'bánh mì'], ['rice', 'cơm, gạo'], ['eat', 'ăn'], ['drink', 'uống'], ['hungry', 'đói bụng']],
  [['sun', 'mặt trời'], ['rain', 'mưa'], ['cloud', 'đám mây'], ['wind', 'gió'], ['hot', 'nóng'], ['cold', 'lạnh'], ['umbrella', 'cái ô'], ['rainbow', 'cầu vồng']],
  [['head', 'cái đầu'], ['hand', 'bàn tay'], ['eye', 'con mắt'], ['nose', 'cái mũi'], ['mouth', 'cái miệng'], ['wash', 'rửa'], ['clean', 'sạch sẽ'], ['strong', 'khỏe mạnh']],
  [['football', 'bóng đá'], ['swim', 'bơi'], ['jump', 'nhảy'], ['play', 'chơi'], ['ball', 'quả bóng'], ['bike', 'xe đạp'], ['fast', 'nhanh'], ['tired', 'mệt mỏi']],
  [['house', 'ngôi nhà'], ['kitchen', 'nhà bếp'], ['bed', 'cái giường'], ['door', 'cái cửa'], ['window', 'cửa sổ'], ['garden', 'khu vườn'], ['sleep', 'ngủ'], ['small', 'nhỏ bé']],
]
const SENTENCES = ['My family is happy.\nI love my mother.', 'I read a book.\nMy teacher is kind.', 'The dog can run fast.\nI have a small cat.', 'I eat rice and drink milk.\nThe apple is red.', 'The sun is hot.\nI like the rainbow.', 'I wash my hands.\nMy father is strong.', 'I play football with my friend.\nWe are tired.', 'My house is small.\nI sleep in my bed.']
const PRAISE = ['Câu đúng rồi, cô khen!', 'Viết đẹp lắm, nhớ chấm cuối câu nhé.', 'Giỏi quá! Lần sau thử viết câu dài hơn nha.', 'Đúng ngữ pháp, chữ rõ ràng.', 'Tốt lắm, nhớ viết hoa đầu câu nhé!']
// care = chance to study on a day, skill = chance to be right, slip = stops studying last week
const KIDS = [
  ['khang', 'Nguyễn Minh Khang', 0.93, 0.93], ['chi', 'Trần Mai Chi', 0.97, 0.9], ['phuc', 'Lê Hoàng Phúc', 0.7, 0.82], ['vy', 'Phạm Thảo Vy', 0.88, 0.95],
  ['thu', 'Hoàng Anh Thư', 0.8, 0.88], ['bao', 'Đỗ Quốc Bảo', 0.55, 0.7], ['linh', 'Vũ Khánh Linh', 0.85, 0.9], ['kiet', 'Bùi Tuấn Kiệt', 0.75, 0.78, true],
  ['my', 'Đặng Hà My', 0.9, 0.86], ['lam', 'Ngô Phúc Lâm', 0.6, 0.8], ['nam', 'Dương Nhật Nam', 0.72, 0.74, true], ['diep', 'Lý Ngọc Diệp', 0.82, 0.91],
]
const PICTURES = ['meo-muop', 'tho-bong', 'coc-com', 'may-bong', 'cu-chu', 'rong-con', 'but-chi-chip', 'sao-bang', 'nhi-tiec-tung']
const GIVEN_WRONG = { typing: (w) => w.word.slice(0, -1), listenType: (w) => w.word.replace(/[aeiou]/, 'e'), wordToMeaning: () => 'cái bàn', meaningToWord: () => 'table', listenChoose: () => 'cái bàn' }
const MODES = ['meaningToWord', 'wordToMeaning', 'typing', 'listenChoose', 'listenType']

// ── A page of a child's exercise book, as a phone photo ──────────────────
const browser = await chromium.launch({ channel: 'msedge', headless: true })
const artist = await browser.newPage({ viewport: { width: 600, height: 800 } })
async function notebook(title, lines) {
  await artist.setContent(`<body style="margin:0;background:#cbb69a"><div style="position:absolute;left:24px;top:22px;width:552px;height:756px;background:#fffef8;transform:rotate(-1.2deg);box-shadow:0 8px 30px #0005;
    background-image:linear-gradient(#b9d4f2 1.5px,transparent 1.5px),linear-gradient(90deg,transparent 70px,#f2a3a3 70px,#f2a3a3 72px,transparent 72px);background-size:100% 46px,100% 100%">
    <div style="padding:52px 20px 0 88px;font:27px/46px 'Segoe Print','Ink Free',cursive;color:#1f3f8f"><div style="text-align:center;color:#9b2335">${title}</div>${lines.map((l) => `<div>${l}</div>`).join('')}</div></div></body>`)
  const jpg = (q) => artist.screenshot({ type: 'jpeg', quality: q })
  return { data: (await jpg(72)).toString('base64'), evidence: (await jpg(30)).toString('base64') }
}

// Start from nothing (the database lives in memory, on this machine only).
await mongoose.connect('mongodb://127.0.0.1:27091/vocab-guide?replicaSet=testset')
for (const c of await mongoose.connection.db.collections()) await c.deleteMany({})
await mongoose.disconnect()

// ── Teacher, classes, children ───────────────────────────────────────────
const first = plus(today, -29)
const lessonDays = [-28, -25, -21, -18, -14, -11, -7, -3].map((n) => plus(today, n))
await clock(at(first, '18:00'))
const email = 'lanphuong@sotu.vn', password = 'matkhau123'
const t = (await api('POST', '/auth/teachers', null, { name: 'Cô Lan Phương', email, password, inviteCode: 'GV-DEV' })).user
const teacher = tokenOf(t.id, 'teacher')
const cls = await api('POST', '/classes', teacher, { name: 'Tiếng Anh 3A' })
const kids = []
for (const [i, [key, name, care, skill, slip]] of KIDS.entries()) {
  await clock(at(first, '19:00') + i * 7 * 60_000)
  await api('POST', '/auth/family-signups', null, { joinCode: cls.joinCode, childName: name, picture: PICTURES[i % 9], username: `${key}.3a`, password: '123456', sameNameOk: true })
  const u = (await api('POST', '/auth/sessions', null, { identifier: `${key}.3a`, password: '123456' })).user
  kids.push({ key, name, care, skill, slip, id: u.id, token: tokenOf(u.id, 'student'), known: [] })
}
const words = [] // { id, word, meaning, pos, lesson }
const assignments = [] // { id, kind, date, lesson, due }
let test1 = null

async function study(k, day, list, { modes = MODES, start = 19 * 60 + Math.floor(rnd() * 70) } = {}) {
  let ms = at(day, '00:00') + start * 60_000
  for (const w of list) {
    for (let tries = 0; tries < 2; tries++) {
      const mode = pick(modes)
      const correct = tries === 1 || rnd() < k.skill
      ms += 5000 + Math.floor(rnd() * 9000)
      await api('POST', '/reviews', k.token, { answerId: id('r'), wordId: w.id, mode, correct, msSpent: 3000 + Math.floor(rnd() * 7000), given: correct ? (mode === 'wordToMeaning' || mode === 'listenChoose' ? w.meaning : w.word) : GIVEN_WRONG[mode](w), answeredAt: ms })
      if (correct) break
    }
    if (!k.known.includes(w)) k.known.push(w)
  }
}

for (let day = first; day < today; day = plus(day, 1)) {
  if (weekday(day) === 1) { await clock(at(day, '07:00')); await fetch('http://127.0.0.1:4192/weekly') }
  const n = lessonDays.indexOf(day)
  // Morning: grade what came in.
  await clock(at(day, '08:30'))
  for (const a of assignments.filter((x) => (x.kind === 'sentences' || x.kind === 'photo') && x.lesson < 7)) {
    for (const s of (await api('GET', `/assignments/${a.id}/submissions`, teacher)).submissions) {
      if (s.submittedAt && s.score == null) await api('PUT', `/submissions/${s.id}/grade`, teacher, { score: pick([7, 8, 8.5, 9, 9, 9.5, 10]), comment: pick(PRAISE) })
    }
  }
  if (n >= 0) {
    await clock(at(day, '17:30'))
    await api('POST', '/vocab-words', teacher, { classId: cls.id, date: day, scope: 'class', kind: 'lesson', items: LESSONS[n].map(([word, meaning]) => ({ word, meaning })) })
    await api('POST', `/classes/${cls.id}/emoji-fills`, teacher, { date: day }).catch((e) => { if (!n) console.log('emoji:', e.message) })
    const list = await api('GET', `/vocab-words?classId=${cls.id}&date=${day}`, teacher)
    for (const w of list.classWords ?? list.items ?? list) words.push({ id: w.id, word: w.word, meaning: w.meaning, pos: w.pos?.[0], lesson: n })
    const due = n === 7 ? plus(today, 1) : plus(day, 3)
    const second = n % 2 ? { kind: 'photo', title: `Vở bài tập trang ${10 + n * 2}`, instructions: `Làm bài 1, 2 trang ${10 + n * 2}, chụp rõ cả trang.` } : { kind: 'sentences', title: 'Đặt 2 câu', instructions: 'Đặt 2 câu với từ mới của buổi, nhớ viết hoa đầu câu.' }
    for (const a of await api('POST', `/classes/${cls.id}/assignments`, teacher, { date: day, dueAt: new Date(at(due, '21:00')).toISOString(), items: [{ kind: 'learnDay' }, ...(n % 3 === 1 ? [{ kind: 'sortDay' }] : [{ kind: 'listenDay' }]), second] })) {
      assignments.push({ id: a.id, kind: a.kind, date: day, lesson: n, due })
    }
  }
  if (day === plus(today, -13)) {
    await clock(at(day, '18:00'))
    test1 = await api('POST', `/classes/${cls.id}/tests`, teacher, { title: 'Kiểm tra giữa khóa', dates: lessonDays.slice(0, 4), questionCount: 10, kinds: ['wordToMeaning', 'meaningToWord', 'typing'], minutes: 10, opensAt: new Date(at(day, '18:00')).toISOString(), closesAt: new Date(at(plus(day, 1), '21:00')).toISOString() })
    for (const [i, k] of kids.entries()) {
      if (k.key === 'lam') continue
      let testClock = at(day, '19:00') + i * 5 * 60_000
      await clock(testClock)
      const a = await api('POST', `/tests/${test1.id}/attempts`, k.token)
      for (const [q, item] of a.questions.entries()) {
        const prompt = item.prompt ?? item.word ?? item.meaning
        const w = words.find((x) => (item.kind === 'wordToMeaning' ? x.word === prompt : x.meaning === prompt))
        const right = item.kind === 'wordToMeaning' ? w.meaning : w.word
        const wrong = item.kind === 'typing' ? right.slice(0, -1) : item.options.find((o) => o !== right)
        const ms = 4000 + Math.floor(rnd() * 12_000)
        testClock += ms
        await clock(testClock)
        await api('PUT', `/test-attempts/${a.id}/answers/${q}`, k.token, { given: rnd() < k.skill ? right : wrong, msSpent: ms })
      }
      await api('POST', `/test-attempts/${a.id}/finish`, k.token)
    }
  }
  // Evening: the children study.
  await clock(at(day, '21:45'))
  const lastWeek = day >= plus(today, -((weekday(today) + 6) % 7) - 7)
  for (const k of kids) {
    const main = k.key === 'chi'
    if (!main && rnd() > (k.slip && lastWeek ? 0.12 : k.care)) continue
    const fresh = words.filter((w) => !k.known.includes(w) && !(main && w.lesson === 7 && w.word === 'garden'))
    const list = [...sample(fresh, 10), ...sample(k.known, main ? 10 : 4 + Math.floor(rnd() * 5))]
    await study(k, day, list)
    // Homework made of listening / sorting / hand-ins, mostly on time.
    for (const a of assignments.filter((x) => !k[x.id] && day >= x.date && (x.lesson === 7 || day <= plus(x.due, 2)))) {
      const mine = words.filter((w) => w.lesson === a.lesson)
      if (a.kind === 'learnDay' || (main && a.lesson === 7) || rnd() > (k.care + 0.15) / (day < a.due ? 1.6 : 1)) continue
      if (a.kind === 'listenDay') await study({ ...k, skill: 1, known: k.known }, day, mine, { modes: ['listenType'], start: 20 * 60 + 30 })
      if (a.kind === 'sortDay') for (const w of mine) await api('POST', '/pos-sort-answers', k.token, { answerId: id('s'), wordId: w.id, chosen: rnd() < k.skill || !w.pos ? w.pos ?? 'noun' : pick(['noun', 'verb', 'adjective']), msSpent: 2500, answeredAt: at(day, '20:50') })
      if (a.kind === 'sentences') await api('PUT', `/assignments/${a.id}/submission`, k.token, { text: SENTENCES[a.lesson] })
      if (a.kind === 'photo') {
        const p = await notebook(`Trang ${10 + a.lesson * 2}`, mine.slice(0, 6).map((w, i) => `${i + 1}. ${w.word}: ${w.meaning}`).concat(SENTENCES[a.lesson].split('\n')))
        await api('POST', `/assignments/${a.id}/submission-photos`, k.token, p)
        await api('PUT', `/assignments/${a.id}/submission`, k.token, { text: '' })
      }
      k[a.id] = true
    }
    if (k.known.length >= 12 && rnd() < 0.45) {
      const answers = sample(k.known, Math.min(k.known.length, 12 + Math.floor(rnd() * 10))).map((w) => { const kind = pick(['wordToMeaning', 'meaningToWord']); const ok = rnd() < k.skill; return { wordId: w.id, kind, picked: kind === 'wordToMeaning' ? (ok ? w.meaning : 'x') : ok ? w.word : 'x' } })
      await api('POST', '/speed-rounds', k.token, { answerId: id('g'), classId: cls.id, answers, msPlayed: 60_000, playedAt: at(day, '21:10') })
    }
  }
  // The child whose phone is filmed: boxes opened along the way, a promise kept, her own words.
  const chi = kids.find((k) => k.key === 'chi')
  for (const k of kids) {
    if (k === chi ? day > plus(today, -6) || day === plus(today, -15) : rnd() > 0.3) continue
    const boxes = (await api('GET', '/boxes', k.token)).unopened
    for (const b of k === chi ? boxes.slice(0, 1) : boxes) await api('POST', `/boxes/${b.id}/opening`, k.token)
  }
  if (day === plus(today, -9)) await api('POST', `/classes/${cls.id}/goals`, chi.token, { clientId: id('goal'), kind: 'dailyWords', perDay: 10, from: plus(day, 1), to: plus(today, -4) })
  if (day === plus(today, -2)) {
    for (const key of ['khang', 'vy', 'linh']) await api('POST', `/classes/${cls.id}/goals`, kids.find((k) => k.key === key).token, { clientId: id('goal'), kind: 'dailyWords', perDay: key === 'vy' ? 10 : 5, from: day, to: plus(today, 4) })
    await api('POST', '/vocab-words', chi.token, { classId: cls.id, date: lessonDays[7], scope: 'student', kind: 'assigned', items: [{ word: 'sofa', meaning: 'ghế sô pha' }, { word: 'lamp', meaning: 'cái đèn' }] }).catch((e) => console.log('notebook:', e.message))
  }
  if (day === plus(today, -20)) {
    for (const [name, emoji, list] of [['Con vật em thích', undefined, ['cat', 'dog', 'rabbit', 'bird']], ['Từ em hay quên', undefined, ['friend', 'write', 'elephant']]]) {
      const g = await api('POST', '/word-groups', chi.token, { classId: cls.id, name, ...(emoji ? { emoji } : {}) })
      await api('POST', `/word-groups/${g.id}/words`, chi.token, { wordIds: words.filter((w) => list.includes(w.word)).map((w) => w.id) })
    }
  }
  if (day === plus(today, -1)) {
    const p = await notebook('Bài làm thêm', ['I have a big family.', 'My mother is a teacher.', 'My father can swim.', 'I love my small house.', 'We are very happy.'])
    await api('POST', `/classes/${cls.id}/self-works`, kids.find((k) => k.key === 'vy').token, { clientId: id('work'), title: 'Viết đoạn văn về gia đình', text: 'Con tự viết thêm ạ, cô xem giúp con nhé.', photos: [p] })
  }
  process.stdout.write('.')
}

// ── A second, brand new class ─────────────────────────────────────────
await clock(at(plus(today, -1), '20:00'))
const cls2 = await api('POST', '/classes', teacher, { name: 'Tiếng Anh 5B' })
for (const [key, name] of [['tri', 'Phan Đức Trí'], ['truc', 'Hồ Thanh Trúc'], ['dang', 'Mai Hải Đăng'], ['long', 'Đinh Bảo Long'], ['anh', 'Lương Tú Anh']]) {
  await api('POST', '/auth/family-signups', null, { joinCode: cls2.joinCode, childName: name, picture: 'cu-chu', username: `${key}.5b`, password: '123456', sameNameOk: true })
}
await api('POST', '/vocab-words', teacher, { classId: cls2.id, date: plus(today, -1), scope: 'class', kind: 'lesson', items: [{ word: 'travel', meaning: 'du lịch' }, { word: 'airport', meaning: 'sân bay' }, { word: 'ticket', meaning: 'vé' }, { word: 'mountain', meaning: 'ngọn núi' }, { word: 'beach', meaning: 'bãi biển' }] })


// ── This morning (real clock from here on) ───────────────────────────────
await clock()
const now = Date.now()
for (const [key, n, ago] of [['khang', 12, 90], ['vy', 4, 40], ['thu', 3, 75], ['my', 2, 4], ['linh', 8, 55]]) {
  const k = kids.find((x) => x.key === key)
  for (const [i, w] of sample(k.known, n).entries()) await api('POST', '/reviews', k.token, { answerId: id('t'), wordId: w.id, mode: 'typing', correct: i !== 5, msSpent: 5000, given: i !== 5 ? w.word : w.word.slice(1), answeredAt: now - ago * 60_000 + i * 9000 })
}
const test2 = await api('POST', `/classes/${cls.id}/tests`, teacher, { title: 'Kiểm tra nhanh tuần 4', dates: lessonDays.slice(6), questionCount: 5, kinds: ['wordToMeaning', 'meaningToWord', 'typing'], minutes: 5, opensAt: new Date(now).toISOString(), closesAt: new Date(now + 2 * DAY).toISOString() })
await browser.close()
const out = { email, password, classId: cls.id, joinCode: (await api('GET', `/classes/${cls.id}`, teacher)).joinCode, today, lessonDays, words, notebook: { sofa: 'ghế sô pha', lamp: 'cái đèn' }, kids: kids.map(({ key, name, id: kid }) => ({ key, name, id: kid, username: `${key}.3a` })), kidPassword: '123456', test2: test2.id, teacherToken: teacher }
fs.writeFileSync(path.join(import.meta.dirname, 'guide-data.json'), JSON.stringify(out, null, 1))
console.log(`\n✔ ${kids.length} em, ${words.length} từ, ${assignments.length} bài tập, ${seq} thao tác`)
