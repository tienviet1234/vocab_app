import type { Request, Response } from 'express'
import { Types } from 'mongoose'
import { ClassModel } from '../models/Class.js'
import { VocabWord } from '../models/VocabWord.js'
import { WordProgress } from '../models/Study.js'
import { SpeedRound } from '../models/SpeedRound.js'
import { clientAnsweredAt } from '../utils/evidenceRules.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { ok, created, forbidden } from '../utils/response.js'
import { dayInZone } from '../utils/srsRules.js'
import { gradeSpeedRound, SPEED_ROUND, type SpeedAnswerIn, type SpeedWord } from '../utils/speedRules.js'
import type { AuthRequest } from '../middleware/auth.js'

const studentOf = (req: Request) => (req as AuthRequest).user!.id

async function inClass(classId: string, studentId: string): Promise<boolean> {
  return !!(await ClassModel.exists({ _id: classId, studentIds: studentId }))
}

/** Words of the class this student can see: the class lists + their own notebook. */
const visibleWords = (classId: string, studentId: string) => ({ classId, $or: [{ scope: 'class' }, { scope: 'student', studentId }] })

async function bestOf(studentId: string, classId: string): Promise<number> {
  const top = await SpeedRound.findOne({ studentId, classId }, 'correct').sort({ correct: -1 }).lean()
  return top?.correct ?? 0
}

/**
 * GET /api/classes/:id/speed-review — words for one round: words the student has
 * studied (box ≥ 1) that have a meaning; wrong options from every class word.
 */
export const speedReview = asyncHandler(async (req: Request, res: Response) => {
  const studentId = studentOf(req)
  const classId = req.params.id
  if (!(await inClass(classId, studentId))) { forbidden(res, 'Em không ở trong lớp này.'); return }

  const words = await VocabWord.find(visibleWords(classId, studentId), 'word meaning ipaUS ipaUK pos').lean()
  const studied = new Set((await WordProgress.find(
    { studentId, wordId: { $in: words.map((w) => w._id) }, box: { $gte: 1 } }, 'wordId',
  ).lean()).map((p) => String(p.wordId)))
  const withMeaning = words.filter((w) => w.meaning?.trim())
  const [best, rounds] = await Promise.all([bestOf(studentId, classId), SpeedRound.countDocuments({ studentId, classId })])

  ok(res, {
    seconds: SPEED_ROUND.seconds,
    minWords: SPEED_ROUND.minWords,
    best,
    rounds,
    items: withMeaning.filter((w) => studied.has(String(w._id))).slice(0, SPEED_ROUND.itemsMax)
      .map((w) => ({ id: String(w._id), word: w.word, meaning: w.meaning, ipaUS: w.ipaUS ?? '', ipaUK: w.ipaUK ?? '', pos: w.pos ?? [] })),
    pool: withMeaning.slice(0, 400).map((w) => ({ id: String(w._id), word: w.word, meaning: w.meaning })),
  })
})

/**
 * POST /api/speed-rounds { answerId (= round id), classId, answers[], msPlayed } — the
 * server grades every answer again (utils/speedRules.ts). The same round sent twice
 * gives back the first result.
 */
export const createSpeedRound = asyncHandler(async (req: Request, res: Response) => {
  const studentId = studentOf(req)
  const { answerId, classId, answers, msPlayed, playedAt } = req.body as { answerId: string; classId: string; answers: SpeedAnswerIn[]; msPlayed: number; playedAt?: number }
  const sameRound = async () => {
    const r = await SpeedRound.findOne({ studentId, roundId: answerId }).lean()
    return r && { correct: r.correct, answered: r.answered, newBest: r.newBest, best: await bestOf(studentId, String(r.classId)), duplicate: true }
  }
  const again = await sameRound()
  if (again) { ok(res, again); return }
  if (!(await inClass(classId, studentId))) { forbidden(res, 'Em không ở trong lớp này.'); return }

  const ids = [...new Set(answers.map((a) => a.wordId))].filter((id) => Types.ObjectId.isValid(id))
  const found = await VocabWord.find({ _id: { $in: ids }, ...visibleWords(classId, studentId) }, 'word meaning').lean()
  const words = new Map<string, SpeedWord>(found.map((w) => [String(w._id), { id: String(w._id), word: w.word, meaning: w.meaning ?? '' }]))
  const { answered, correct, items } = gradeSpeedRound(answers, words)
  const previousBest = await bestOf(studentId, classId)
  const newBest = correct > previousBest

  try {
    await SpeedRound.create({
      roundId: answerId, studentId, classId, day: dayInZone(new Date()), answered, correct,
      msPlayed: Math.min(Math.max(0, Math.round(msPlayed)), 10 * 60 * 1000), newBest,
      items, playedAt: clientAnsweredAt(playedAt, Date.now()),
    })
  } catch (err) {
    if ((err as { code?: number })?.code !== 11000) throw err
    // The same round arrived twice at once: the first one saved wins.
    ok(res, await sameRound())
    return
  }
  created(res, { correct, answered, newBest, best: Math.max(previousBest, correct) })
})
