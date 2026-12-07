import type { Request, Response } from 'express'
import { Types } from 'mongoose'
import { VocabWord } from '../models/VocabWord.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { forbidden, notFound, ok } from '../utils/response.js'
import { fillEmptyDetails } from '../utils/dictionaryRules.js'
import { lookupWord } from '../services/dictionary.js'
import { actorFor } from './vocabController.js'

/** GET /api/dictionary-entries?words=apple&words=ice cream — for the add-words preview. */
export const lookupEntries = asyncHandler(async (req: Request, res: Response) => {
  const words = (req.query as unknown as { words: string[] }).words
  ok(res, words.map((word) => ({ word, ...lookupWord(word) })))
})

/**
 * POST /api/classes/:id/dictionary-fills { date? } — fill EMPTY pronunciation / part of
 * speech of words already saved (e.g. entered before this feature). Teacher: every word
 * of the class; student: words they wrote in their own notebook (a word the teacher put
 * there stays the teacher's). A field filled meanwhile by someone else is not touched:
 * each update re-checks that the field is still empty.
 */
export const fillClassWords = asyncHandler(async (req: Request, res: Response) => {
  const ctx = await actorFor(req, req.params.id)
  if (!ctx) { notFound(res, 'Không tìm thấy lớp.'); return }
  const { actor } = ctx
  if (actor.role === 'teacher' ? !actor.teachesClass : !actor.inClass) { forbidden(res, 'Bạn không ở trong lớp này.'); return }

  const { date } = req.body as { date?: string }
  const me = new Types.ObjectId(actor.userId)
  const filter = {
    classId: new Types.ObjectId(req.params.id),
    ...(date ? { date } : {}),
    ...(actor.role === 'student' ? { scope: 'student', studentId: me, createdBy: me } : {}),
    $or: [{ ipaUS: { $in: ['', null] } }, { ipaUK: { $in: ['', null] } }, { pos: { $size: 0 } }, { pos: { $exists: false } }],
  }
  const words = await VocabWord.find(filter, 'word ipaUS ipaUK pos').lean()

  const empty = { $in: ['', null] }
  const ops = []
  let filledWords = 0
  for (const w of words) {
    const set = fillEmptyDetails(w, lookupWord(w.word))
    if (!Object.keys(set).length) continue
    filledWords++
    if (set.ipaUS) ops.push({ updateOne: { filter: { _id: w._id, ipaUS: empty }, update: { $set: { ipaUS: set.ipaUS } } } })
    if (set.ipaUK) ops.push({ updateOne: { filter: { _id: w._id, ipaUK: empty }, update: { $set: { ipaUK: set.ipaUK } } } })
    if (set.pos) {
      ops.push({ updateOne: { filter: { _id: w._id, $or: [{ pos: { $size: 0 } }, { pos: { $exists: false } }] }, update: { $set: { pos: set.pos } } } })
    }
  }
  if (ops.length) await VocabWord.bulkWrite(ops, { ordered: false })
  ok(res, { checked: words.length, filled: filledWords, notFound: words.length - filledWords })
})
