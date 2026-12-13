import type { Request, Response } from 'express'
import { Types } from 'mongoose'
import { ClassModel } from '../models/Class.js'
import { User } from '../models/User.js'
import { VocabWord } from '../models/VocabWord.js'
import { PosSortLog } from '../models/PosSort.js'
import { clientAnsweredAt } from '../utils/evidenceRules.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { ok, created, badRequest, conflict, forbidden, notFound } from '../utils/response.js'
import { addDays, dayInZone } from '../utils/srsRules.js'
import {
  buildPosSortReport, gradeSort, isSortable, posBoxesOf, sortRound, wordsStillWrong,
} from '../utils/posSortRules.js'
import type { PosCode } from '../utils/dictionaryRules.js'
import type { AuthRequest } from '../middleware/auth.js'

const userOf = (req: Request) => (req as AuthRequest).user!
/** Examples of words left out of the exercise, shown to the teacher. */
const UNSORTABLE_EXAMPLES = 20

/**
 * GET /api/classes/:id/pos-sort-items?date= | ?mode=mistakes — one round for a student:
 * that lesson day's words, or the words they last sorted wrong. Words without a
 * part of speech that is a box of the class are left out (counted in `skipped`).
 */
export const posSortItems = asyncHandler(async (req: Request, res: Response) => {
  const studentId = userOf(req).id
  const cls = await ClassModel.findOne({ _id: req.params.id, studentIds: studentId }, 'posBoxes').lean()
  if (!cls) { forbidden(res, 'Em không ở trong lớp này.'); return }
  const boxes = posBoxesOf(cls)
  const { date, mode } = req.query as { date?: string; mode: 'day' | 'mistakes' }
  if (mode === 'day' && !date) { badRequest(res, 'Chưa chọn ngày học.'); return }

  const words = await VocabWord.find({
    classId: cls._id,
    $or: [{ scope: 'class' }, { scope: 'student', studentId }],
    ...(mode === 'day' ? { date } : {}),
  }, 'date word meaning ipaUS ipaUK pos createdAt').lean()
  const list = words.map((w) => ({ ...w, id: String(w._id) }))

  let round
  let skipped = 0
  if (mode === 'day') {
    round = sortRound(list, boxes, { kind: 'day', date: date! })
    skipped = list.filter((w) => !isSortable(w.pos, boxes)).length
  } else {
    const answers = await PosSortLog.find({ classId: cls._id, studentId }, 'wordId correct createdAt').lean()
    const wrongIds = wordsStillWrong(answers.map((a) => ({ wordId: String(a.wordId), correct: a.correct, at: a.createdAt.toISOString() })))
    round = sortRound(list, boxes, { kind: 'mistakes', wrongIds })
  }
  ok(res, {
    boxes,
    skipped,
    items: round.map((w) => ({ id: w.id, date: w.date, word: w.word, meaning: w.meaning, ipaUS: w.ipaUS ?? '', ipaUK: w.ipaUK ?? '', pos: w.pos ?? [] })),
  })
})

/**
 * POST /api/pos-sort-answers { answerId, wordId, chosen, msSpent } — one answer, graded
 * HERE against the word and the class boxes as they are now. The same answerId sent
 * again returns the first result (no double counting).
 */
export const createPosSortAnswer = asyncHandler(async (req: Request, res: Response) => {
  const studentId = userOf(req).id
  const { answerId, wordId, chosen, msSpent } = req.body as { answerId: string; wordId: string; chosen: PosCode; msSpent: number }

  const existing = await PosSortLog.findOne({ studentId, answerId }, 'correct expected').lean()
  if (existing) { ok(res, { correct: existing.correct, expected: existing.expected }); return }

  const word = await VocabWord.findById(wordId, 'classId scope studentId date word pos').lean()
  if (!word) { notFound(res, 'Từ này không còn (có thể cô đã xóa).'); return }
  const visible = word.scope === 'class' || String(word.studentId) === studentId
  const cls = await ClassModel.findOne({ _id: word.classId, studentIds: studentId }, 'posBoxes').lean()
  if (!visible || !cls) { forbidden(res, 'Em không làm được bài với từ này.'); return }

  const { correct, expected } = gradeSort(word.pos, posBoxesOf(cls), chosen)
  if (!expected.length) { conflict(res, 'Từ này không còn trong bài xếp loại từ.', 'NOT_SORTABLE'); return }
  try {
    await PosSortLog.create({
      answerId, studentId, classId: word.classId, wordId, word: word.word, lessonDate: word.date,
      day: dayInZone(new Date()), chosen, expected, correct, msSpent,
      answeredAt: clientAnsweredAt((req.body as { answeredAt?: number }).answeredAt, Date.now()),
    })
  } catch (err) {
    // The same answer arriving twice at once: the first one won — report its result.
    if ((err as { code?: number })?.code !== 11000) throw err
    const first = await PosSortLog.findOne({ studentId, answerId }, 'correct expected').lean()
    ok(res, { correct: first!.correct, expected: first!.expected })
    return
  }
  created(res, { correct, expected })
})

/**
 * GET /api/classes/:id/pos-sort-report?days=7|14|30 — the class's teacher only. Numbers
 * from buildPosSortReport (utils/posSortRules.ts, tested); plus which class words are
 * left out of the exercise (no part of speech among the boxes).
 */
export const posSortReport = asyncHandler(async (req: Request, res: Response) => {
  const cls = await ClassModel.findById(req.params.id, 'teacherId studentIds posBoxes').lean()
  if (!cls) { notFound(res, 'Không tìm thấy lớp.'); return }
  if (String(cls.teacherId) !== userOf(req).id) { forbidden(res, 'Đây không phải lớp của bạn.'); return }

  const rangeDays = Number(req.query.days ?? 14)
  const today = dayInZone(new Date())
  const from = addDays(today, -(rangeDays - 1))
  const boxes = posBoxesOf(cls)
  const classId = new Types.ObjectId(String(cls._id))

  const [students, answers, classWords] = await Promise.all([
    User.find({ _id: { $in: cls.studentIds } }, 'name username').sort({ name: 1 }).lean(),
    PosSortLog.find({ classId, studentId: { $in: cls.studentIds }, day: { $gte: from } },
      'studentId wordId word chosen expected correct day createdAt').lean(),
    VocabWord.find({ classId, scope: 'class' }, 'word pos date').sort({ date: -1, createdAt: 1 }).lean(),
  ])
  const unsortable = classWords.filter((w) => !isSortable(w.pos, boxes))

  ok(res, {
    ...buildPosSortReport({
      today, from, rangeDays, boxes,
      students: students.map((s) => ({ id: String(s._id), name: s.name, username: s.username ?? '' })),
      answers: answers.map((a) => ({
        studentId: String(a.studentId), wordId: String(a.wordId), word: a.word, chosen: a.chosen, expected: a.expected,
        correct: a.correct, day: a.day, at: a.createdAt.toISOString(),
      })),
    }),
    unsortable: { count: unsortable.length, examples: unsortable.slice(0, UNSORTABLE_EXAMPLES).map((w) => w.word) },
  })
})
