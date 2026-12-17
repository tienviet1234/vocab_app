/**
 * "🔎 Nên hỏi lại" (đợt 14.2): guesses, from how a child did a test, whether the score may not
 * show what they know — and which 3 words the teacher should ask aloud. Pure, unit tested.
 *
 * These are GUESSES and are worded so: the app never says "cheated", never changes a score,
 * shows them to the class's teacher only. Every child is compared with THEMSELVES (words they
 * kept getting wrong, their scores at home), so a quick child is not suspected for being quick.
 * Too little data = no guess. The limits below are first estimates, to be tuned with what the
 * teacher records after asking ("thuộc" / "chưa thuộc").
 */
import { vocabKey } from './vocabRules.js'

export const ASK_LIMITS = {
  /** A glance at a notification is nothing: shorter absences are not counted. */
  awayMs: 3000,
  /** Left during a question, came back, right: this many questions. */
  awayThenRight: 2,
  awayTimes: 4,
  /** Tapping through. */
  rushMinAnswers: 5,
  rushMedianMs: 2000,
  rushMaxRight: 0.5,
  /** Always the same place in the list of options. */
  sameSpotMinAnswers: 6,
  sameSpotShare: 0.85,
  /** A word counts as "kept getting wrong" from this many answers, at most this share right. */
  hardMinAnswers: 4,
  hardMaxRight: 0.4,
  hardMinWords: 3,
  hardRightNow: 0.8,
  /** The same wrong spelling as a classmate, for this many words. */
  sameTypos: 2,
  homeMinTests: 2,
  homeGap: 3,
} as const

export interface AskQuestion {
  kind: string
  word: string
  meaning: string
  options: readonly string[]
  given: string | null
  correct: boolean
  msSpent: number
  /** ms since epoch */
  answeredAt: number | null
  /** The child's own answers on this word before the test. */
  pastRight: number
  pastWrong: number
}
export interface AskAttempt {
  studentId: string
  name: string
  questions: readonly AskQuestion[]
  /** Every time the child left the screen; `ms` null = not back yet. */
  aways: readonly { at: number; index: number; ms: number | null }[]
  devices: readonly string[]
  finished: boolean
  score: number | null
}
export interface AskInput {
  mine: AskAttempt
  /** The other attempts at the same test. */
  others: readonly AskAttempt[]
  /** Done in class with the projected code. */
  room: boolean
  /** Scores of this child's tests done at home. */
  homeScores: readonly number[]
}
export type SignalId = 'awayThenRight' | 'sharedDevice' | 'manyDevices' | 'rushed' | 'sameSpot' | 'hardNowRight' | 'sameTypos' | 'homeGap' | 'away'
/** `ask` = worth asking aloud; `note` = only said, can easily be innocent. */
export interface Signal { id: SignalId; level: 'ask' | 'note'; text: string; words: string[] }
export interface AskAgain { signals: Signal[]; ask: boolean; words: { word: string; meaning: string }[] }

const median = (xs: readonly number[]) => {
  const s = [...xs].sort((a, b) => a - b)
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2
}
const num = (n: number) => String(Math.round(n * 10) / 10).replace('.', ',')
const list = (xs: readonly string[]) => xs.slice(0, 4).join(', ') + (xs.length > 4 ? '…' : '')
const typoKey = (q: AskQuestion) => `${vocabKey(q.word)}|${vocabKey(q.given ?? '')}`
const isHard = (q: AskQuestion) => q.pastRight + q.pastWrong >= ASK_LIMITS.hardMinAnswers && q.pastRight / (q.pastRight + q.pastWrong) <= ASK_LIMITS.hardMaxRight
const typoOf = (a: AskAttempt) => new Set(a.questions.filter((q) => q.kind === 'typing' && q.given && !q.correct && vocabKey(q.given).length >= 3).map(typoKey))

/** Absences long enough to count. */
export const realAways = (a: Pick<AskAttempt, 'aways'>) => a.aways.filter((x) => x.ms != null && x.ms >= ASK_LIMITS.awayMs)

export function askAgain({ mine, others, room, homeScores }: AskInput): AskAgain {
  const L = ASK_LIMITS
  const signals: Signal[] = []
  const add = (id: SignalId, level: Signal['level'], text: string, words: string[] = []) => signals.push({ id, level, text, words })
  const answered = mine.questions.filter((q) => q.given != null)
  const right = answered.filter((q) => q.correct)
  const aways = realAways(mine)

  const lookedUp = mine.questions.filter((q, i) => q.correct && q.answeredAt != null && aways.some((x) => x.index === i && x.at + x.ms! <= q.answeredAt!))
  if (lookedUp.length >= L.awayThenRight) {
    add('awayThenRight', 'ask', `${lookedUp.length} câu: rời màn hình rồi quay lại trả lời đúng (${list(lookedUp.map((q) => q.word))})`, lookedUp.map((q) => q.word))
  }
  const same = others.filter((o) => o.devices.some((d) => mine.devices.includes(d)))
  if (same.length) add('sharedDevice', 'ask', `Làm cùng máy với ${list(same.map((o) => o.name))}`)
  if (mine.devices.length > 1) add('manyDevices', 'ask', `Bài được mở trên ${mine.devices.length} máy khác nhau`)

  if (answered.length >= L.rushMinAnswers && right.length / answered.length <= L.rushMaxRight) {
    const mid = median(answered.map((q) => q.msSpent))
    if (mid < L.rushMedianMs) add('rushed', 'ask', `Trả lời rất nhanh (khoảng ${num(mid / 1000)} giây/câu) và sai ${answered.length - right.length}/${answered.length} câu, có thể bấm cho xong`)
  }
  const picks = answered.filter((q) => q.options.length > 1)
  if (picks.length >= L.sameSpotMinAnswers && picks.filter((q) => q.correct).length / picks.length <= L.rushMaxRight) {
    const spots = picks.map((q) => q.options.indexOf(q.given!))
    const most = Math.max(...spots.map((s) => spots.filter((x) => x === s).length))
    if (most / picks.length >= L.sameSpotShare) add('sameSpot', 'ask', `${most}/${picks.length} câu chọn cùng một vị trí đáp án, có thể bấm cho xong`)
  }
  const hard = answered.filter(isHard)
  const hardRight = hard.filter((q) => q.correct)
  if (hard.length >= L.hardMinWords && hardRight.length / hard.length >= L.hardRightNow) {
    add('hardNowRight', 'ask', `Đúng ${hardRight.length}/${hard.length} từ mà trước giờ em hay sai (${list(hardRight.map((q) => q.word))}): có thể em vừa học kỹ, nên hỏi lại cho chắc`, hardRight.map((q) => q.word))
  }
  const typos = typoOf(mine)
  for (const o of others) {
    const shared = [...typoOf(o)].filter((k) => typos.has(k))
    if (shared.length < L.sameTypos) continue
    const words = mine.questions.filter((q) => q.given && shared.includes(typoKey(q)))
    add('sameTypos', 'ask', `Gõ sai giống hệt ${o.name} ở ${shared.length} từ (${list(words.map((q) => `${q.given}`))})`, words.map((q) => q.word))
  }
  if (room && mine.finished && mine.score != null && homeScores.length >= L.homeMinTests) {
    const home = homeScores.reduce((a, b) => a + b, 0) / homeScores.length
    if (home - mine.score >= L.homeGap) add('homeGap', 'ask', `Bài ở nhà trung bình ${num(home)} điểm, hôm nay trên lớp ${num(mine.score)} điểm`)
  }
  if (aways.length) {
    add('away', aways.length >= L.awayTimes ? 'ask' : 'note', `Rời màn hình ${aways.length} lần, tổng ${Math.round(aways.reduce((a, x) => a + x.ms!, 0) / 1000)} giây`)
  }

  const ask = signals.some((s) => s.level === 'ask')
  return { signals, ask, words: ask ? wordsToAsk(mine, signals.flatMap((s) => s.words)) : [] }
}

/**
 * 3 words to ask aloud: first the ones behind a guess, then answers given RIGHT on words the
 * child used to miss (that is what is in doubt), then any other right answer, then wrong ones.
 */
function wordsToAsk(a: AskAttempt, first: readonly string[]): { word: string; meaning: string }[] {
  const share = (q: AskQuestion) => (q.pastRight + q.pastWrong ? q.pastRight / (q.pastRight + q.pastWrong) : 0.5)
  const rank = (q: AskQuestion) => (first.includes(q.word) ? 0 : q.correct ? 1 + share(q) : 3)
  return a.questions.filter((q) => q.given != null).map((q, i) => ({ q, i })).sort((x, y) => rank(x.q) - rank(y.q) || x.i - y.i)
    .slice(0, 3).map(({ q }) => ({ word: q.word, meaning: q.meaning }))
}

/** While doing the test: the last answers came faster than anybody reads → a friendly word on the child's own screen. */
export const isRushing = (lastMs: readonly number[]) => lastMs.length >= 3 && lastMs.slice(-3).every((ms) => ms < 1500)
