import type { Request, Response } from 'express'
import { Types } from 'mongoose'
import { ClassModel } from '../models/Class.js'
import { VocabWord } from '../models/VocabWord.js'
import { ReviewLog, WordProgress, type ReviewMode } from '../models/Study.js'
import { cleanGiven, clientAnsweredAt } from '../utils/evidenceRules.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { ok, created, forbidden, notFound } from '../utils/response.js'
import {
  buildQueue, dayInZone, nextProgress, statusOf, summarize, type Progress,
} from '../utils/srsRules.js'
import type { AuthRequest } from '../middleware/auth.js'
import { grantRewards } from './boxController.js'
import { WordGroup } from '../models/WordGroup.js'
import { imageUrlOf } from '../utils/imageSign.js'

const studentOf = (req: Request) => (req as AuthRequest).user!.id

async function inClass(classId: string, studentId: string): Promise<boolean> {
  return !!(await ClassModel.exists({ _id: classId, studentIds: studentId }))
}

/** Words a student studies in a class: the class lists + their own notebook. */
async function studyWords(classId: string, studentId: string) {
  return VocabWord.find({
    classId,
    $or: [{ scope: 'class' }, { scope: 'student', studentId }],
  }, 'date scope kind word meaning example ipaUS ipaUK pos emoji imageId createdAt').lean()
}

async function progressMap(studentId: string, wordIds: unknown[]): Promise<Map<string, Progress>> {
  const rows = await WordProgress.find({ studentId, wordId: { $in: wordIds } }).lean()
  return new Map(rows.map((r) => [String(r.wordId), {
    box: r.box, dueDate: r.dueDate, reviews: r.reviews, correct: r.correct, wrong: r.wrong, lastReviewDate: r.lastReviewDate,
  }]))
}

/** GET /api/classes/:id/study-items?date= | ?groupId= | ?mode=difficult — a study session (one lesson
 *  day, one of the student's own groups, the student's difficult words, or today's review). */
export const studyItems = asyncHandler(async (req: Request, res: Response) => {
  const studentId = studentOf(req)
  const classId = req.params.id
  if (!(await inClass(classId, studentId))) { forbidden(res, 'Em không ở trong lớp này.'); return }
  const today = dayInZone(new Date())
  const date = req.query.date as string | undefined
  const groupId = req.query.groupId as string | undefined
  const difficult = req.query.mode === 'difficult'
  const group = groupId ? await WordGroup.findOne({ _id: groupId, classId, studentId }, 'wordIds name emoji').lean() : null
  if (groupId && !group) { notFound(res, 'Không tìm thấy nhóm từ này.'); return }

  const words = await studyWords(classId, studentId)
  const progress = await progressMap(studentId, words.map((w) => w._id))
  const queueInput = words.map((w) => ({ ...w, id: String(w._id), createdAt: w.createdAt }))
  const queue = buildQueue(queueInput, progress, today,
    group ? { kind: 'words', ids: group.wordIds.map(String) } : difficult ? { kind: 'difficult' } : date ? { kind: 'day', date } : { kind: 'review' })

  ok(res, {
    today,
    mode: group ? 'group' : difficult ? 'difficult' : date ? 'day' : 'review',
    ...(group ? { group: { id: String(group._id), name: group.name, emoji: group.emoji } } : {}),
    items: queue.map((w) => ({
      id: w.id, date: w.date, scope: w.scope, kind: w.kind, word: w.word, meaning: w.meaning, example: w.example, ipaUS: w.ipaUS ?? '', ipaUK: w.ipaUK ?? '', pos: w.pos ?? [],
      emoji: w.emoji ?? '', imageUrl: imageUrlOf(w.imageId),
      progress: progress.get(w.id) ?? null,
    })),
    // Wrong options for multiple-choice questions: other words that have a meaning.
    pool: words.filter((w) => w.meaning).slice(0, 400).map((w) => ({ id: String(w._id), word: w.word, meaning: w.meaning, emoji: w.emoji ?? '' })),
  })
})

/** GET /api/classes/:id/my-progress — counts for the class page and home. */
export const myProgress = asyncHandler(async (req: Request, res: Response) => {
  const studentId = studentOf(req)
  const classId = req.params.id
  if (!(await inClass(classId, studentId))) { forbidden(res, 'Em không ở trong lớp này.'); return }
  const today = dayInZone(new Date())
  const words = await studyWords(classId, studentId)
  const progress = await progressMap(studentId, words.map((w) => w._id))
  const byDate = new Map<string, { date: string; total: number; mastered: number; learning: number }>()
  for (const w of words) {
    const d = byDate.get(w.date) ?? { date: w.date, total: 0, mastered: 0, learning: 0 }
    d.total += 1
    const s = statusOf(progress.get(String(w._id)))
    if (s === 'mastered') d.mastered += 1
    if (s === 'learning') d.learning += 1
    byDate.set(w.date, d)
  }
  ok(res, {
    today,
    summary: summarize(words.map((w) => String(w._id)), progress, today),
    byDate: [...byDate.values()].sort((a, b) => b.date.localeCompare(a.date)),
    words: [...progress.entries()].map(([wordId, p]) => ({ wordId, status: statusOf(p), box: p.box, dueDate: p.dueDate })),
  })
})

/**
 * Apply one answer with an optimistic check, so two answers sent at once cannot
 * overwrite each other. Every lost round means ANOTHER answer was saved, so N
 * answers racing need at most N tries — the cap must sit well above any real
 * burst (it was 3: five simultaneous answers failed the last one, caught by the
 * pre-push gate 03/12). A short random pause spreads the retries apart.
 */
const MAX_ANSWER_TRIES = 25
async function applyAnswer(studentId: string, wordId: string, classId: string, correct: boolean, today: string, attempt = 0): Promise<Progress> {
  const prev = await WordProgress.findOne({ studentId, wordId }).lean()
  const next = nextProgress(prev ? { box: prev.box, dueDate: prev.dueDate, reviews: prev.reviews, correct: prev.correct, wrong: prev.wrong, lastReviewDate: prev.lastReviewDate } : null, correct, today)
  try {
    if (prev) {
      const updated = await WordProgress.findOneAndUpdate({ _id: prev._id, reviews: prev.reviews }, { $set: next })
      if (updated) return next
    } else {
      await WordProgress.create({ studentId, wordId, classId, ...next })
      return next
    }
  } catch (err) {
    if ((err as { code?: number })?.code !== 11000) throw err
  }
  if (attempt + 1 >= MAX_ANSWER_TRIES) throw new Error('Could not save the answer after several tries.')
  await new Promise((r) => setTimeout(r, 2 + Math.random() * 15))
  return applyAnswer(studentId, wordId, classId, correct, today, attempt + 1)
}

/** POST /api/reviews — one answer. The server decides the new box/due date. */
export const createReview = asyncHandler(async (req: Request, res: Response) => {
  const studentId = studentOf(req)
  const { answerId, wordId, mode, correct, msSpent, given, answeredAt } = req.body as {
    answerId: string; wordId: string; mode: ReviewMode; correct: boolean; msSpent: number; given?: string; answeredAt?: number
  }
  const word = await VocabWord.findById(wordId, 'classId scope studentId date word meaning').lean()
  if (!word) { notFound(res, 'Từ này không còn (có thể cô đã xóa).'); return }
  const visible = word.scope === 'class' || String(word.studentId) === studentId
  if (!visible || !(await inClass(String(word.classId), studentId))) { forbidden(res, 'Em không học được từ này.'); return }

  const today = dayInZone(new Date())
  // Claim the answerId FIRST (unique index): of two copies of the same answer arriving
  // together, exactly one gets here; the other is reported as a duplicate below.
  let log
  try {
    log = await ReviewLog.create({
      answerId, studentId, classId: word.classId, wordId: new Types.ObjectId(wordId), lessonDate: word.date, day: today,
      mode, correct, msSpent: Math.min(Math.max(0, Math.round(msSpent)), 10 * 60 * 1000), boxAfter: -1,
      // Evidence (evidenceRules.ts): the word as answered, what was typed / picked, and when.
      word: word.word, meaning: word.meaning ?? '', given: cleanGiven(given), answeredAt: clientAnsweredAt(answeredAt, Date.now()),
    })
  } catch (err) {
    if ((err as { code?: number })?.code !== 11000) throw err
    // Same answer sent again (response lost, client retried): report the current state, apply nothing.
    const current = await WordProgress.findOne({ studentId, wordId }).lean()
    const progress = current ? { box: current.box, dueDate: current.dueDate, reviews: current.reviews, correct: current.correct, wrong: current.wrong, lastReviewDate: current.lastReviewDate } : null
    ok(res, { wordId, progress, status: statusOf(progress), duplicate: true })
    return
  }
  let progress: Progress
  try {
    progress = await applyAnswer(studentId, wordId, String(word.classId), correct, today)
  } catch (err) {
    // Release the answerId so the client's retry is applied instead of being called a duplicate.
    await ReviewLog.deleteOne({ _id: log._id })
    throw err
  }
  await ReviewLog.updateOne({ _id: log._id }, { $set: { boxAfter: progress.box } })
  // A failed reward check must not lose the answer: it is already saved; the next answer re-checks.
  const earned = await grantRewards(studentId, String(word.classId), word.date, today).catch((err) => {
    console.error('[rewards]', err)
    return []
  })
  created(res, { wordId, progress, status: statusOf(progress), earned })
})
