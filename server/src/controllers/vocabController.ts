import type { Request, Response } from 'express'
import { Types } from 'mongoose'
import { VocabWord, type IVocabWord } from '../models/VocabWord.js'
import { ClassModel } from '../models/Class.js'
import { User } from '../models/User.js'
import { WordProgress } from '../models/Study.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { ok, created, badRequest, forbidden, notFound, conflict } from '../utils/response.js'
import {
  canWriteVocab, cleanWord, cleanWordDetails, isValidLessonDate, itemProblem, kindFitsScope, planVocabInsert, readableOwner, vocabKey,
  type VocabActor, type VocabItemInput, type VocabKind, type VocabScope,
} from '../utils/vocabRules.js'
import { logActivity } from '../services/activityLog.js'
import { changedFields } from '../utils/evidenceRules.js'
import type { AuthRequest } from '../middleware/auth.js'
import { lookupWord } from '../services/dictionary.js'
import { WordGroup } from '../models/WordGroup.js'
import { WordImage } from '../models/WordImage.js'
import { cleanEmoji, emojiProblem } from '../utils/imageRules.js'
import { imageUrlOf } from '../utils/imageSign.js'

/** Words returned when no day is given (the group word picker): all days, newest first. */
const ALL_DAYS_LIMIT = 3000

export async function actorFor(req: Request, classId: string) {
  const cls = await ClassModel.findById(classId, 'teacherId studentIds').lean()
  if (!cls) return null
  const user = (req as AuthRequest).user!
  const studentIds = new Set(cls.studentIds.map(String))
  const actor: VocabActor = {
    role: user.role,
    userId: user.id,
    teachesClass: String(cls.teacherId) === user.id,
    inClass: studentIds.has(user.id),
  }
  return { actor, studentIds }
}

/** Mongo filter for what this reader may see in a class: class words + notebook(s). */
function visibleFilter(classId: string, owner: string | undefined) {
  const base = { classId: new Types.ObjectId(classId) }
  return owner
    ? { ...base, $or: [{ scope: 'class' }, { scope: 'student', studentId: new Types.ObjectId(owner) }] }
    : base
}

export function view(w: Pick<IVocabWord, 'date' | 'scope' | 'kind' | 'word' | 'meaning' | 'example' | 'ipaUS' | 'ipaUK' | 'pos' | 'emoji' | 'createdAt'> & { _id: unknown; studentId?: unknown; createdBy: unknown; imageId?: unknown }, names?: Map<string, string>) {
  const studentId = w.studentId ? String(w.studentId) : undefined
  return {
    id: String(w._id), date: w.date, scope: w.scope, kind: w.kind,
    word: w.word, meaning: w.meaning, example: w.example, ipaUS: w.ipaUS ?? '', ipaUK: w.ipaUK ?? '', pos: w.pos ?? [], createdAt: w.createdAt,
    emoji: w.emoji ?? '', imageUrl: imageUrlOf(w.imageId),
    ...(studentId ? { studentId, studentName: names?.get(studentId) ?? '', addedByTeacher: String(w.createdBy) !== studentId } : {}),
  }
}

/** GET /api/classes/:id/vocab-days?studentId= — days that have words, newest first. */
export const listVocabDays = asyncHandler(async (req: Request, res: Response) => {
  const ctx = await actorFor(req, req.params.id)
  if (!ctx) { notFound(res, 'Không tìm thấy lớp.'); return }
  const access = readableOwner(ctx.actor, req.query.studentId as string | undefined)
  if (!access.allowed) { forbidden(res, 'Bạn không ở trong lớp này.'); return }

  const days = await VocabWord.aggregate<{ _id: string; classCount: number; notebookCount: number; students: unknown[] }>([
    { $match: visibleFilter(req.params.id, access.owner) },
    {
      $group: {
        _id: '$date',
        classCount: { $sum: { $cond: [{ $eq: ['$scope', 'class'] }, 1, 0] } },
        notebookCount: { $sum: { $cond: [{ $eq: ['$scope', 'student'] }, 1, 0] } },
        students: { $addToSet: '$studentId' },
      },
    },
    { $sort: { _id: -1 } },
  ])
  ok(res, days.map((d) => ({
    date: d._id, classCount: d.classCount, notebookCount: d.notebookCount,
    studentCount: d.students.filter(Boolean).length,
  })))
})

/** GET /api/vocab-words?classId=&date=&studentId= — words of one day (no date: of every day, newest day first). */
export const listVocabWords = asyncHandler(async (req: Request, res: Response) => {
  const { classId, date, studentId } = req.query as { classId: string; date?: string; studentId?: string }
  const ctx = await actorFor(req, classId)
  if (!ctx) { notFound(res, 'Không tìm thấy lớp.'); return }
  const access = readableOwner(ctx.actor, studentId)
  if (!access.allowed) { forbidden(res, 'Bạn không ở trong lớp này.'); return }

  const words = date
    ? await VocabWord.find({ ...visibleFilter(classId, access.owner), date }).sort({ createdAt: 1, _id: 1 }).lean()
    : await VocabWord.find(visibleFilter(classId, access.owner)).sort({ date: -1, createdAt: 1, _id: 1 }).limit(ALL_DAYS_LIMIT).lean()
  const ownerIds = [...new Set(words.map((w) => w.studentId).filter(Boolean).map(String))]
  const users = ownerIds.length ? await User.find({ _id: { $in: ownerIds } }, 'name').lean() : []
  const names = new Map(users.map((u) => [String(u._id), u.name]))
  ok(res, words.map((w) => view(w, names)))
})

/** POST /api/vocab-words — add one or many words to ONE list (class day, or one
 *  student's notebook of a day). Duplicates/invalid items are skipped and reported. */
export const createVocabWords = asyncHandler(async (req: Request, res: Response) => {
  const { classId, date, scope, kind, items } = req.body as {
    classId: string; date: string; scope: VocabScope; kind: VocabKind; studentId?: string; items: VocabItemInput[]
  }
  if (!isValidLessonDate(date)) { badRequest(res, 'Ngày học không hợp lệ.'); return }
  if (!kindFitsScope(kind, scope)) { badRequest(res, 'Loại từ không khớp với danh sách.'); return }
  const ctx = await actorFor(req, classId)
  if (!ctx) { notFound(res, 'Không tìm thấy lớp.'); return }
  const { actor, studentIds } = ctx

  // A student always writes into their OWN notebook, whatever id was sent.
  const owner = scope === 'student' ? (actor.role === 'student' ? actor.userId : req.body.studentId as string | undefined) : undefined
  if (scope === 'student' && !owner) { badRequest(res, 'Chưa chọn học sinh.'); return }
  // Permission first: a student who left the class must get "not your class", not a data error.
  if (!canWriteVocab(actor, scope, owner)) {
    const msg = actor.role === 'student'
      ? (actor.inClass ? 'Em chỉ thêm được từ vào sổ của mình.' : 'Em không còn ở trong lớp này.')
      : 'Đây không phải lớp của bạn.'
    forbidden(res, msg)
    return
  }
  if (owner && !studentIds.has(owner)) { badRequest(res, 'Học sinh này không còn trong lớp.'); return }

  const listFilter = scope === 'class'
    ? { classId, date, scope }
    : { classId, date, scope, studentId: owner }
  const existing = await VocabWord.find(listFilter, 'word').lean()
  const plan = planVocabInsert(existing.map((w) => w.word), items)
  const docs = plan.toInsert.length
    ? await VocabWord.insertMany(plan.toInsert.map((item) => ({
        ...withDictionary(item), classId, date, scope, kind, createdBy: actor.userId,
        ...(owner ? { studentId: owner } : {}),
      })))
    : []
  created(res, { added: docs.map((d) => view(d.toObject())), skipped: plan.skipped })
})

/** Pronunciation / part of speech the client did not send at all → from the dictionary. */
function withDictionary<T extends { word: string; ipaUS?: string; ipaUK?: string; pos?: string[] }>(item: T) {
  if (item.ipaUS !== undefined && item.ipaUK !== undefined && item.pos !== undefined) return item
  const entry = lookupWord(item.word)
  return { ...item, ipaUS: item.ipaUS ?? entry.us, ipaUK: item.ipaUK ?? entry.uk, pos: item.pos ?? entry.pos }
}

export async function loadForWrite(req: Request, res: Response) {
  const doc = await VocabWord.findById(req.params.id).lean()
  if (!doc) { notFound(res, 'Không tìm thấy từ này (có thể đã bị xóa).'); return null }
  const ctx = await actorFor(req, String(doc.classId))
  if (!ctx || !canWriteVocab(ctx.actor, doc.scope, doc.studentId ? String(doc.studentId) : undefined, String(doc.createdBy))) {
    forbidden(res, ctx?.actor.role === 'student' && ctx.actor.inClass ? 'Từ này cô ghi vào sổ của em, em không sửa hay xóa được.' : 'Bạn không sửa được từ này.')
    return null
  }
  return doc
}

function logWordAction(req: Request, doc: { _id: unknown; classId: unknown; date: string; word: string; scope: string; studentId?: unknown }, action: 'vocab.update' | 'vocab.delete', details: Record<string, unknown>) {
  const user = (req as AuthRequest).user!
  return logActivity({
    classId: doc.classId, actorId: user.id, actorRole: user.role === 'teacher' ? 'teacher' : 'student',
    studentId: doc.studentId ?? null, action,
    details: { wordId: String(doc._id), word: doc.word, date: doc.date, scope: doc.scope, ...details },
  })
}

/** PUT /api/vocab-words/:id */
export const updateVocabWord = asyncHandler(async (req: Request, res: Response) => {
  const doc = await loadForWrite(req, res)
  if (!doc) return
  const body = req.body as { word?: string; meaning?: string; example?: string; kind?: VocabKind; ipaUS?: string; ipaUK?: string; pos?: string[]; emoji?: string }
  // Pictures are the teacher's (a student cannot change one, even on their own word).
  if (body.emoji !== undefined) {
    if ((req as AuthRequest).user!.role !== 'teacher') { forbidden(res, 'Chỉ cô/thầy của lớp gắn hình cho từ.'); return }
    const emojiIssue = emojiProblem(body.emoji)
    if (emojiIssue) { badRequest(res, emojiIssue); return }
  }
  const next = {
    word: body.word !== undefined ? cleanWord(body.word) : doc.word,
    meaning: body.meaning !== undefined ? body.meaning.trim() : doc.meaning,
    example: body.example !== undefined ? body.example.trim() : doc.example,
    kind: body.kind ?? doc.kind,
  }
  const problem = itemProblem({ ...next, ipaUS: body.ipaUS, ipaUK: body.ipaUK })
  if (problem) { badRequest(res, problem); return }
  if (!kindFitsScope(next.kind, doc.scope)) { badRequest(res, 'Loại từ không khớp với danh sách.'); return }

  if (vocabKey(next.word) !== vocabKey(doc.word)) {
    const sameList = await VocabWord.find({
      classId: doc.classId, date: doc.date, scope: doc.scope, _id: { $ne: doc._id },
      ...(doc.studentId ? { studentId: doc.studentId } : {}),
    }, 'word').lean()
    if (sameList.some((w) => vocabKey(w.word) === vocabKey(next.word))) {
      conflict(res, `"${next.word}" đã có trong danh sách ngày này.`, 'DUPLICATE')
      return
    }
  }
  const updated = await VocabWord.findOneAndUpdate({ _id: doc._id }, { $set: { ...next, ...cleanWordDetails(body), ...(body.emoji !== undefined ? { emoji: cleanEmoji(body.emoji) } : {}) } }, { new: true }).lean()
  // Word / meaning changes are evidence: answers given before were about the old text.
  const changes = changedFields({ word: doc.word, meaning: doc.meaning }, { word: next.word, meaning: next.meaning })
  if (Object.keys(changes).length) await logWordAction(req, doc, 'vocab.update', { changes })
  ok(res, view(updated!))
})

/** DELETE /api/vocab-words/:id */
export const deleteVocabWord = asyncHandler(async (req: Request, res: Response) => {
  const doc = await loadForWrite(req, res)
  if (!doc) return
  // Logged BEFORE deleting: the word (and whose notebook it was in) stays on record.
  await logWordAction(req, doc, 'vocab.delete', { meaning: doc.meaning ?? '' })
  await VocabWord.deleteOne({ _id: doc._id })
  // Study state of a deleted word is meaningless; answers stay in ReviewLog as history.
  await WordProgress.deleteMany({ wordId: doc._id })
  // Students' own groups lose the word too (groups are read through visibility anyway).
  await WordGroup.updateMany({ wordIds: doc._id }, { $pull: { wordIds: doc._id } })
  await WordImage.deleteMany({ wordId: doc._id })
  ok(res, { id: String(doc._id) })
})
