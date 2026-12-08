import type { Request, Response } from 'express'
import { Types } from 'mongoose'
import { VocabWord } from '../models/VocabWord.js'
import { WordImage } from '../models/WordImage.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { badRequest, conflict, forbidden, notFound, ok } from '../utils/response.js'
import { IMAGE_PER_CLASS_MAX, imageProblem, sniffImageType, suggestEmoji } from '../utils/imageRules.js'
import { isValidImageSignature } from '../utils/imageSign.js'
import { actorFor, view } from './vocabController.js'

const NOT_TEACHER = 'Chỉ cô/thầy của lớp gắn hình cho từ.'

/** The word, if the caller is the teacher of its class (pictures are the teacher's only). */
async function loadForPicture(req: Request, res: Response) {
  const doc = await VocabWord.findById(req.params.id, 'classId imageId').lean()
  if (!doc) { notFound(res, 'Không tìm thấy từ này (có thể đã bị xóa).'); return null }
  const ctx = await actorFor(req, String(doc.classId))
  if (!ctx || ctx.actor.role !== 'teacher' || !ctx.actor.teachesClass) { forbidden(res, NOT_TEACHER); return null }
  return { doc, userId: ctx.actor.userId }
}

/** PUT /api/vocab-words/:id/image { data: base64 } — set or replace the word's picture. */
export const setWordImage = asyncHandler(async (req: Request, res: Response) => {
  const loaded = await loadForPicture(req, res)
  if (!loaded) return
  const { doc, userId } = loaded
  const bytes = Buffer.from((req.body as { data: string }).data, 'base64')
  const problem = imageProblem(bytes)
  if (problem) { badRequest(res, problem); return }

  // A replacement does not count against the class limit (the old picture goes).
  const inClass = await WordImage.countDocuments({ classId: doc.classId })
  if (inClass - (doc.imageId ? 1 : 0) >= IMAGE_PER_CLASS_MAX) {
    conflict(res, `Lớp đã có ${IMAGE_PER_CLASS_MAX} ảnh — gỡ bớt ảnh cũ hoặc dùng emoji.`, 'IMAGE_LIMIT')
    return
  }

  const image = await WordImage.create({
    classId: doc.classId, wordId: doc._id, mime: sniffImageType(bytes)!, data: bytes, size: bytes.length, createdBy: userId,
  })
  // Swap in one write; the picture it replaced (whoever set it, even at the same moment) is removed.
  const before = await VocabWord.findOneAndUpdate({ _id: doc._id }, { $set: { imageId: image._id } }, { new: false }).lean()
  if (!before) {
    await WordImage.deleteOne({ _id: image._id })
    notFound(res, 'Từ này vừa bị xóa.')
    return
  }
  if (before.imageId) await WordImage.deleteOne({ _id: before.imageId })
  ok(res, view({ ...before, imageId: image._id }))
})

/** DELETE /api/vocab-words/:id/image */
export const removeWordImage = asyncHandler(async (req: Request, res: Response) => {
  const loaded = await loadForPicture(req, res)
  if (!loaded) return
  const before = await VocabWord.findOneAndUpdate({ _id: loaded.doc._id }, { $unset: { imageId: 1 } }, { new: false }).lean()
  if (!before) { notFound(res, 'Từ này vừa bị xóa.'); return }
  if (before.imageId) await WordImage.deleteOne({ _id: before.imageId })
  ok(res, view({ ...before, imageId: undefined }))
})

/**
 * GET /api/word-images/:id?s= — the picture itself, for an <img>. No login header (an
 * <img> cannot send one): the signed address (utils/imageSign.ts) is the permission.
 * A wrong signature looks exactly like a missing picture.
 */
export const getWordImage = asyncHandler(async (req: Request, res: Response) => {
  if (!isValidImageSignature(req.params.id, (req.query as { s?: string }).s)) { notFound(res, 'Không tìm thấy ảnh.'); return }
  const image = await WordImage.findById(req.params.id, 'mime data').lean()
  if (!image) { notFound(res, 'Không tìm thấy ảnh.'); return }
  // lean() gives the driver's Binary (its bytes in `.buffer`), not a Node Buffer.
  const raw = image.data as unknown
  const data = Buffer.isBuffer(raw) ? raw : Buffer.from((raw as { buffer: Uint8Array }).buffer)
  res.set({
    'Content-Type': image.mime,
    'Content-Length': String(data.length),
    // A picture never changes (a new one gets a new address); "private": not kept on shared caches.
    'Cache-Control': 'private, max-age=31536000, immutable',
    'Content-Disposition': 'inline',
  })
  res.end(data)
})

/**
 * POST /api/classes/:id/emoji-fills { date? } — give every word of the class (that day)
 * WITHOUT an emoji its suggested one (utils/imageRules.ts). Words that already have one,
 * or got one meanwhile, are not touched.
 */
export const fillEmoji = asyncHandler(async (req: Request, res: Response) => {
  const ctx = await actorFor(req, req.params.id)
  if (!ctx) { notFound(res, 'Không tìm thấy lớp.'); return }
  if (ctx.actor.role !== 'teacher' || !ctx.actor.teachesClass) { forbidden(res, NOT_TEACHER); return }
  const { date } = req.body as { date?: string }
  const empty = { $in: ['', null] }
  const words = await VocabWord.find({ classId: new Types.ObjectId(req.params.id), ...(date ? { date } : {}), emoji: empty }, 'word').lean()
  const ops = []
  for (const w of words) {
    const emoji = suggestEmoji(w.word)
    if (emoji) ops.push({ updateOne: { filter: { _id: w._id, emoji: empty }, update: { $set: { emoji } } } })
  }
  const result = ops.length ? await VocabWord.bulkWrite(ops, { ordered: false }) : null
  ok(res, { checked: words.length, filled: result?.modifiedCount ?? 0 })
})
