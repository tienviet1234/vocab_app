/**
 * Pronunciation (IPA, US + UK) and part of speech for a word — pure rules, unit tested
 * (dictionaryRules.test.ts) and imported by the frontend (same labels / parsing on
 * both sides). NO package imports: the frontend reaches this file.
 *
 * Data (built by src/scripts/buildDictionary.ts into data/dictionary.tsv.gz, licences in
 * data/LICENSES.md):
 * - US: ipa-dict en_US (MIT, from CMUdict) — written CMU-style (/ˈɹən/, /ˈtitʃɝ/).
 * - UK: Britfone (MIT) — space-separated phonemes, stress mark ON the vowel
 *   ("k ə m p j ˈuː t ə").
 * - Part of speech: WordNet 3.0 (noun/verb/adjective/adverb) + FUNCTION_WORDS below.
 * Both pronunciations are rewritten to the style of learner dictionaries teachers know
 * (Cambridge/Oxford): /rʌn/, /ˈtiːtʃɚ/, /kəmˈpjuːtə/. The app fills, the teacher checks:
 * a teacher's own value is never overwritten.
 */

export const POS_CODES = [
  'noun', 'verb', 'adjective', 'adverb', 'pronoun', 'preposition', 'conjunction', 'determiner', 'interjection', 'number',
] as const
export type PosCode = (typeof POS_CODES)[number]

export const POS_INFO: Record<PosCode, { abbr: string; label: string }> = {
  noun: { abbr: 'n', label: 'Danh từ' },
  verb: { abbr: 'v', label: 'Động từ' },
  adjective: { abbr: 'adj', label: 'Tính từ' },
  adverb: { abbr: 'adv', label: 'Trạng từ' },
  pronoun: { abbr: 'pron', label: 'Đại từ' },
  preposition: { abbr: 'prep', label: 'Giới từ' },
  conjunction: { abbr: 'conj', label: 'Liên từ' },
  determiner: { abbr: 'det', label: 'Từ hạn định' },
  interjection: { abbr: 'interj', label: 'Thán từ' },
  number: { abbr: 'num', label: 'Số từ' },
}

export const IPA_MAX = 100
export const POS_MAX = 4

export interface DictEntry {
  /** Without the surrounding slashes; '' = unknown. */
  us: string
  uk: string
  pos: PosCode[]
}

// ─── Text → lookup key / stored values ───────────────────────────────────────

/** "  Ice   Cream. " → "ice cream"; curly apostrophes made straight. */
export function lookupKey(text: string): string {
  return text.normalize('NFC').toLowerCase().replace(/[‘’ʼ`]/g, "'")
    .replace(/^["“”(\s]+|["“”)\s.!?,;:]+$/g, '').replace(/\s+/g, ' ').trim()
}

/** What a teacher typed/pasted as IPA without slashes/brackets, spaces tidied. */
export function ipaBody(text: string): string {
  return text.normalize('NFC').trim().replace(/^[/[]+|[/\]]+$/g, '').replace(/\s+/g, ' ').trim()
}

/** Stored form of an IPA value (at most IPA_MAX characters). */
export function cleanIpa(text: string): string {
  return ipaBody(text).slice(0, IPA_MAX)
}

export const showIpa = (ipa: string) => (ipa ? `/${ipa}/` : '')

// Matched AFTER removing Vietnamese accents. "dt" is left out on purpose: it is used
// both for "danh từ" and "động từ" ("đt").
const POS_WORDS: [RegExp, PosCode][] = [
  [/^(n|noun|nouns|danh tu)$/, 'noun'],
  [/^(v|vt|vi|verb|verbs|dong tu)$/, 'verb'],
  [/^(adj|a|adjective|adjectives|tinh tu)$/, 'adjective'],
  [/^(adv|adverb|adverbs|trang tu|pho tu)$/, 'adverb'],
  [/^(pron|pronoun|pronouns|dai tu)$/, 'pronoun'],
  [/^(prep|preposition|prepositions|gioi tu)$/, 'preposition'],
  [/^(conj|conjunction|conjunctions|lien tu)$/, 'conjunction'],
  [/^(det|determiner|determiners|article|art|mao tu|tu han dinh)$/, 'determiner'],
  [/^(interj|int|excl|exclamation|interjection|than tu)$/, 'interjection'],
  [/^(num|number|numeral|so tu)$/, 'number'],
]
const plainText = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'd').toLowerCase()

/**
 * "(n)", "n, v", "noun/verb", "danh từ", "Tính từ" → codes, in the order written,
 * no repeats. Parts it does not recognise are ignored (never guessed).
 */
export function parsePosList(text: string): PosCode[] {
  const out: PosCode[] = []
  for (const part of plainText(text).replace(/[().[\]]/g, ' ').split(/[,/;&+|]| and | va /)) {
    const p = part.trim().replace(/\s+/g, ' ')
    if (!p) continue
    const hit = POS_WORDS.find(([re]) => re.test(p))?.[1]
    if (hit && !out.includes(hit)) out.push(hit)
  }
  return out.slice(0, POS_MAX)
}

/** Keep only known codes, in the order given, no repeats. */
export function cleanPosList(list: readonly string[]): PosCode[] {
  const out: PosCode[] = []
  for (const p of list) if ((POS_CODES as readonly string[]).includes(p) && !out.includes(p as PosCode)) out.push(p as PosCode)
  return out.slice(0, POS_MAX)
}

export const posAbbr = (pos: readonly PosCode[]) => pos.map((p) => POS_INFO[p].abbr).join(', ')

// ─── IPA rewriting ───────────────────────────────────────────────────────────

const STRESS = ['ˈ', 'ˌ']
// Longest first so "eɪ" is one vowel, not "e" + "ɪ".
const VOWELS = ['eɪ', 'aɪ', 'aʊ', 'ɔɪ', 'oʊ', 'əʊ', 'ɪə', 'eə', 'ɛə', 'ʊə', 'iː', 'uː', 'ɑː', 'ɔː', 'ɜː', 'ɝː',
  'i', 'ɪ', 'e', 'ɛ', 'æ', 'ə', 'ʌ', 'ɐ', 'ɑ', 'ɒ', 'ɔ', 'o', 'u', 'ʊ', 'ɝ', 'ɚ', 'a']
const isVowel = (t: string) => VOWELS.includes(t)

/** Split an IPA string into stress marks, vowels and single consonant symbols. */
function tokenize(ipa: string): string[] {
  const out: string[] = []
  let i = 0
  while (i < ipa.length) {
    const two = ipa.slice(i, i + 2)
    if (VOWELS.includes(two)) { out.push(two); i += 2; continue }
    out.push(ipa[i])
    i += 1
  }
  return out
}

const vowelCount = (tokens: string[]) => tokens.filter(isVowel).length

/**
 * Learner dictionaries do not mark stress on a one-syllable word (/rʌn/, not /ˈrʌn/),
 * nor a secondary stress AFTER the main one (/ˈreɪnboʊ/, not /ˈreɪnˌboʊ/).
 */
function learnerStress(tokens: string[]): string[] {
  if (vowelCount(tokens) <= 1) return tokens.filter((t) => !STRESS.includes(t))
  let seenPrimary = false
  return tokens.filter((t) => {
    if (t === 'ˈ') seenPrimary = true
    return !(t === 'ˌ' && seenPrimary)
  })
}

/**
 * Common words whose FIRST ipa-dict en_US variant is the British-leaning one (its order is
 * not by frequency: "nice" /naɪs/ first is right, "tomato" /təˈmɑtoʊ/ first is not).
 * Value = a piece of the raw ipa-dict variant to take instead. Teachers can still edit.
 */
export const US_PREFERRED_VARIANT: Readonly<Record<string, string>> = {
  tomato: 'meɪ', tomatoes: 'meɪ', vase: 'veɪ', vases: 'veɪ',
  either: 'ˈið', neither: 'ˈnið', leisure: 'ˈɫiʒ', data: 'ˈdeɪ',
}

/**
 * Several pronunciations: the one containing `prefer` if given and present; else a weak
 * form (no stress at all — "the" /ðə/, "a" /ə/); else the first.
 */
export function pickVariant(variants: string[], prefer?: string): string {
  const clean = variants.map((v) => v.trim()).filter(Boolean)
  const preferred = prefer ? clean.find((v) => v.includes(prefer)) : undefined
  return preferred ?? clean.find((v) => !STRESS.some((s) => v.includes(s))) ?? clean[0] ?? ''
}

/**
 * ipa-dict en_US (CMU style) → learner style:
 * ɹ→r, ɫ→l, ɛ→e; stressed ə→ʌ; i/u long when stressed; ɑ/ɔ always long;
 * stressed ɝ→ɝː, unstressed ɝ→ɚ — or "ə" + "r" moved into the next syllable when that
 * syllable starts with a vowel (giraffe "dʒɝˈæf"→"dʒəˈræf"); stress per learnerStress.
 * "ˈɹən"→"rʌn", "ˈtitʃɝ"→"ˈtiːtʃɚ", "kəmˈpjutɝ"→"kəmˈpjuːtɚ".
 */
export function usToLearnerIpa(raw: string): string {
  const tokens = tokenize(raw.replace(/[/\s]/g, '').replace(/ɹ/g, 'r').replace(/ɫ/g, 'l'))
  let stressedNext = false
  const out: string[] = []
  tokens.forEach((t, i) => {
    if (STRESS.includes(t)) { stressedNext = true; out.push(t); return }
    if (!isVowel(t)) { out.push(t); return }
    const stressed = stressedNext
    stressedNext = false
    if (t === 'ɝ' && !stressed && STRESS.includes(tokens[i + 1] ?? '') && isVowel(tokens[i + 2] ?? '')) {
      out.push('ə', tokens[i + 1], 'r')
      tokens[i + 1] = '' // stress mark already written
      stressedNext = true
      return
    }
    const map: Record<string, string> = {
      ə: stressed ? 'ʌ' : 'ə', i: stressed ? 'iː' : 'i', u: stressed ? 'uː' : 'u',
      ɑ: 'ɑː', ɔ: 'ɔː', ɝ: stressed ? 'ɝː' : 'ɚ', ɛ: 'e',
    }
    out.push(map[t] ?? t)
  })
  return learnerStress(out.filter(Boolean)).join('')
}

// Consonant clusters that can start an English syllable (maximal onset principle).
const ONSETS = new Set([
  'pl', 'pr', 'pj', 'bl', 'br', 'bj', 'tr', 'tj', 'tw', 'dr', 'dj', 'dw', 'kl', 'kr', 'kw', 'kj', 'ɡl', 'ɡr', 'ɡw', 'ɡj',
  'fl', 'fr', 'fj', 'θr', 'θw', 'ʃr', 'vj', 'mj', 'nj', 'lj', 'hj', 'sj', 'zj', 'sp', 'st', 'sk', 'sm', 'sn', 'sl', 'sw', 'sf',
  'spl', 'spr', 'spj', 'str', 'stj', 'skr', 'skw', 'skl', 'skj',
])
const legalOnset = (cs: string[]) => cs.length <= 1 ? cs[0] !== 'ŋ' : ONSETS.has(cs.join(''))

/**
 * Britfone (UK) → learner style: phonemes joined, stress mark moved from the vowel to the
 * start of its syllable (longest legal onset), ɹ→r, g→ɡ, ɐ→ʌ, ɛ→e, ɛə→eə.
 * "k ə m p j ˈuː t ə" → "kəmˈpjuːtə", "ɹ ˈɐ n" → "rʌn".
 */
export function ukToLearnerIpa(phonemes: string): string {
  const raw = phonemes.trim().split(/\s+/).filter(Boolean).map((p) => p.replace(/ɹ/g, 'r').replace(/g/g, 'ɡ')
    .replace(/ɛə/g, 'eə').replace(/ɐ/g, 'ʌ').replace(/ɛ/g, 'e'))
  // [mark, symbol] per phoneme
  const ph = raw.map((p) => (STRESS.includes(p[0]) ? { mark: p[0], sym: p.slice(1) } : { mark: '', sym: p }))
  const out: string[] = []
  for (let i = 0; i < ph.length; i++) {
    const { mark, sym } = ph[i]
    if (mark && isVowel(sym)) {
      // consonants written since the previous vowel
      let start = out.length
      while (start > 0 && !isVowel(out[start - 1]) && !STRESS.includes(out[start - 1])) start--
      const cluster = out.slice(start)
      const atWordStart = start === 0
      let take = atWordStart ? cluster.length : 0
      if (!atWordStart) for (let n = cluster.length; n > 0; n--) if (legalOnset(cluster.slice(cluster.length - n))) { take = n; break }
      out.splice(out.length - take, 0, mark)
    }
    out.push(sym)
  }
  return learnerStress(out).join('')
}

// ─── Part of speech ──────────────────────────────────────────────────────────

/**
 * Small words WordNet does not cover (it has only noun/verb/adjective/adverb) or covers
 * misleadingly for children ("in" as a noun). These REPLACE the WordNet result.
 */
export const FUNCTION_WORDS: Record<string, PosCode[]> = (() => {
  const m: Record<string, PosCode[]> = {}
  const add = (pos: PosCode[], words: string) => { for (const w of words.split(',')) m[w.trim()] = pos }
  add(['pronoun'], 'i,me,you,he,him,she,it,we,us,they,them,mine,yours,hers,ours,theirs,myself,yourself,himself,herself,itself,ourselves,yourselves,themselves,who,whom,someone,somebody,something,anyone,anybody,anything,everyone,everybody,everything,nobody,nothing,no one')
  add(['determiner'], 'a,an,the,my,your,its,our,their,every,each,no')
  add(['determiner', 'pronoun'], 'this,that,these,those,some,any,all,both,many,much,few,his,her,which,what,whose,either,neither')
  add(['preposition'], 'of,to,from,at,with,without,into,onto,during,until,till,among,against,towards,toward,via,upon,within,opposite,beside,between,behind,below,beneath,under,next to,in front of')
  add(['preposition', 'adverb'], 'in,on,up,down,off,out,over,above,around,across,along,through,past,inside,outside,near,by,about,after,before,since')
  add(['conjunction'], 'and,but,or,nor,because,although,though,unless,whereas,if,than')
  add(['conjunction', 'adverb'], 'so,yet,when,while,where,once')
  add(['interjection'], 'hello,hi,hey,bye,goodbye,oh,wow,oops,ouch,ok,okay,yeah,hooray,yes,please,thanks')
  add(['number'], 'zero,one,two,three,four,five,six,seven,eight,nine,ten,eleven,twelve,thirteen,fourteen,fifteen,sixteen,seventeen,eighteen,nineteen,twenty,thirty,forty,fifty,sixty,seventy,eighty,ninety,hundred,thousand,million,billion')
  return m
})()

export interface WordNetCounts {
  pos: PosCode
  /** Number of meanings (synsets). */
  senses: number
  /** How often those meanings were seen in tagged text (WordNet tagsense_cnt). */
  tagged: number
}

/**
 * WordNet lists every rare meaning ("dog" = to follow someone). Keep the main part of
 * speech and any other one that is really used: seen ≥ 2 times AND ≥ 25% as often as the
 * main one. Main one first.
 */
export function mainPosFromWordNet(counts: WordNetCounts[]): PosCode[] {
  if (!counts.length) return []
  const sorted = [...counts].sort((a, b) => b.tagged - a.tagged || b.senses - a.senses)
  const main = sorted[0]
  const rest = sorted.slice(1).filter((c) => c.tagged >= 2 && c.tagged >= main.tagged * 0.25)
  return [main.pos, ...rest.map((c) => c.pos)].filter((p, i, a) => a.indexOf(p) === i)
}

/**
 * An inflected-looking word ("played", "building", "seed") with its OWN WordNet counts and
 * what its base form says (base "play" is a verb used 50 times).
 * - The word is itself well used (seen ≥ 3 times) → its own answer: "building" stays a
 *   noun, "seed" stays a noun (not "see" + ed).
 * - Rarely used as written → the base form's frequent parts of speech first:
 *   "played" (WordNet: a rare adjective) → verb, adjective.
 * - Not in WordNet at all ("apples") → the base form's.
 */
export function mergeInflectedPos(own: WordNetCounts[], derived: { pos: PosCode; tagged: number }[]): PosCode[] {
  // Not in WordNet as written ("cats"): the base form's main parts of speech, rare ones
  // dropped the same way ("cat" as a verb is rare → "cats" is a noun).
  if (!own.length) return mainPosFromWordNet(derived.map((d) => ({ pos: d.pos, senses: 0, tagged: d.tagged })))
  const ownPos = mainPosFromWordNet(own)
  const ownTop = Math.max(0, ...own.map((c) => c.tagged))
  if (own.length && ownTop >= 3) return ownPos
  // A part of speech the word already has on its own is not pulled forward: "seed" is a
  // noun (and a rare verb) in its own right, not "see" + d.
  const strong = derived.filter((d) => !own.length || (d.tagged >= 3 && d.tagged > ownTop && !own.some((c) => c.pos === d.pos)))
    .sort((a, b) => b.tagged - a.tagged).map((d) => d.pos)
  return [...strong, ...ownPos].filter((p, i, a) => a.indexOf(p) === i).slice(0, POS_MAX)
}

/** Past forms of common irregular verbs — "went" is a verb (WordNet lists base forms only). */
export const IRREGULAR_VERB_FORMS = (
  'was,were,been,had,did,done,went,gone,said,made,took,taken,came,saw,seen,knew,known,got,gotten,gave,given,found,'
  + 'thought,told,became,left,felt,brought,began,begun,kept,held,wrote,written,stood,heard,meant,met,ran,paid,sat,'
  + 'spoke,spoken,led,grew,grown,lost,fell,fallen,sent,built,understood,drew,drawn,broke,broken,spent,rose,risen,'
  + 'drove,driven,bought,wore,worn,chose,chosen,ate,eaten,drank,drunk,sang,sung,swam,swum,flew,flown,threw,thrown,'
  + 'caught,taught,slept,woke,woken,fought,hid,hidden,rode,ridden,sold,shook,shaken,stole,stolen,forgot,forgotten,'
  + 'hung,dug,fed,fled,froze,frozen,lent,lit,sought,shot,shone,shut,sank,sunk,slid,spun,stuck,stung,struck,swept,'
  + 'swung,tore,torn,wept,won,wound,blew,blown,bit,bitten,bent,bled,bred,burnt,dealt,dreamt,forgave,forgiven,'
  + 'knelt,leapt,learnt,rang,rung,sprang,sprung,stank,stunk,strode,strove,thrust,trod,trodden,underwent,woven,wove'
).split(',')

/** Irregular plurals — "children" is a noun (WordNet lists "child"). */
export const IRREGULAR_NOUN_PLURALS = 'children,people,men,women,feet,teeth,mice,geese,oxen,sheep,fish,deer,knives,wives,lives,leaves,wolves,halves,shelves,loaves,thieves,potatoes,tomatoes,heroes'.split(',')

/**
 * Add the part of speech an irregular form has ("ate" → verb, "children" → noun). It goes
 * first unless the word is itself well used as something else ("left": adjective/noun).
 */
export function withIrregularForm(pos: PosCode[], ownTagged: number, form: PosCode): PosCode[] {
  if (pos.includes(form)) return pos
  return (ownTagged >= 3 ? [...pos, form] : [form, ...pos]).slice(0, POS_MAX)
}

/**
 * Base forms to try when a word is not in WordNet as written (WordNet "morphy" rules):
 * "apples"→apple (noun), "running"→run (verb), "bigger"→big (adjective).
 */
export function morphyBases(word: string): { base: string; pos: PosCode }[] {
  const out: { base: string; pos: PosCode }[] = []
  const rule = (pos: PosCode, suffix: string, ending: string) => {
    if (word.length > suffix.length + 1 && word.endsWith(suffix)) out.push({ base: word.slice(0, -suffix.length) + ending, pos })
  }
  for (const [s, e] of [['s', ''], ['ses', 's'], ['xes', 'x'], ['zes', 'z'], ['ches', 'ch'], ['shes', 'sh'], ['ies', 'y'], ['men', 'man']]) rule('noun', s, e)
  for (const [s, e] of [['s', ''], ['ies', 'y'], ['es', 'e'], ['es', ''], ['ed', 'e'], ['ed', ''], ['ing', 'e'], ['ing', '']]) rule('verb', s, e)
  for (const [s, e] of [['er', ''], ['est', ''], ['er', 'e'], ['est', 'e'], ['ier', 'y'], ['iest', 'y']]) rule('adjective', s, e)
  // doubled consonant: running → run, bigger → big
  const dbl = word.match(/^(.*([bdfglmnprtv]))\2(ing|ed|er|est)$/)
  if (dbl) out.push({ base: dbl[1], pos: dbl[3] === 'er' || dbl[3] === 'est' ? 'adjective' : 'verb' })
  return out
}

// ─── Looking a word or phrase up ─────────────────────────────────────────────

const EMPTY: DictEntry = { us: '', uk: '', pos: [] }

/**
 * Entry for what a teacher/student typed. Exact first; then "to go" (verb), "an apple"
 * (noun); a phrase gets each word's pronunciation joined ("ice cream" → "aɪs kriːm")
 * when every word is known, and its part of speech only if the phrase itself is listed.
 */
export function resolveEntry(text: string, get: (key: string) => DictEntry | undefined): DictEntry {
  const key = lookupKey(text)
  if (!key) return EMPTY
  const exact = get(key)
  const words = key.split(' ')
  const joined = (part: 'us' | 'uk', ws: string[]) => {
    const each = ws.map((w) => get(w)?.[part] ?? '')
    return each.every(Boolean) ? each.join(' ') : ''
  }
  if (words.length === 1) return exact ?? EMPTY

  const rest = words.slice(1).join(' ')
  let pos = exact?.pos ?? []
  if (!pos.length && words[0] === 'to') pos = get(rest)?.pos.includes('verb') ? ['verb'] : []
  if (!pos.length && ['a', 'an', 'the'].includes(words[0])) pos = get(rest)?.pos.includes('noun') ? ['noun'] : []
  return {
    us: exact?.us || joined('us', words),
    uk: exact?.uk || joined('uk', words),
    pos,
  }
}

export interface WordDetails {
  ipaUS?: string
  ipaUK?: string
  pos?: readonly string[]
}

/**
 * Fields to set when filling a SAVED word from the dictionary: only the empty ones, and
 * only with something the dictionary knows. A value a teacher typed is never replaced.
 */
export function fillEmptyDetails(current: WordDetails, entry: DictEntry): { ipaUS?: string; ipaUK?: string; pos?: PosCode[] } {
  return {
    ...(!current.ipaUS && entry.us ? { ipaUS: entry.us } : {}),
    ...(!current.ipaUK && entry.uk ? { ipaUK: entry.uk } : {}),
    ...(!current.pos?.length && entry.pos.length ? { pos: entry.pos } : {}),
  }
}

/** One line of data/dictionary.tsv: word \t us \t uk \t pos,pos */
export function parseDictLine(line: string): [string, DictEntry] | null {
  const [word, us = '', uk = '', pos = ''] = line.split('\t')
  if (!word) return null
  return [word, { us, uk, pos: cleanPosList(pos ? pos.split(',') : []) }]
}

export function formatDictLine(word: string, e: DictEntry): string {
  return [word, e.us, e.uk, e.pos.join(',')].join('\t')
}
