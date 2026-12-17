// node scripts/guide/build.mjs <workDir> <ffmpeg.exe> <outDir> [01,02,…]
// Turns the filmed chapters (record.mjs) into one video per feature, then joins them into one
// full video with chapter marks. Caption = the line being read; English words are read where the app reads them.
import { chromium } from 'playwright-core'
import { spawnSync } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

const [work, ffmpeg, outDir] = process.argv.slice(2, 5).map((x) => path.resolve(x))
const only = process.argv[5]?.split(',')
const W = 1920, H = 1080
const PC = { x: 160, y: 76, w: 1600, h: 900 }
const PHONE = { x: 250, y: 60, w: 480, h: 960 }
const ROLE = { t: { name: 'Dành cho cô giáo', color: '#5B3FD6' }, p: { name: 'Dành cho phụ huynh', color: '#13703F' }, s: { name: 'Dành cho học sinh', color: '#C4491F' } }
const INTRO = 'Sổ Từ. Hướng dẫn sử dụng từng chức năng. Các tên và số liệu trong video là dữ liệu mẫu.'

const font = (w) => ['latin', 'latin-ext', 'vietnamese'].map((set) => {
  const ranges = { latin: 'U+0000-00FF,U+2000-206F,U+20AC', 'latin-ext': 'U+0100-0101,U+0104-0109,U+010A-010F,U+0112-0127,U+012A-0167,U+016A-019F,U+01A2-01AE,U+01B1-02BA', vietnamese: 'U+0102-0103,U+0110-0111,U+0128-0129,U+0168-0169,U+01A0-01A1,U+01AF-01B0,U+0300-0301,U+0303-0304,U+0308-0309,U+0323,U+0329,U+1EA0-1EF9,U+20AB' }
  return `@font-face{font-family:N;font-weight:${w};src:url(data:font/woff2;base64,${fs.readFileSync(`node_modules/@fontsource/nunito/files/nunito-${set}-${w}-normal.woff2`).toString('base64')});unicode-range:${ranges[set]}}`
}).join('')
const CSS = `${font(700)}${font(800)}*{box-sizing:border-box;margin:0}body{width:${W}px;height:${H}px;position:relative;overflow:hidden;font-family:N,'Segoe UI Emoji';color:#1E1B3A;background:#F1EEFF}
.logo{display:flex;align-items:center;gap:14px;font-weight:800;color:#5B3FD6}.chip{display:inline-block;color:#fff;font-weight:800;border-radius:99px}
.dots{display:flex;gap:10px}.dots i{width:30px;height:9px;border-radius:9px;background:#D5CCF7}.dots i.on{background:#5B3FD6}`
const LOGO = fs.readFileSync('public/icon.svg', 'utf8').replace('<svg ', '<svg width="44" height="44" ')
const esc = (s) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;')

const introHtml = `<div style="position:absolute;inset:0;background:#5B3FD6;color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center">
  <div style="transform:scale(3.6);margin-bottom:90px">${LOGO}</div><div style="font-size:128px;font-weight:800;line-height:1.1">Sổ Từ</div>
  <div style="font-size:52px;font-weight:800;margin-top:18px;color:#FFC83D">Hướng dẫn sử dụng từng chức năng</div>
  <div style="font-size:30px;font-weight:700;margin-top:64px;color:#E4DCFF">Tên học sinh và số liệu trong video là dữ liệu mẫu, không phải người thật.</div></div>`
const titleHtml = (c) => `<div style="position:absolute;inset:0;display:flex;flex-direction:column;justify-content:center;padding:0 190px;background:#F1EEFF">
  <div style="position:absolute;right:120px;top:50%;transform:translateY(-50%);font-size:520px;font-weight:800;color:#E2DAFF;line-height:1">${Number(c.id)}</div>
  <div style="position:relative"><span class="chip" style="background:${ROLE[c.role].color};font-size:32px;padding:10px 30px">${ROLE[c.role].name}</span>
  <div style="font-size:92px;font-weight:800;line-height:1.16;margin-top:34px;max-width:1250px;text-wrap:balance">${esc(c.title)}</div></div>
  <div class="logo" style="position:absolute;left:190px;bottom:80px;font-size:34px">${LOGO}Sổ Từ</div></div>`
const dots = (c, i) => `<div class="dots">${c.steps.map((_, j) => `<i class="${j <= i ? 'on' : ''}"></i>`).join('')}</div>`
const stepHtml = (c, i) => c.role === 't'
  ? `<div style="position:absolute;left:${PC.x}px;right:${PC.x}px;top:0;height:${PC.y}px;display:flex;align-items:center;gap:20px">
      <span class="chip" style="background:${ROLE.t.color};font-size:22px;padding:6px 20px">Cô giáo</span><b style="font-size:32px;font-weight:800;flex:1">${Number(c.id)}. ${esc(c.title)}</b>${dots(c, i)}<span class="logo" style="font-size:26px;margin-left:16px">${LOGO}Sổ Từ</span></div>
     <div style="position:absolute;left:${PC.x - 3}px;top:${PC.y - 3}px;width:${PC.w + 6}px;height:${PC.h + 6}px;background:#CFC5F5"></div>
     <div style="position:absolute;left:60px;right:60px;top:${PC.y + PC.h + 3}px;bottom:0;display:flex;align-items:center;justify-content:center;text-align:center;font-weight:800;font-size:${c.steps[i].text.length > 105 ? 33 : 37}px;line-height:1.22;text-wrap:balance">${esc(c.steps[i].text)}</div>`
  : `<div style="position:absolute;left:${PHONE.x - 18}px;top:${PHONE.y - 18}px;width:${PHONE.w + 36}px;height:${PHONE.h + 36}px;background:#1E1B3A;border-radius:44px"></div>
     <div style="position:absolute;left:880px;right:130px;top:0;bottom:0;display:flex;flex-direction:column;justify-content:center">
      <div><span class="chip" style="background:${ROLE[c.role].color};font-size:26px;padding:8px 24px">${c.who}</span></div>
      <div style="font-size:42px;font-weight:800;margin-top:20px;color:#5B3FD6;line-height:1.2">${Number(c.id)}. ${esc(c.title)}</div>
      <div style="font-size:54px;font-weight:800;line-height:1.28;margin:44px 0 52px;min-height:350px">${esc(c.steps[i].text)}</div>${dots(c, i)}</div>
     <div class="logo" style="position:absolute;right:60px;top:40px;font-size:28px">${LOGO}Sổ Từ</div>`

const run = (args, cwd) => {
  const r = spawnSync(ffmpeg, ['-y', '-hide_banner', '-loglevel', 'error', ...args], { cwd, encoding: 'utf8' })
  if (r.status !== 0) { console.error(`✖ ffmpeg: ${r.stderr.slice(0, 1500)}`); process.exit(1) }
}
const OUT = ['-r', '25', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '21', '-pix_fmt', 'yuv420p', '-threads', '3', '-video_track_timescale', '12800', '-c:a', 'aac', '-b:a', '128k', '-ar', '44100', '-ac', '2']

/** Long stretches after a line has been read (a child answering a whole test) play 3× faster. */
function hurry(c) {
  const spans = []
  for (const s of c.steps) {
    const from = s.at + s.seconds + 3
    if (s.end - from > 4) spans.push({ from, to: s.end })
  }
  const warp = (t) => t - spans.reduce((cut, x) => cut + (Math.max(0, Math.min(t, x.to) - x.from) * 2) / 3, 0)
  return { ...c, steps: c.steps.map((s) => ({ ...s, at: warp(s.at), end: warp(s.end) })), frames: c.frames.map((f) => ({ ...f, at: warp(f.at) })), words: c.words.map((w) => ({ ...w, at: warp(w.at) })) }
}
const takes = fs.readdirSync(work).filter((d) => /^\d\d$/.test(d) && fs.existsSync(path.join(work, d, 'take.json'))).sort().map((d) => hurry(JSON.parse(fs.readFileSync(path.join(work, d, 'take.json'), 'utf8'))))

// ── Cards and caption boards ─────────────────────────────────────────────
const browser = await chromium.launch({ channel: 'msedge', headless: true })
const page = await browser.newPage({ viewport: { width: W, height: H } })
const draw = async (html, file) => {
  await page.setContent(`<style>${CSS}</style><body>${html}</body>`)
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: file })
}
await draw(introHtml, path.join(work, 'intro.png'))
for (const c of takes) {
  if (only && !only.includes(c.id)) continue
  await draw(titleHtml(c), path.join(work, c.id, 'card.png'))
  for (let i = 0; i < c.steps.length; i++) await draw(stepHtml(c, i), path.join(work, c.id, `step${i}.png`))
}
await browser.close()

// ── One video per chapter ────────────────────────────────────────────────
const voice = (f) => path.join(work, 'voice', f)
const introVoice = voice(`${crypto.createHash('md5').update(`vi${INTRO}`).digest('hex').slice(0, 12)}.wav`)
const introSeconds = (fs.statSync(introVoice).size - 44) / 32000 + 1.6
const introFile = path.join(work, 'intro.mp4')
run(['-loop', '1', '-framerate', '25', '-t', introSeconds.toFixed(2), '-i', 'intro.png', '-i', introVoice, '-af', `adelay=600:all=1,apad`, '-t', introSeconds.toFixed(2), ...OUT, introFile], work)

const safe = (s) => s.replace(/[\\/:*?"<>|]/g, '')
fs.mkdirSync(outDir, { recursive: true })
const marks = [{ title: 'Giới thiệu', seconds: introSeconds }]
const files = [introFile]
for (const c of takes) {
  const dir = path.join(work, c.id)
  const T0 = c.titleSeconds + 1.3
  const t0 = c.steps[0].at
  const total = T0 + c.steps.at(-1).end - t0
  const out = path.join(outDir, `${c.id} - ${c.who} - ${safe(c.title)}.mp4`)
  files.push(out)
  marks.push({ title: `${c.id}. ${c.title}`, seconds: total })
  if (only && !only.includes(c.id)) continue

  // Caption boards, then the filmed frames, both as "show this picture for so long" lists.
  const board = [`file card.png`, `duration ${T0.toFixed(3)}`]
  c.steps.forEach((s, i) => board.push(`file step${i}.png`, `duration ${((c.steps[i + 1]?.at ?? s.end) - s.at).toFixed(3)}`))
  board.push(`file step${c.steps.length - 1}.png`)
  fs.writeFileSync(path.join(dir, 'board.txt'), board.join('\n'))
  const first = Math.max(0, c.frames.findLastIndex((f) => f.at <= t0))
  const film = []
  c.frames.slice(first).forEach((f, i, list) => {
    const from = i === 0 ? t0 - T0 : f.at
    const to = list[i + 1]?.at ?? c.steps.at(-1).end + 1
    if (to > from) film.push(`file frames/${f.file}`, `duration ${(to - from).toFixed(4)}`)
  })
  film.push(film.at(-2))
  fs.writeFileSync(path.join(dir, 'film.txt'), film.join('\n'))

  const sounds = [{ file: c.titleVoice, at: 0.5, vol: 1 }, ...c.steps.map((s) => ({ file: s.voice, at: T0 + s.at - t0 + 0.15, vol: 1 }))]
  let busy = 0
  for (const w of c.words) {
    const talking = c.steps.some((s) => w.at < s.at + s.seconds + 0.25 && w.at + w.seconds > s.at)
    if (talking || w.at < busy || w.at + w.seconds > c.steps.at(-1).end) continue
    sounds.push({ file: w.voice, at: T0 + w.at - t0, vol: 0.9 })
    busy = w.at + w.seconds + 0.2
  }
  const box = c.role === 't' ? PC : PHONE
  const filter = [
    `[0:v]fps=25,setsar=1[bg]`, `[1:v]fps=25,scale=${box.w}:${box.h}:flags=lanczos,setsar=1[scr]`,
    `[bg][scr]overlay=${box.x}:${box.y}:enable='gte(t,${T0.toFixed(3)})',fade=t=in:d=0.3[v]`,
    ...sounds.map((s, i) => `[${i + 2}:a]aresample=44100,volume=${s.vol},adelay=${Math.round(s.at * 1000)}:all=1[a${i}]`),
    `${sounds.map((_, i) => `[a${i}]`).join('')}amix=inputs=${sounds.length}:normalize=0:dropout_transition=0,apad[a]`,
  ]
  fs.writeFileSync(path.join(dir, 'filter.txt'), filter.join(';\n'))
  run(['-f', 'concat', '-safe', '0', '-i', 'board.txt', '-f', 'concat', '-safe', '0', '-i', 'film.txt', ...sounds.flatMap((s) => ['-i', voice(s.file)]),
    '-filter_complex_script', 'filter.txt', '-map', '[v]', '-map', '[a]', '-t', total.toFixed(3), ...OUT, '-movflags', '+faststart', out], dir)
  console.log(`✔ ${path.basename(out)} — ${Math.round(total)} s, ${(fs.statSync(out).size / 1e6).toFixed(1)} MB`)
}

// ── The full video, with a mark at each chapter ──────────────────────────
if (files.every((f) => fs.existsSync(f))) {
  fs.writeFileSync(path.join(work, 'all.txt'), files.map((f) => `file '${f.replaceAll('\\', '/')}'`).join('\n'))
  let at = 0
  const meta = [';FFMETADATA1', 'title=Sổ Từ — hướng dẫn từng chức năng']
  const list = []
  for (const m of marks) {
    meta.push('[CHAPTER]', 'TIMEBASE=1/1000', `START=${Math.round(at * 1000)}`, `END=${Math.round((at + m.seconds) * 1000)}`, `title=${m.title}`)
    list.push(`${String(Math.floor(at / 60)).padStart(2, '0')}:${String(Math.floor(at % 60)).padStart(2, '0')}  ${m.title}`)
    at += m.seconds
  }
  fs.writeFileSync(path.join(work, 'meta.txt'), meta.join('\n'), 'utf8')
  const full = path.join(outDir, '00 - So Tu - huong dan day du.mp4')
  run(['-f', 'concat', '-safe', '0', '-i', 'all.txt', '-i', 'meta.txt', '-map_metadata', '1', '-map_chapters', '1', '-c', 'copy', '-movflags', '+faststart', full], work)
  fs.writeFileSync(path.join(outDir, 'Muc luc.txt'), `﻿${list.join('\r\n')}\r\n`, 'utf8')
  console.log(`✔ ${full} — ${(at / 60).toFixed(1)} phút, ${(fs.statSync(full).size / 1e6).toFixed(1)} MB\n${list.join('\n')}`)
}
