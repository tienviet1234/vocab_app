/**
 * Shrink a picture ON THIS DEVICE before it is uploaded: WebP (JPEG where the browser
 * cannot write WebP). The original never leaves the device.
 * - Word pictures (phase 10, default): fit 320 px, ~15–25 KB — server/src/utils/imageRules.ts.
 * - Workbook photos (phase 11, `PHOTO_SHRINK`): fit 1280 px, aim ~150 KB, at most 300 KB —
 *   server/src/utils/homeworkRules.ts.
 */
import { C } from '@/constants/colors'
import { IMAGE_MAX_BYTES, SHRINK_STEPS, fitWithin } from '../../server/src/utils/imageRules'
import { HOMEWORK_LIMITS, PHOTO_SHRINK_STEPS, PHOTO_TARGET_BYTES } from '../../server/src/utils/homeworkRules'
import { EVIDENCE_PHOTO_MAX_BYTES, EVIDENCE_PHOTO_STEPS, EVIDENCE_PHOTO_TARGET_BYTES } from '../../server/src/utils/evidenceRules'

export interface ShrinkPlan {
  steps: readonly { side: number; quality: number }[]
  /** The first try at or under this is kept. */
  targetBytes: number
  /** Otherwise the smallest try under this; nothing under it = refused. */
  maxBytes: number
}
const WORD_PICTURE: ShrinkPlan = { steps: SHRINK_STEPS, targetBytes: IMAGE_MAX_BYTES, maxBytes: IMAGE_MAX_BYTES }
export const PHOTO_SHRINK: ShrinkPlan = { steps: PHOTO_SHRINK_STEPS, targetBytes: PHOTO_TARGET_BYTES, maxBytes: HOMEWORK_LIMITS.photoMaxBytes }
/** Small copy of a workbook photo kept as evidence for 180 days (server/src/utils/evidenceRules.ts). */
export const EVIDENCE_SHRINK: ShrinkPlan = { steps: EVIDENCE_PHOTO_STEPS, targetBytes: EVIDENCE_PHOTO_TARGET_BYTES, maxBytes: EVIDENCE_PHOTO_MAX_BYTES }

/** Bigger files are refused before reading (a phone photo is ~2–8 MB). */
const SOURCE_MAX_BYTES = 30 * 1024 * 1024

const toBlob = (canvas: HTMLCanvasElement, type: string, quality: number) =>
  new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality))

async function toBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer())
  let text = ''
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(text)
}

export interface ShrunkPicture { base64: string; bytes: number; type: string }

export async function shrinkPicture(file: File, plan: ShrinkPlan = WORD_PICTURE): Promise<ShrunkPicture> {
  if (!file.type.startsWith('image/')) throw new Error('Tệp này không phải ảnh.')
  if (file.size > SOURCE_MAX_BYTES) throw new Error('Ảnh lớn quá (trên 30 MB). Chọn ảnh khác nhé.')
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch {
    throw new Error('Máy này không đọc được ảnh đó. Thử ảnh JPG hoặc PNG khác nhé.')
  }
  let best: Blob | null = null
  try {
    for (const step of plan.steps) {
      const { width, height } = fitWithin(bitmap.width, bitmap.height, step.side)
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const ctx = canvas.getContext('2d')
      if (!ctx) break
      // A see-through PNG would turn black as JPEG: paint the card's white first.
      ctx.fillStyle = C.white
      ctx.fillRect(0, 0, width, height)
      ctx.drawImage(bitmap, 0, 0, width, height)
      let blob = await toBlob(canvas, 'image/webp', step.quality)
      // Older Safari silently writes PNG when asked for WebP.
      if (!blob || blob.type !== 'image/webp') blob = await toBlob(canvas, 'image/jpeg', step.quality)
      if (!blob || blob.size > plan.maxBytes) continue
      if (blob.size <= plan.targetBytes) { best = blob; break }
      if (!best || blob.size < best.size) best = blob
    }
  } finally {
    bitmap.close()
  }
  if (best) return { base64: await toBase64(best), bytes: best.size, type: best.type }
  throw new Error('Không thu nhỏ được ảnh này. Thử ảnh khác nhé.')
}
