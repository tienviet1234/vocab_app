// node scripts/e2e/tourVideo.mjs <recDir> <ffmpeg.exe> <out.mp4>
// Cuts the demo recordings (tour.mjs, TOUR_RECORD) into one video, chapter after chapter:
// the teacher's screen full width, a phone centred, the chapter's name in a strip on top.
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const [recDir, ffmpeg, out] = process.argv.slice(2).map((x) => path.resolve(x))
const { files, segments } = JSON.parse(fs.readFileSync(path.join(recDir, 'segments.json'), 'utf8'))
const W = 1280, H = 860, TOP = 60
fs.copyFileSync('C:/Windows/Fonts/segoeuib.ttf', path.join(recDir, 'font.ttf'))

const parts = segments.filter((s) => s.end - s.start >= 1 && files[s.role])
const inputs = []
const filters = []
parts.forEach((s, i) => {
  fs.writeFileSync(path.join(recDir, `cap${i}.txt`), s.name, 'utf8')
  inputs.push('-ss', s.start.toFixed(2), '-t', (s.end - s.start).toFixed(2), '-i', files[s.role])
  const x = s.role === 't' ? 0 : '(ow-iw)/2'
  filters.push(`[${i}:v]fps=25,setsar=1,pad=${W}:${H}:${x}:${TOP}:color=0xF1EEFF,`
    + `drawtext=fontfile=font.ttf:textfile=cap${i}.txt:x=28:y=14:fontsize=28:fontcolor=0x2B1E6B,`
    + `drawtext=fontfile=font.ttf:text='Sổ Từ · demo':x=w-tw-28:y=18:fontsize=22:fontcolor=0x5B3FD6[v${i}]`)
})
filters.push(`${parts.map((_, i) => `[v${i}]`).join('')}concat=n=${parts.length}:v=1:a=0[out]`)
fs.writeFileSync(path.join(recDir, 'filter.txt'), filters.join(';\n'), 'utf8')

const r = spawnSync(ffmpeg, ['-y', '-hide_banner', '-loglevel', 'error', ...inputs, '-filter_complex_script', 'filter.txt', '-map', '[out]',
  '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '26', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out], { cwd: recDir, stdio: 'inherit' })
if (r.status !== 0) { console.error('✖ ffmpeg failed'); process.exit(1) }
const total = parts.reduce((a, s) => a + s.end - s.start, 0)
console.log(`✔ ${out} — ${parts.length} phần, ${Math.round(total / 60)} phút, ${(fs.statSync(out).size / 1e6).toFixed(1)} MB`)
