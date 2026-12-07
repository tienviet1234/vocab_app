/**
 * Builds data/dictionary.tsv.gz (pronunciation US + UK, part of speech) from 3 open
 * sources. Run once on a dev machine, commit the result; the server only reads it.
 *
 *   cd server && npx tsx src/scripts/buildDictionary.ts <folder for the downloads>
 *
 * Sources (licences copied into data/LICENSES.md):
 * - https://raw.githubusercontent.com/open-dict-data/ipa-dict/master/data/en_US.txt (MIT)
 * - https://raw.githubusercontent.com/JoseLlarena/Britfone/master/britfone.main.3.0.1.csv (MIT)
 * - https://wordnetcode.princeton.edu/3.0/WNdb-3.0.tar.gz (WordNet 3.0 licence)
 * NOT used: ipa-dict en_UK (GPL-3.0).
 * The conversion rules live in utils/dictionaryRules.ts (unit tested).
 */
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import {
  FUNCTION_WORDS, IRREGULAR_NOUN_PLURALS, IRREGULAR_VERB_FORMS, withIrregularForm, formatDictLine, mainPosFromWordNet, mergeInflectedPos, morphyBases,
  pickVariant, ukToLearnerIpa, usToLearnerIpa, US_PREFERRED_VARIANT,
  type DictEntry, type PosCode, type WordNetCounts,
} from '../utils/dictionaryRules.js'

const SOURCES = {
  us: 'https://raw.githubusercontent.com/open-dict-data/ipa-dict/master/data/en_US.txt',
  uk: 'https://raw.githubusercontent.com/JoseLlarena/Britfone/master/britfone.main.3.0.1.csv',
  wordnet: 'https://wordnetcode.princeton.edu/3.0/WNdb-3.0.tar.gz',
}

const dir = process.argv[2]
if (!dir) { console.error('Usage: tsx src/scripts/buildDictionary.ts <download folder>'); process.exit(1) }
fs.mkdirSync(dir, { recursive: true })

async function download(url: string, file: string) {
  const target = path.join(dir, file)
  if (fs.existsSync(target)) return target
  console.log(`downloading ${url}`)
  const res = await fetch(url)
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`)
  fs.writeFileSync(target, Buffer.from(await res.arrayBuffer()))
  return target
}

const usFile = await download(SOURCES.us, 'en_US.txt')
const ukFile = await download(SOURCES.uk, 'britfone.csv')
const wnFile = await download(SOURCES.wordnet, 'wn.tgz')
if (!fs.existsSync(path.join(dir, 'dict', 'index.noun'))) execFileSync('tar', ['xzf', 'wn.tgz'], { cwd: dir })

const entries = new Map<string, DictEntry>()
const entry = (key: string) => {
  let e = entries.get(key)
  if (!e) { e = { us: '', uk: '', pos: [] }; entries.set(key, e) }
  return e
}
const validKey = (k: string) => /^[a-z0-9][a-z0-9' .-]*$/.test(k) && k.length <= 60

// US: "word\t/v1/, /v2/"
for (const line of fs.readFileSync(usFile, 'utf8').split('\n')) {
  const [word, prons] = line.trim().split('\t')
  if (!word || !prons || !validKey(word)) continue
  const variant = pickVariant(prons.split(',').map((p) => p.trim().replace(/^\/|\/$/g, '')), US_PREFERRED_VARIANT[word])
  if (variant) entry(word).us = usToLearnerIpa(variant)
}

// UK: "WORD(1), p h o n e m e s"
const ukVariants = new Map<string, string[]>()
for (const line of fs.readFileSync(ukFile, 'utf8').split('\n')) {
  const at = line.indexOf(', ')
  if (at < 0) continue
  const key = line.slice(0, at).replace(/\(\d+\)$/, '').replace(/_/g, ' ').toLowerCase().trim()
  if (!validKey(key)) continue
  ukVariants.set(key, [...(ukVariants.get(key) ?? []), line.slice(at + 2).trim()])
}
for (const [key, variants] of ukVariants) entry(key).uk = ukToLearnerIpa(pickVariant(variants))

// WordNet: "lemma pos synset_cnt p_cnt [ptr...] sense_cnt tagsense_cnt offsets..."
const WN_POS: Record<string, PosCode> = { noun: 'noun', verb: 'verb', adj: 'adjective', adv: 'adverb' }
const counts = new Map<string, WordNetCounts[]>()
for (const [file, pos] of Object.entries(WN_POS)) {
  for (const line of fs.readFileSync(path.join(dir, 'dict', `index.${file}`), 'utf8').split('\n')) {
    if (!line || line.startsWith(' ')) continue // licence header lines start with spaces
    const f = line.trim().split(' ')
    const key = f[0].replace(/_/g, ' ')
    if (!validKey(key) || key.split(' ').length > 3) continue
    const pCnt = Number(f[3])
    const senses = Number(f[2])
    const tagged = Number(f[4 + pCnt + 1])
    counts.set(key, [...(counts.get(key) ?? []), { pos, senses, tagged: Number.isFinite(tagged) ? tagged : 0 }])
  }
}
for (const [key, c] of counts) entry(key).pos = mainPosFromWordNet(c)

// Inflected forms: "apples" (not in WordNet), "played" (WordNet: a rare adjective).
for (const [key, e] of entries) {
  if (key.includes(' ')) continue
  const derived: { pos: PosCode; tagged: number }[] = []
  for (const { base, pos } of morphyBases(key)) {
    const c = counts.get(base)?.find((x) => x.pos === pos)
    if (c && !derived.some((d) => d.pos === pos)) derived.push({ pos, tagged: c.tagged })
  }
  if (derived.length) e.pos = mergeInflectedPos(counts.get(key) ?? [], derived)
}

// "went", "ate": verbs. "children": a noun.
const ownTagged = (key: string) => Math.max(0, ...(counts.get(key) ?? []).map((c) => c.tagged))
for (const form of IRREGULAR_VERB_FORMS) entry(form).pos = withIrregularForm(entry(form).pos, ownTagged(form), 'verb')
for (const form of IRREGULAR_NOUN_PLURALS) entry(form).pos = withIrregularForm(entry(form).pos, ownTagged(form), 'noun')

// Small words: replace WordNet's answer.
for (const [key, pos] of Object.entries(FUNCTION_WORDS)) entry(key).pos = pos

const lines = [...entries].filter(([, e]) => e.us || e.uk || e.pos.length).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
  .map(([k, e]) => formatDictLine(k, e))
const out = path.resolve(import.meta.dirname, '../../data/dictionary.tsv.gz')
fs.mkdirSync(path.dirname(out), { recursive: true })
fs.writeFileSync(out, zlib.gzipSync(lines.join('\n') + '\n', { level: 9 }))
const stat = (pred: (e: DictEntry) => boolean) => [...entries.values()].filter(pred).length
console.log(`${lines.length} entries → ${out} (${(fs.statSync(out).size / 1024 / 1024).toFixed(2)} MB)`)
console.log(`US ${stat((e) => !!e.us)} · UK ${stat((e) => !!e.uk)} · part of speech ${stat((e) => e.pos.length > 0)}`)
void wnFile
