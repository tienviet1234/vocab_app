import { describe, expect, it } from 'vitest'
import {
  cleanIpa, cleanPosList, fillEmptyDetails, mergeInflectedPos, withIrregularForm, lookupKey, mainPosFromWordNet, morphyBases, parsePosList, pickVariant, resolveEntry,
  showIpa, ukToLearnerIpa, usToLearnerIpa, formatDictLine, parseDictLine, US_PREFERRED_VARIANT, type DictEntry,
} from './dictionaryRules.js'

describe('US pronunciation (ipa-dict, CMU style) → learner style', () => {
  // raw values are the real ipa-dict entries
  it.each([
    ['ˈæpəɫ', 'ˈæpəl'], // apple
    ['bəˈnænə', 'bəˈnænə'], // banana
    ['kəmˈpjutɝ', 'kəmˈpjuːtɚ'], // computer
    ['ˈtitʃɝ', 'ˈtiːtʃɚ'], // teacher
    ['ˈɹən', 'rʌn'], // run: stressed ə is ʌ, one syllable has no stress mark
    ['ˈɡɝɫ', 'ɡɝːl'], // girl
    ['ˈbɝd', 'bɝːd'], // bird
    ['ˈbjutəfəɫ', 'ˈbjuːtəfəl'], // beautiful
    ['ˈkwɪkɫi', 'ˈkwɪkli'], // quickly: unstressed final i stays short
    ['ˈwɔtɝ', 'ˈwɔːtɚ'], // water
    ['ˈɹeɪnˌboʊ', 'ˈreɪnboʊ'], // rainbow: no secondary stress after the main one
    ['ˌɛdʒəˈkeɪʃən', 'ˌedʒəˈkeɪʃən'], // education: secondary stress BEFORE the main one stays
    ['dʒɝˈæf', 'dʒəˈræf'], // giraffe: r goes to the next syllable
    ['ˈfɑðɝ', 'ˈfɑːðɚ'], // father
    ['ˈhɛɫoʊ', 'ˈheloʊ'], // ɛ written e
    ['ˈbɔɪ', 'bɔɪ'], // boy: ɔɪ is one vowel, not lengthened
  ])('%s → %s', (raw, learner) => {
    expect(usToLearnerIpa(raw)).toBe(learner)
  })

  it('accepts the slashes ipa-dict writes', () => {
    expect(usToLearnerIpa('/ˈæpəɫ/')).toBe('ˈæpəl')
  })
})

describe('UK pronunciation (Britfone) → learner style', () => {
  it.each([
    ['ˈæ p ə l', 'ˈæpəl'], // apple
    ['b ə n ˈɑː n ə', 'bəˈnɑːnə'], // banana
    ['k ə m p j ˈuː t ə', 'kəmˈpjuːtə'], // computer: stress before "pj", not before "mpj"
    ['ɹ ˈɐ n', 'rʌn'], // run
    ['g ˈɜː l', 'ɡɜːl'], // girl: plain g → IPA ɡ
    ['t ə m ˈɑː t ˌəʊ', 'təˈmɑːtəʊ'], // tomato
    ['ɪ k s t ɹ ˈiː m', 'ɪkˈstriːm'], // extreme: longest legal onset "str"
    ['ˈɛ k s t ɹ ə', 'ˈekstrə'], // extra
    ['s t ɹ ˈiː t', 'striːt'], // street: one syllable
    ['ð ə', 'ðə'], // the
    ['h ˈɛə', 'heə'], // hair: ɛə written eə
    ['j ˈuː ʒ ʊə l i', 'ˈjuːʒʊəli'], // usually
  ])('%s → %s', (raw, learner) => {
    expect(ukToLearnerIpa(raw)).toBe(learner)
  })
})

describe('choosing among pronunciations', () => {
  it('prefers the weak form a learner dictionary shows first', () => {
    expect(pickVariant(['ˈðə', 'ðə', 'ði'])).toBe('ðə')
    expect(pickVariant(['ˈeɪ', 'ə'])).toBe('ə')
  })
  it('otherwise the first one', () => {
    expect(pickVariant(['ˈnaɪs', 'ˈnis'])).toBe('ˈnaɪs')
    expect(pickVariant([])).toBe('')
  })
  it('takes the usual American form for words ipa-dict lists British-leaning first', () => {
    // Real ipa-dict en_US lines: the first variant is NOT what a US learner dictionary shows.
    const us = (word: string, variants: string[]) => usToLearnerIpa(pickVariant(variants, US_PREFERRED_VARIANT[word]))
    expect(us('tomato', ['təˈmɑˌtoʊ', 'təˈmeɪˌtoʊ'])).toBe('təˈmeɪtoʊ')
    expect(us('either', ['ˈaɪðɝ', 'ˈiðɝ'])).toBe('ˈiːðɚ')
    expect(us('neither', ['ˈnaɪðɝ', 'ˈniðɝ'])).toBe('ˈniːðɚ')
    expect(us('vase', ['ˈvɑz', 'ˈveɪs'])).toBe('veɪs')
    expect(us('data', ['ˈdætə', 'ˈdeɪtə'])).toBe('ˈdeɪtə')
    expect(us('leisure', ['ˈɫɛʒɝ', 'ˈɫiʒɝ'])).toBe('ˈliːʒɚ')
    // A preference that matches nothing falls back to the normal rule.
    expect(pickVariant(['ˈnaɪs', 'ˈnis'], 'xyz')).toBe('ˈnaɪs')
  })
})

describe('typed values', () => {
  it('lookupKey tidies case, spaces, curly apostrophes and end punctuation', () => {
    expect(lookupKey('  Ice   Cream. ')).toBe('ice cream')
    expect(lookupKey('Don’t!')).toBe("don't")
    expect(lookupKey('"apple"')).toBe('apple')
  })
  it('cleanIpa drops slashes/brackets; showIpa adds slashes back', () => {
    expect(cleanIpa(' /ˈæp.əl/ ')).toBe('ˈæp.əl')
    expect(cleanIpa('[rʌn]')).toBe('rʌn')
    expect(showIpa('rʌn')).toBe('/rʌn/')
    expect(showIpa('')).toBe('')
    expect(cleanIpa('x'.repeat(300))).toHaveLength(100)
  })
  it('parsePosList reads English abbreviations and Vietnamese names, in order', () => {
    expect(parsePosList('(n)')).toEqual(['noun'])
    expect(parsePosList('n, v')).toEqual(['noun', 'verb'])
    expect(parsePosList('noun/verb')).toEqual(['noun', 'verb'])
    expect(parsePosList('Danh từ')).toEqual(['noun'])
    expect(parsePosList('động từ, tính từ')).toEqual(['verb', 'adjective'])
    expect(parsePosList('adj.')).toEqual(['adjective'])
    expect(parsePosList('prep')).toEqual(['preposition'])
  })
  it('parsePosList never guesses: unknown or ambiguous parts are ignored', () => {
    expect(parsePosList('xyz')).toEqual([])
    expect(parsePosList('dt')).toEqual([]) // danh từ or động từ?
    expect(parsePosList('n, n')).toEqual(['noun'])
  })
  it('cleanPosList keeps known codes only', () => {
    expect(cleanPosList(['verb', 'bogus', 'verb', 'noun'])).toEqual(['verb', 'noun'])
  })
})

describe('part of speech from WordNet counts', () => {
  it('drops a rare meaning: "dog" is a noun for children', () => {
    expect(mainPosFromWordNet([{ pos: 'noun', senses: 7, tagged: 1 }, { pos: 'verb', senses: 1, tagged: 1 }])).toEqual(['noun'])
  })
  it('main one first: "run" is a verb', () => {
    expect(mainPosFromWordNet([{ pos: 'noun', senses: 16, tagged: 7 }, { pos: 'verb', senses: 41, tagged: 29 }])).toEqual(['verb'])
  })
  it('keeps a second part of speech that is really used: "book" noun + verb', () => {
    expect(mainPosFromWordNet([{ pos: 'noun', senses: 11, tagged: 4 }, { pos: 'verb', senses: 4, tagged: 3 }])).toEqual(['noun', 'verb'])
  })
  it('nothing in → nothing out', () => {
    expect(mainPosFromWordNet([])).toEqual([])
  })
})

describe('mergeInflectedPos', () => {
  it('"played" (rare adjective in WordNet) is first of all a verb', () => {
    expect(mergeInflectedPos([{ pos: 'adjective', senses: 2, tagged: 0 }], [{ pos: 'verb', tagged: 50 }])).toEqual(['verb', 'adjective'])
  })
  it('a word that is well used as written keeps its own answer ("building", "seed")', () => {
    expect(mergeInflectedPos([{ pos: 'noun', senses: 3, tagged: 20 }], [{ pos: 'verb', tagged: 40 }])).toEqual(['noun'])
  })
  it('not in WordNet at all → the base form says', () => {
    expect(mergeInflectedPos([], [{ pos: 'noun', tagged: 1 }])).toEqual(['noun'])
  })
  it('…without its rare meanings: "cats" is a noun, not also a verb', () => {
    expect(mergeInflectedPos([], [{ pos: 'noun', tagged: 15 }, { pos: 'verb', tagged: 0 }])).toEqual(['noun'])
  })
  it('a weak base form does not push itself in front', () => {
    expect(mergeInflectedPos([{ pos: 'noun', senses: 1, tagged: 2 }], [{ pos: 'verb', tagged: 1 }])).toEqual(['noun'])
  })
  it('"seed" is not "see" + d: a part of speech the word already has is not pulled forward', () => {
    expect(mergeInflectedPos(
      [{ pos: 'noun', senses: 9, tagged: 2 }, { pos: 'verb', senses: 6, tagged: 0 }],
      [{ pos: 'verb', tagged: 300 }],
    )).toEqual(['noun'])
  })
})

describe('withIrregularForm', () => {
  it('"ate" (WordNet: a rare noun) is first of all a verb', () => {
    expect(withIrregularForm(['noun'], 0, 'verb')).toEqual(['verb', 'noun'])
  })
  it('"left" (well used as adjective/noun) keeps that first, verb added after', () => {
    expect(withIrregularForm(['adjective', 'noun'], 12, 'verb')).toEqual(['adjective', 'noun', 'verb'])
  })
  it('"children" (not in WordNet) is a noun', () => {
    expect(withIrregularForm([], 0, 'noun')).toEqual(['noun'])
  })
  it('already there → unchanged', () => {
    expect(withIrregularForm(['verb', 'noun'], 0, 'verb')).toEqual(['verb', 'noun'])
  })
})

describe('morphyBases', () => {
  const has = (w: string, base: string, pos: string) => morphyBases(w).some((b) => b.base === base && b.pos === pos)
  it('finds the base form', () => {
    expect(has('apples', 'apple', 'noun')).toBe(true)
    expect(has('boxes', 'box', 'noun')).toBe(true)
    expect(has('babies', 'baby', 'noun')).toBe(true)
    expect(has('running', 'run', 'verb')).toBe(true)
    expect(has('played', 'play', 'verb')).toBe(true)
    expect(has('danced', 'dance', 'verb')).toBe(true)
    expect(has('bigger', 'big', 'adjective')).toBe(true)
    expect(has('happiest', 'happy', 'adjective')).toBe(true)
  })
  it('does not strip a word down to almost nothing', () => {
    expect(morphyBases('is')).toEqual([])
  })
})

describe('resolveEntry', () => {
  const data: Record<string, DictEntry> = {
    ice: { us: 'aɪs', uk: 'aɪs', pos: ['noun'] },
    cream: { us: 'kriːm', uk: 'kriːm', pos: ['noun'] },
    go: { us: 'ɡoʊ', uk: 'ɡəʊ', pos: ['verb'] },
    to: { us: 'tə', uk: 'tə', pos: ['preposition'] },
    an: { us: 'ən', uk: 'ən', pos: ['determiner'] },
    apple: { us: 'ˈæpəl', uk: 'ˈæpəl', pos: ['noun'] },
    'ice cream': { us: '', uk: '', pos: ['noun'] },
  }
  const get = (k: string) => data[k]

  it('exact word', () => {
    expect(resolveEntry(' Apple ', get)).toEqual(data.apple)
  })
  it('unknown word → empty, never a guess', () => {
    expect(resolveEntry('zzzq', get)).toEqual({ us: '', uk: '', pos: [] })
    expect(resolveEntry('   ', get)).toEqual({ us: '', uk: '', pos: [] })
  })
  it('a listed phrase: its own part of speech, pronunciation joined word by word', () => {
    expect(resolveEntry('ice cream', get)).toEqual({ us: 'aɪs kriːm', uk: 'aɪs kriːm', pos: ['noun'] })
  })
  it('"to go" is a verb, "an apple" a noun', () => {
    expect(resolveEntry('to go', get)).toEqual({ us: 'tə ɡoʊ', uk: 'tə ɡəʊ', pos: ['verb'] })
    expect(resolveEntry('an apple', get).pos).toEqual(['noun'])
  })
  it('a phrase with an unknown word gets no pronunciation (not half of one)', () => {
    expect(resolveEntry('ice zzzq', get)).toEqual({ us: '', uk: '', pos: [] })
  })
})

describe('fillEmptyDetails', () => {
  const entry: DictEntry = { us: 'rʌn', uk: 'rʌn', pos: ['verb'] }
  it('fills what is empty or missing (words saved before this existed)', () => {
    expect(fillEmptyDetails({}, entry)).toEqual({ ipaUS: 'rʌn', ipaUK: 'rʌn', pos: ['verb'] })
    expect(fillEmptyDetails({ ipaUS: '', ipaUK: '', pos: [] }, entry)).toEqual({ ipaUS: 'rʌn', ipaUK: 'rʌn', pos: ['verb'] })
  })
  it('never replaces what a teacher typed', () => {
    expect(fillEmptyDetails({ ipaUS: 'rʌn.x', ipaUK: '', pos: ['noun'] }, entry)).toEqual({ ipaUK: 'rʌn' })
  })
  it('nothing known → nothing to write', () => {
    expect(fillEmptyDetails({}, { us: '', uk: '', pos: [] })).toEqual({})
  })
})

describe('data file lines', () => {
  it('round-trips', () => {
    const e: DictEntry = { us: 'rʌn', uk: 'rʌn', pos: ['verb', 'noun'] }
    expect(parseDictLine(formatDictLine('run', e))).toEqual(['run', e])
    expect(parseDictLine('ice cream\t\t\tnoun')).toEqual(['ice cream', { us: '', uk: '', pos: ['noun'] }])
    expect(parseDictLine('')).toBeNull()
  })
})
