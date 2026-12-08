/**
 * Shrink a picture ON THIS DEVICE before it is uploaded (phase 10): fits 320 px, WebP
 * (JPEG where the browser cannot write WebP), ~15–25 KB. The original never leaves the
 * device. Sizes and the tries come from server/src/utils/imageRules.ts (tested there).
 */
import { C } from '@/constants/colors'
import { IMAGE_MAX_BYTES, SHRINK_STEPS, fitWithin } from '../../server/src/utils/imageRules'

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

export async function shrinkPicture(file: File): Promise<ShrunkPicture> {
  if (!file.type.startsWith('image/')) throw new Error('Tệp này không phải ảnh.')
  if (file.size > SOURCE_MAX_BYTES) throw new Error('Ảnh lớn quá (trên 30 MB). Chọn ảnh khác nhé.')
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch {
    throw new Error('Máy này không đọc được ảnh đó. Thử ảnh JPG hoặc PNG khác nhé.')
  }
  try {
    for (const step of SHRINK_STEPS) {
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
      if (blob && blob.size <= IMAGE_MAX_BYTES) return { base64: await toBase64(blob), bytes: blob.size, type: blob.type }
    }
  } finally {
    bitmap.close()
  }
  throw new Error('Không thu nhỏ được ảnh này. Thử ảnh khác nhé.')
}
