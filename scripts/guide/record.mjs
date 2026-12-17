// node scripts/guide/record.mjs <workDir> [01,02,…]
// Films the guide chapters (chapters.mjs) against the local stack (stack.mjs + seed.mjs):
// reads every line aloud with the Windows Vietnamese voice, then acts each step out in a real
// Edge while saving the screen frame by frame. build.mjs turns the result into videos.
import { chromium } from 'playwright-core'
import { spawnSync } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { makeChapters } from './chapters.mjs'

const work = path.resolve(process.argv[2])
const only = process.argv[3]?.split(',')
const BASE = 'http://localhost:5191'
const API = 'http://localhost:4191/api'
const g = JSON.parse(fs.readFileSync('scripts/guide/guide-data.json', 'utf8'))
const voiceDir = path.join(work, 'voice')
fs.mkdirSync(voiceDir, { recursive: true })
const sharedFile = path.join(work, 'shared.json')
const shared = fs.existsSync(sharedFile) ? JSON.parse(fs.readFileSync(sharedFile, 'utf8')) : {}

async function api(method, url, token, body) {
  const r = await fetch(API + url, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body && JSON.stringify(body) })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(`${method} ${url} → ${r.status} ${JSON.stringify(j).slice(0, 200)}`)
  return j.data
}

// ── Voice ────────────────────────────────────────────────────────────────
const SPELLED = [['Excel', 'ếch xeo'], ['Zalo', 'da lô'], ['Word', 'uốt'], ['link', 'linh'], ['mã QR', 'mã quy a'], ['emoji', 'i mô di'], ['app', 'áp'], ['TV', 'ti vi'], ['file', 'phai'], ['email', 'i meo']]
const spoken = (text) => SPELLED.reduce((t, [a, b]) => t.replace(new RegExp(`(?<![\\p{L}])${a}(?![\\p{L}])`, 'gu'), b), text)
const voiceFile = (text) => `${crypto.createHash('md5').update(text).digest('hex').slice(0, 12)}.wav`
function readAloud(texts, lang) {
  const todo = [...new Set(texts)].map((text) => ({ file: voiceFile(lang + text), text: lang === 'vi' ? spoken(text) : text })).filter((x) => !fs.existsSync(path.join(voiceDir, x.file)))
  if (!todo.length) return
  const list = path.join(work, `lines-${lang}.json`)
  fs.writeFileSync(list, JSON.stringify(todo), 'utf8')
  const r = spawnSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', 'scripts/guide/tts.ps1', list, voiceDir, lang], { encoding: 'utf8' })
  if (r.status !== 0) throw new Error(`voice failed: ${r.stderr}`)
}
/** Seconds in a 16 kHz mono 16-bit wav. */
const seconds = (file) => (fs.statSync(path.join(voiceDir, file)).size - 44) / 32000

// ── Acting: a visible pointer, unhurried clicks and typing ───────────────
const pointer = { x: 640, y: 360 }
const wait = (p, ms) => p.waitForTimeout(ms)
async function inView(p, loc, smooth = true) {
  await loc.waitFor({ timeout: 15_000 })
  const moved = await loc.evaluate((e, how) => {
    const r = e.getBoundingClientRect()
    const h = window.innerHeight
    if (r.top > 90 && r.bottom < h - 70) return false
    const room = r.height > h - 180 ? 90 : Math.max(90, (h - r.height) / 2.4)
    window.scrollBy({ top: r.top - room, behavior: how })
    return true
  }, smooth ? 'smooth' : 'instant')
  if (moved) await wait(p, smooth ? 750 : 100)
}
async function point(p, loc) {
  await inView(p, loc)
  const b = await loc.boundingBox()
  if (!b) throw new Error('nothing to point at')
  pointer.x = b.x + Math.min(b.width / 2, 260)
  pointer.y = b.y + Math.min(b.height / 2, 200)
  await p.evaluate(([x, y]) => window.__pointer?.move(x, y), [pointer.x, pointer.y])
  await wait(p, 480)
}
const act = {
  point,
  click: async (p, loc) => {
    await point(p, loc)
    const from = p.url()
    await loc.click({ timeout: 10_000 })
    await wait(p, 250)
    if (p.url() !== from) await p.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' })).catch(() => {})
  },
  type: async (p, loc, text) => {
    await point(p, loc)
    await loc.click()
    await loc.pressSequentially(text, { delay: 48 })
    await wait(p, 250)
  },
  show: async (p, loc) => {
    await loc.waitFor({ timeout: 15_000 })
    await loc.evaluate((e) => window.scrollBy({ top: e.getBoundingClientRect().top - 110, behavior: 'smooth' }))
    await wait(p, 850)
  },
  jump: async (p, loc) => {
    await loc.waitFor({ timeout: 15_000 })
    await wait(p, 500)
    await loc.evaluate((e) => window.scrollBy({ top: e.getBoundingClientRect().top - 110, behavior: 'instant' }))
    await wait(p, 300)
  },
  scrollBy: async (p, y) => {
    await p.evaluate((dy) => window.scrollBy({ top: dy, behavior: 'smooth' }), y)
    await wait(p, 850)
  },
  top: async (p) => {
    await p.evaluate(() => window.scrollTo({ top: 0, behavior: 'smooth' }))
    await wait(p, 800)
  },
}

/** Runs in the page: draws the pointer, and stands in for the browser's reader (the word is added to the video's sound later). */
function inPage({ phone, x, y }) {
  const voices = [{ name: 'Test US', lang: 'en-US', localService: true, default: true, voiceURI: 'us' }]
  window.__spoken = []
  window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; this.lang = ''; this.rate = 1; this.voice = null } }
  Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: {
    getVoices: () => voices, cancel() {}, addEventListener() {}, removeEventListener() {},
    speak: (u) => { window.__spoken.push({ text: u.text }); console.log(`__SPEAK__${u.text}`) },
  } })
  let at = { x, y }
  try { at = JSON.parse(sessionStorage.getItem('__pointer')) ?? at } catch { /* no storage on blank pages */ }
  const dot = document.createElement('div')
  dot.style.cssText = `position:fixed;left:0;top:0;z-index:2147483647;pointer-events:none;opacity:${phone ? 0 : 1};transition:transform .42s cubic-bezier(.3,.7,.2,1),opacity .3s;transform:translate(${at.x}px,${at.y}px)`
  dot.innerHTML = phone
    ? '<div style="width:34px;height:34px;margin:-17px 0 0 -17px;border-radius:50%;background:#5B3FD655;border:2.5px solid #5B3FD6;box-sizing:border-box"></div>'
    : '<svg width="30" height="34" viewBox="0 0 30 34" style="filter:drop-shadow(0 2px 3px #0006)"><path d="M3 2v25l6.4-5.8 4.2 9.8 4.6-2-4.2-9.6H23z" fill="#1E1B3A" stroke="#fff" stroke-width="2" stroke-linejoin="round"/></svg>'
  let hide
  const awake = () => {
    dot.style.opacity = '1'
    clearTimeout(hide)
    if (phone) hide = setTimeout(() => { dot.style.opacity = '0' }, 1100) // a finger leaves the screen
  }
  window.__pointer = {
    move(nx, ny) {
      awake()
      at = { x: nx, y: ny }
      dot.style.transform = `translate(${nx}px,${ny}px)`
      try { sessionStorage.setItem('__pointer', JSON.stringify(at)) } catch { /* same */ }
    },
    press() {
      const r = document.createElement('div')
      r.style.cssText = `position:fixed;left:${at.x - 28}px;top:${at.y - 28}px;width:56px;height:56px;border-radius:50%;background:#FFC83D88;border:3px solid #FFC83D;box-sizing:border-box;z-index:2147483646;pointer-events:none`
      document.documentElement.append(r)
      r.animate([{ transform: 'scale(.25)', opacity: 1 }, { transform: 'scale(1.15)', opacity: 0 }], { duration: 550, easing: 'ease-out' }).onfinish = () => r.remove()
    },
  }
  // Every press shows, also those made by the e2e helpers (they click without moving the pointer first).
  addEventListener('pointerdown', (e) => {
    window.__pointer.move(e.clientX, e.clientY)
    window.__pointer.press()
  }, true)
  const attach = () => {
    document.body.spellcheck = false
    document.documentElement.append(dot)
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', attach)
  else attach()
}

// ── Filming ──────────────────────────────────────────────────────────────
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--force-device-scale-factor=1.25'] }) // sharper frames
shared.notebook = async () => {
  const p = await browser.newPage({ viewport: { width: 600, height: 800 } })
  await p.setContent(`<body style="margin:0;background:#cbb69a"><div style="position:absolute;left:24px;top:22px;width:552px;height:756px;background:#fffef8;transform:rotate(1deg);box-shadow:0 8px 30px #0005;
    background-image:linear-gradient(#b9d4f2 1.5px,transparent 1.5px),linear-gradient(90deg,transparent 70px,#f2a3a3 70px,#f2a3a3 72px,transparent 72px);background-size:100% 46px,100% 100%">
    <div style="padding:52px 20px 0 88px;font:27px/46px 'Segoe Print',cursive;color:#1f3f8f"><div style="text-align:center;color:#9b2335">Bài tập về nhà</div>${g.words.slice(-7).map((w, i) => `<div>${i + 1}. ${w.word}: ${w.meaning}</div>`).join('')}</div></div></body>`)
  const shot = await p.screenshot({ type: 'jpeg', quality: 80 })
  await p.close()
  return shot
}

const all = makeChapters({ g, BASE, act, api, shared })
readAloud(all.flatMap((c) => [`${c.title}.`, ...c.steps.map((s) => s[0])]), 'vi')
readAloud(['Sổ Từ. Hướng dẫn sử dụng từng chức năng. Các tên và số liệu trong video là dữ liệu mẫu.'], 'vi')

const logins = new Map()
let failed = 0
for (const c of all.filter((x) => !only || only.includes(x.id))) {
  const phone = c.role !== 't'
  const dir = path.join(work, c.id)
  fs.rmSync(dir, { recursive: true, force: true })
  fs.mkdirSync(path.join(dir, 'frames'), { recursive: true })
  const size = phone ? { width: 384, height: 768 } : { width: 1280, height: 720 }
  Object.assign(pointer, phone ? { x: 300, y: 640 } : { x: 900, y: 600 })
  const ctx = await browser.newContext({ viewport: size, locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh', hasTouch: phone, permissions: ['clipboard-read', 'clipboard-write'], acceptDownloads: true, storageState: c.login === false ? undefined : logins.get(c.role) })
  await ctx.addInitScript(inPage, { phone, ...pointer })
  const p = await ctx.newPage()
  p.setDefaultTimeout(15_000)
  const errors = []
  p.on('pageerror', (e) => errors.push(String(e)))
  p.on('dialog', (d) => d.accept())
  const words = []
  p.on('console', (m) => m.text().startsWith('__SPEAK__') && words.push({ at: Date.now() / 1000, text: m.text().slice(9) }))
  const steps = []
  const frames = []
  try {
    if (c.login !== false && !logins.has(c.role)) {
      await p.goto(`${BASE}/login`)
      await p.getByLabel('Tên đăng nhập hoặc email').fill(phone ? 'chi.3a' : g.email)
      await p.getByLabel('Mật khẩu').fill(phone ? g.kidPassword : g.password)
      await p.getByRole('button', { name: 'Đăng nhập' }).click()
      await p.waitForURL(/\/app/)
      await wait(p, 1000)
    }
    await c.start(p)
    await wait(p, 1200)

    const cdp = await ctx.newCDPSession(p)
    cdp.on('Page.screencastFrame', (f) => {
      const file = `${String(frames.length).padStart(5, '0')}.jpg`
      fs.writeFileSync(path.join(dir, 'frames', file), Buffer.from(f.data, 'base64'))
      frames.push({ at: f.metadata.timestamp, file })
      cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {})
    })
    await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: size.width * 1.25, maxHeight: size.height * 1.25 })
    await wait(p, 400)
    for (const [text, run] of c.steps) {
      const voice = voiceFile(`vi${text}`)
      const at = Date.now() / 1000
      await run(p)
      const left = seconds(voice) + 0.8 - (Date.now() / 1000 - at)
      if (left > 0) await wait(p, left * 1000)
      steps.push({ text, voice, seconds: seconds(voice), at, end: Date.now() / 1000 })
    }
    await cdp.send('Page.stopScreencast')
  } catch (e) {
    failed++
    console.log(`✖ ${c.id} ${c.title} — step ${steps.length + 1}: ${e.message.split('\n').slice(0, 4).join(' | ')}`)
    await p.screenshot({ path: path.join(dir, 'failed.png') }).catch(() => {})
  }
  // The app signs in again with a cookie that changes on every use: keep the newest one.
  if (c.login !== false) logins.set(c.role, await ctx.storageState())
  await ctx.close()
  fs.writeFileSync(sharedFile, JSON.stringify({ report: shared.report, card: shared.card }))
  if (steps.length < c.steps.length) continue
  readAloud(words.map((w) => w.text), 'en')
  const title = voiceFile(`vi${c.title}.`)
  fs.writeFileSync(path.join(dir, 'take.json'), JSON.stringify({
    id: c.id, role: c.role, who: c.who, title: c.title, titleVoice: title, titleSeconds: seconds(title), steps, frames,
    words: words.map((w) => ({ ...w, voice: voiceFile(`en${w.text}`), seconds: seconds(voiceFile(`en${w.text}`)) })),
  }, null, 1))
  console.log(`✔ ${c.id} ${c.title} — ${Math.round(steps.at(-1).end - steps[0].at)} s, ${frames.length} frames, ${words.length} words read${errors.length ? ` — PAGE ERRORS: ${errors.join('; ').slice(0, 300)}` : ''}`)
}
await browser.close()
console.log(failed ? `✖ ${failed} chapter(s) failed` : '✔ all filmed')
process.exit(failed ? 1 : 0)
