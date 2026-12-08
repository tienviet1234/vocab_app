import type { Request, Response } from 'express'
import { Types } from 'mongoose'
import { WordGroup, type IWordGroup } from '../models/WordGroup.js'
import { imageUrlOf } from '../utils/imageSign.js'
import { VocabWord } from '../models/VocabWord.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { ok, created, badRequest, conflict, forbidden, notFound } from '../utils/response.js'
import {
  canReadGroups, canWriteGroups, cleanGroupName, GROUP_LIMITS, groupNameKey, groupNameProblem, planAddWords,
} from '../utils/groupRules.js'
import { actorFor } from './vocabController.js'

/** Words a student can see in a class: the class lists + their own notebook (any day). */
const visibleToOwner = (classId: unknown, owner: string) =>
  ({ classId, $or: [{ scope: 'class' }, { scope: 'student', studentId: owner }] })

type GroupDoc = Pick<IWordGroup, 'name' | 'emoji' | 'wordIds' | 'createdAt' | 'updatedAt'> & { _id: unknown; classId: unknown; studentId: unknown }

/** Groups with their words (deleted / no longer visible words left out), oldest group first. */
async function viewGroups(groups: GroupDoc[], classId: unknown, owner: string) {
  const ids = [...new Set(groups.flatMap((g) => g.wordIds.map(String)))]
  const words = ids.length
    ? await VocabWord.find({ _id: { $in: ids }, ...visibleToOwner(classId, owner) }, 'date scope word meaning ipaUS ipaUK pos emoji imageId').lean()
    : []
  const byId = new Map(words.map((w) => [String(w._id), {
    id: String(w._id), date: w.date, scope: w.scope, word: w.word, meaning: w.meaning, ipaUS: w.ipaUS ?? '', ipaUK: w.ipaUK ?? '', pos: w.pos ?? [],
    emoji: w.emoji ?? '', imageUrl: imageUrlOf(w.imageId),
  }]))
  return groups.map((g) => ({
    id: String(g._id), name: g.name, emoji: g.emoji, createdAt: g.createdAt, updatedAt: g.updatedAt,
    words: g.wordIds.map((id) => byId.get(String(id))).filter((w) => !!w),
  }))
}

/** GET /api/word-groups?classId=&studentId= — a student: own groups; the teacher: one student's (look only). */
export const listGroups = asyncHandler(async (req: Request, res: Response) => {
  const { classId, studentId } = req.query as { classId: string; studentId?: string }
  const ctx = await actorFor(req, classId)
  if (!ctx) { notFound(res, 'Không tìm thấy lớp.'); return }
  const owner = ctx.actor.role === 'student' ? ctx.actor.userId : studentId
  if (!owner) { badRequest(res, 'Chưa chọn học sinh.'); return }
  if (!canReadGroups(ctx.actor, owner)) { forbidden(res, ctx.actor.role === 'student' ? 'Em không ở trong lớp này.' : 'Đây không phải lớp của bạn.'); return }
  const groups = await WordGroup.find({ classId, studentId: owner }).sort({ createdAt: 1, _id: 1 }).lean()
  ok(res, await viewGroups(groups, new Types.ObjectId(classId), owner))
})

/** POST /api/word-groups { classId, name, emoji } — the student's own new group. */
export const createGroup = asyncHandler(async (req: Request, res: Response) => {
  const { classId, name, emoji } = req.body as { classId: string; name: string; emoji?: string }
  const ctx = await actorFor(req, classId)
  if (!ctx) { notFound(res, 'Không tìm thấy lớp.'); return }
  const owner = ctx.actor.userId
  if (!canWriteGroups(ctx.actor, owner)) { forbidden(res, ctx.actor.role === 'teacher' ? 'Nhóm từ do học sinh tự đặt, cô chỉ xem được.' : 'Em không ở trong lớp này.'); return }
  const others = await WordGroup.find({ classId, studentId: owner }, 'name').lean()
  if (others.length >= GROUP_LIMITS.perStudent) { badRequest(res, `Mỗi em tối đa ${GROUP_LIMITS.perStudent} nhóm.`); return }
  const problem = groupNameProblem(name, others.map((g) => g.name))
  if (problem) { badRequest(res, problem); return }
  try {
    const g = await WordGroup.create({ classId, studentId: owner, name: cleanGroupName(name), nameKey: groupNameKey(name), ...(emoji ? { emoji } : {}) })
    created(res, (await viewGroups([g.toObject()], g.classId, owner))[0])
  } catch (err) {
    // Two devices creating the same name at the same moment.
    if ((err as { code?: number })?.code === 11000) { conflict(res, 'Em đã có nhóm tên này rồi.', 'DUPLICATE'); return }
    throw err
  }
})

/** Load a group the caller may CHANGE (only its student owner, still in the class). */
async function groupForWrite(req: Request, res: Response) {
  const g = await WordGroup.findById(req.params.id).lean()
  if (!g) { notFound(res, 'Không tìm thấy nhóm (có thể em đã xóa).'); return null }
  const ctx = await actorFor(req, String(g.classId))
  if (!ctx || !canWriteGroups(ctx.actor, String(g.studentId))) {
    forbidden(res, ctx?.actor.role === 'teacher' ? 'Nhóm từ do học sinh tự đặt, cô chỉ xem được.' : 'Em không sửa được nhóm này.')
    return null
  }
  return g
}

/** PUT /api/word-groups/:id { name?, emoji? } */
export const updateGroup = asyncHandler(async (req: Request, res: Response) => {
  const g = await groupForWrite(req, res)
  if (!g) return
  const { name, emoji } = req.body as { name?: string; emoji?: string }
  const set: Record<string, string> = {}
  if (name !== undefined) {
    const others = await WordGroup.find({ classId: g.classId, studentId: g.studentId, _id: { $ne: g._id } }, 'name').lean()
    const problem = groupNameProblem(name, others.map((o) => o.name))
    if (problem) { badRequest(res, problem); return }
    set.name = cleanGroupName(name)
    set.nameKey = groupNameKey(name)
  }
  if (emoji !== undefined) set.emoji = emoji
  try {
    const updated = await WordGroup.findOneAndUpdate({ _id: g._id }, { $set: set }, { new: true }).lean()
    ok(res, (await viewGroups([updated!], g.classId, String(g.studentId)))[0])
  } catch (err) {
    if ((err as { code?: number })?.code === 11000) { conflict(res, 'Em đã có nhóm tên này rồi.', 'DUPLICATE'); return }
    throw err
  }
})

/** DELETE /api/word-groups/:id — the group only; the words stay in the class lists / notebook. */
export const deleteGroup = asyncHandler(async (req: Request, res: Response) => {
  const g = await groupForWrite(req, res)
  if (!g) return
  await WordGroup.deleteOne({ _id: g._id })
  ok(res, { id: String(g._id) })
})

/**
 * POST /api/word-groups/:id/words { wordIds } — add words ($addToSet: two devices adding
 * at once both keep their words). Words the student cannot see are refused, reported.
 */
export const addGroupWords = asyncHandler(async (req: Request, res: Response) => {
  const g = await groupForWrite(req, res)
  if (!g) return
  const incoming = (req.body as { wordIds: string[] }).wordIds
  const owner = String(g.studentId)
  const visible = await VocabWord.find({ _id: { $in: incoming }, ...visibleToOwner(g.classId, owner) }, '_id').lean()
  const plan = planAddWords(g.wordIds.map(String), incoming, new Set(visible.map((w) => String(w._id))))
  // Limit re-checked IN the update: a parallel add cannot push the group over the cap.
  const updated = plan.toAdd.length
    ? await WordGroup.findOneAndUpdate(
      { _id: g._id, [`wordIds.${GROUP_LIMITS.words - plan.toAdd.length}`]: { $exists: false } },
      { $addToSet: { wordIds: { $each: plan.toAdd.map((id) => new Types.ObjectId(id)) } } },
      { new: true },
    ).lean()
    : g
  if (!updated) { conflict(res, `Nhóm đã đủ ${GROUP_LIMITS.words} từ.`, 'GROUP_FULL'); return }
  ok(res, {
    group: (await viewGroups([updated], g.classId, owner))[0],
    added: plan.toAdd.length, alreadyIn: plan.alreadyIn, notVisible: plan.notVisible, overLimit: plan.overLimit,
  })
})

/** DELETE /api/word-groups/:id/words/:wordId — take one word out of the group (the word itself stays). */
export const removeGroupWord = asyncHandler(async (req: Request, res: Response) => {
  const g = await groupForWrite(req, res)
  if (!g) return
  const updated = await WordGroup.findOneAndUpdate({ _id: g._id }, { $pull: { wordIds: new Types.ObjectId(req.params.wordId) } }, { new: true }).lean()
  ok(res, (await viewGroups([updated!], g.classId, String(g.studentId)))[0])
})
