/**
 * "⏱️ Bài kiểm tra" (đợt 13 bước 3): the teacher sets a timed test on the words of chosen
 * lesson days; each student gets ONE attempt. Pure, unit tested (testRules.test.ts);
 * shared with the client: no package imports.
 *
 * - The paper is made by the SERVER when the student starts (its own order and options),
 *   kept in the attempt, and graded there: the device never sees which option is right.
 * - The clock is the server's: deadline = start + time limit, never after the test closes.
 *   Leaving and coming back continues the same attempt; once the deadline passes, the
 *   unanswered questions count as wrong.
 * - Score out of 10. Tests move no Leitner box and give no ⭐ (owner's choice, 13/12).
 * - The student sees the score at once; which answers were wrong only once the test has
 *   closed (so answers are not passed round while classmates are still doing it).
 */
import { isTypedCorrect, vocabKey } from './vocabRules.js'

export const TEST_LIMITS = {
  title: 80,
  questionsMin: 3,
  questionsMax: 50,
  minutesMin: 3,
  minutesMax: 90,
  /** Longest the test stays open. */
  windowMaxDays: 30,
  /** Lesson days one test may cover. */
  datesMax: 31,
  /** What a student typed/picked is kept (as evidence) up to this length. */
  givenMax: 120,
} as const

/** An answer sent just as time ran out still counts (network delay). */
export const ANSWER_GRACE_MS = 5000
/** Choosing needs the right option + 3 others with a different word AND meaning. */
export const TEST_OPTION_COUNT = 4

export const TEST_KINDS = ['wordToMeaning', 'meaningToWord', 'typing'] as const
export type TestKind = (typeof TEST_KINDS)[number]
export const TEST_KIND_LABEL: Record<TestKind, string> = {
  wordToMeaning: 'Chọn nghĩa của từ',
  meaningToWord: 'Chọn từ theo nghĩa',
  typing: 'Gõ từ theo nghĩa',
}
export const isTestKind = (k: string): k is TestKind => (TEST_KINDS as readonly string[]).includes(k)

export const meaningKey = (m: string) => m.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase()

export interface PaperWord { id: string; word: string; meaning: string }

/** Words a test can ask: a meaning to show or pick, one per spelling (the first kept). */
export function eligibleWords(words: readonly PaperWord[]): PaperWord[] {
  const seen = new Set<string>()
  const out: PaperWord[] = []
  for (const w of words) {
    if (!w.word.trim() || !w.meaning.trim()) continue
    const k = vocabKey(w.word)
    if (seen.has(k)) continue
    seen.add(k)
    out.push(w)
  }
  return out
}

/** How many different meanings there are — choosing needs at least TEST_OPTION_COUNT. */
const distinctMeanings = (words: readonly PaperWord[]) => new Set(words.map((w) => meaningKey(w.meaning))).size

export interface TestSettings {
  title: string
  questionCount: number
  minutes: number
  kinds: readonly string[]
  /** ms since epoch */
  opensAt: number
  closesAt: number
  dates: readonly string[]
}

/** Why these settings cannot be saved (null = fine). `wordCount` = eligible words of the chosen days. */
export function testSettingsProblem(s: TestSettings, wordCount: number, distinctMeaningCount: number, now: number, creating = true): string | null {
  if (!s.title.trim()) return 'Đặt tên cho bài kiểm tra.'
  if (s.title.trim().length > TEST_LIMITS.title) return `Tên tối đa ${TEST_LIMITS.title} ký tự.`
  if (s.dates.length > TEST_LIMITS.datesMax) return `Chọn tối đa ${TEST_LIMITS.datesMax} buổi.`
  if (!s.kinds.length || !s.kinds.every(isTestKind)) return 'Chọn ít nhất 1 kiểu câu hỏi.'
  if (!Number.isInteger(s.questionCount) || s.questionCount < TEST_LIMITS.questionsMin || s.questionCount > TEST_LIMITS.questionsMax) {
    return `Số câu từ ${TEST_LIMITS.questionsMin} đến ${TEST_LIMITS.questionsMax}.`
  }
  if (wordCount < s.questionCount) return `Các buổi đã chọn chỉ có ${wordCount} từ có nghĩa — chọn thêm buổi hoặc bớt số câu (tối đa ${wordCount}).`
  if (!s.kinds.includes('typing') && distinctMeaningCount < TEST_OPTION_COUNT) {
    return `Câu chọn đáp án cần ít nhất ${TEST_OPTION_COUNT} từ khác nghĩa nhau — thêm kiểu "Gõ từ" hoặc chọn thêm buổi.`
  }
  if (!Number.isInteger(s.minutes) || s.minutes < TEST_LIMITS.minutesMin || s.minutes > TEST_LIMITS.minutesMax) {
    return `Thời gian làm bài từ ${TEST_LIMITS.minutesMin} đến ${TEST_LIMITS.minutesMax} phút.`
  }
  if (!Number.isFinite(s.opensAt) || !Number.isFinite(s.closesAt)) return 'Chọn giờ mở và giờ đóng bài.'
  if (s.closesAt <= s.opensAt) return 'Giờ đóng phải sau giờ mở.'
  if (s.closesAt - s.opensAt < s.minutes * 60_000) return `Bài phải mở ít nhất ${s.minutes} phút (bằng thời gian làm bài).`
  if (s.closesAt - s.opensAt > TEST_LIMITS.windowMaxDays * 86_400_000) return `Bài mở tối đa ${TEST_LIMITS.windowMaxDays} ngày.`
  if (creating && s.closesAt <= now) return 'Giờ đóng đã qua — chọn giờ sau bây giờ.'
  return null
}
export const settingsWordCounts = (words: readonly PaperWord[]) => {
  const e = eligibleWords(words)
  return { wordCount: e.length, distinctMeaningCount: distinctMeanings(e) }
}

export type Rng = () => number
function shuffle<T>(items: readonly T[], rng: Rng): T[] {
  const a = [...items]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

export interface TestQuestion {
  wordId: string
  /** The word and meaning AS THEY WERE when the paper was made (evidence). */
  word: string
  meaning: string
  kind: TestKind
  /** 4 options for the choosing kinds, [] for typing. */
  options: string[]
}

/** Wrong options for a word: other words with a different spelling AND a different meaning. */
function distractors(w: PaperWord, pool: readonly PaperWord[], rng: Rng): PaperWord[] {
  const words = new Set([vocabKey(w.word)])
  const meanings = new Set([meaningKey(w.meaning)])
  const out: PaperWord[] = []
  for (const p of shuffle(pool, rng)) {
    const wk = vocabKey(p.word)
    const mk = meaningKey(p.meaning)
    if (words.has(wk) || meanings.has(mk)) continue
    words.add(wk)
    meanings.add(mk)
    out.push(p)
    if (out.length === TEST_OPTION_COUNT - 1) break
  }
  return out
}

/**
 * One student's paper: `count` different words in a random order, the kinds spread evenly
 * (a choosing kind that cannot get 3 wrong options becomes typing when allowed, otherwise
 * another choosing kind that can).
 */
export function buildPaper(words: readonly PaperWord[], count: number, kinds: readonly TestKind[], rng: Rng): TestQuestion[] {
  const pool = eligibleWords(words)
  const picked = shuffle(pool, rng).slice(0, count)
  const order = shuffle(kinds, rng)
  return picked.map((w, i) => {
    const wanted = order[i % order.length]
    const wrong = distractors(w, pool, rng)
    const canChoose = wrong.length === TEST_OPTION_COUNT - 1
    const kind: TestKind = wanted !== 'typing' && !canChoose ? (kinds.includes('typing') ? 'typing' : wanted) : wanted
    if (kind === 'typing') return { wordId: w.id, word: w.word, meaning: w.meaning, kind, options: [] }
    const options = shuffle([w, ...wrong], rng).map((o) => (kind === 'wordToMeaning' ? o.meaning : o.word))
    return { wordId: w.id, word: w.word, meaning: w.meaning, kind, options }
  })
}

/** What the device sees of a question: the prompt and options, never the answer. */
export function publicQuestion(q: Pick<TestQuestion, 'kind' | 'word' | 'meaning' | 'options'>): { kind: TestKind; prompt: string; options: string[] } {
  return { kind: q.kind, prompt: q.kind === 'wordToMeaning' ? q.word : q.meaning, options: q.options }
}

/** The right answer, shown once results are visible. */
export const rightAnswerOf = (q: Pick<TestQuestion, 'kind' | 'word' | 'meaning'>) => (q.kind === 'wordToMeaning' ? q.meaning : q.word)

export function isTestAnswerRight(q: Pick<TestQuestion, 'kind' | 'word' | 'meaning'>, given: string): boolean {
  if (q.kind === 'wordToMeaning') return !!given.trim() && meaningKey(given) === meaningKey(q.meaning)
  if (q.kind === 'meaningToWord') return !!given.trim() && vocabKey(given) === vocabKey(q.word)
  return isTypedCorrect(given, q.word)
}
export const cleanTestGiven = (g: string) => g.replace(/\s+/g, ' ').trim().slice(0, TEST_LIMITS.givenMax)

/** Out of 10, one decimal. */
export const testScore = (correct: number, total: number) => (total > 0 ? Math.round((correct / total) * 100) / 10 : 0)

export type TestWindowState = 'notOpen' | 'open' | 'closed'
export function testWindowState(t: { opensAt: number; closesAt: number }, now: number): TestWindowState {
  return now < t.opensAt ? 'notOpen' : now >= t.closesAt ? 'closed' : 'open'
}

/** The attempt ends at the time limit, or when the test closes if that comes first. */
export const attemptDeadline = (startedAt: number, minutes: number, closesAt: number) => Math.min(startedAt + minutes * 60_000, closesAt)

/** Finished = handed in, or the deadline passed. Returns when (null = still running). */
export function attemptFinishedAt(a: { finishedAt: number | null; deadline: number }, now: number): number | null {
  return a.finishedAt ?? (now >= a.deadline ? a.deadline : null)
}

/** Why this answer cannot be saved (null = save it). */
export function answerProblem(a: { finishedAt: number | null; deadline: number; answered: readonly boolean[] }, index: number, now: number): string | null {
  if (a.finishedAt != null) return 'Em đã nộp bài này rồi.'
  if (now > a.deadline + ANSWER_GRACE_MS) return 'Đã hết giờ làm bài.'
  if (!Number.isInteger(index) || index < 0 || index >= a.answered.length) return 'Không có câu này.'
  if (a.answered[index]) return 'Câu này em đã trả lời rồi.'
  return null
}

/** Which answers were right: shown to the student only after the test closed. */
export const resultsVisibleToStudent = (t: { closesAt: number }, now: number) => now >= t.closesAt

/** Settings (words, time, number of questions) change only before anybody started. */
export const testEditProblem = (attempts: number) => (attempts > 0 ? 'Đã có em bắt đầu làm — chỉ đổi được tên, giờ đóng hoặc đóng bài sớm.' : null)
/** Deleting would lose students' work: only a test nobody started can go. */
export const testDeleteProblem = (attempts: number) => (attempts > 0 ? 'Đã có em làm bài này — không xóa được (để giữ bằng chứng). Có thể đóng bài sớm.' : null)

export type AttemptStatus = 'notStarted' | 'running' | 'finished' | 'timedOut'
export function attemptStatus(a: { finishedAt: number | null; deadline: number; handedIn: boolean } | null, now: number): AttemptStatus {
  if (!a) return 'notStarted'
  if (a.handedIn) return 'finished'
  return attemptFinishedAt(a, now) != null ? 'timedOut' : 'running'
}
export const ATTEMPT_STATUS_LABEL: Record<AttemptStatus, string> = {
  notStarted: 'Chưa làm',
  running: 'Đang làm',
  finished: 'Đã nộp',
  timedOut: 'Hết giờ (tự nộp)',
}
