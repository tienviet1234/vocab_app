import { describe, expect, it } from 'vitest'
import {
  EMOJI_MAX_LENGTH, IMAGE_MAX_BYTES, IMAGE_SIDE, SHRINK_STEPS, cleanEmoji, emojiKey, emojiProblem, fitWithin, imageProblem, isEmojiOnly, sniffImageType, suggestEmoji, suggestionEntries,
} from './imageRules'

const bytes = (...b: number[]) => new Uint8Array(b)
const WEBP = bytes(0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x45, 0x42, 0x50, 0)
const JPEG = bytes(0xff, 0xd8, 0xff, 0xe0, 0)
const PNG = bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0)

describe('emoji input', () => {
  it('accepts emoji (with skin tones, joined families, flags, keycaps), rejects letters and digits', () => {
    for (const ok of ['🍎', '🍎🍏', '👍🏽', '👨‍👩‍👧', '🇻🇳', '❤️', '1️⃣', '☀️']) expect(isEmojiOnly(ok), ok).toBe(true)
    for (const bad of ['a', 'apple', '🍎a', '123', '1', ':)', '<svg>', '🍎 .', '']) expect(isEmojiOnly(bad), bad).toBe(false)
  })
  it('spaces are dropped; empty clears; too long or not emoji is refused with a reason', () => {
    expect(cleanEmoji(' 🍎 🍏 ')).toBe('🍎🍏')
    expect(emojiProblem('')).toBeNull()
    expect(emojiProblem('  ')).toBeNull()
    expect(emojiProblem(' 🍎 ')).toBeNull()
    expect(emojiProblem('🍎'.repeat(EMOJI_MAX_LENGTH))).toMatch(/dài quá/)
    expect(emojiProblem('táo')).toMatch(/chỉ nhận emoji/)
  })
})

describe('emoji suggestion', () => {
  it('finds common words, ignoring case, articles, plurals and a final full stop', () => {
    expect(suggestEmoji('apple')).toBe('🍎')
    expect(suggestEmoji('An Apple.')).toBe('🍎')
    expect(suggestEmoji('the  cats')).toBe('🐱')
    expect(suggestEmoji('strawberries')).toBe('🍓')
    expect(suggestEmoji('boxes')).toBe('')
    expect(suggestEmoji('buses')).toBe('🚌')
    expect(suggestEmoji('leaves')).toBe('🍃')
    expect(suggestEmoji('teeth')).toBe('🦷')
    expect(suggestEmoji('Ice cream')).toBe('🍦')
    expect(suggestEmoji('ice creams')).toBe('🍦')
    expect(suggestEmoji('glass')).toBe('') // "glass" is not "glas" + s
  })
  it('nothing for unknown words or phrases, never a guess from part of a phrase', () => {
    expect(suggestEmoji('photosynthesis')).toBe('')
    expect(suggestEmoji('apple pie recipe')).toBe('')
    expect(suggestEmoji('')).toBe('')
    expect(emojiKey('  A  Big   Dog! ')).toBe('big dog')
  })
  it('the whole built-in table is valid emoji the server accepts', () => {
    const entries = suggestionEntries()
    expect(entries.length).toBeGreaterThan(300)
    for (const [w, e] of entries) expect(emojiProblem(e), `${w} ${e}`).toBeNull()
  })
  it('every suggestion is itself a valid emoji the server would accept', () => {
    const words = ['apple', 'cat', 'one', 'teacher', 'family', 'hot', 'heart', 'snowman', 'ten', 'red', 'eye', 'spider', 'sun']
    for (const w of words) {
      const e = suggestEmoji(w)
      expect(e, w).not.toBe('')
      expect(emojiProblem(e), `${w} ${e}`).toBeNull()
    }
  })
})

describe('uploaded pictures', () => {
  it('type comes from the bytes, not the name; SVG / text / GIF refused', () => {
    expect(sniffImageType(WEBP)).toBe('image/webp')
    expect(sniffImageType(JPEG)).toBe('image/jpeg')
    expect(sniffImageType(PNG)).toBe('image/png')
    expect(sniffImageType(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg">'))).toBeNull()
    expect(sniffImageType(new TextEncoder().encode('GIF89a......'))).toBeNull()
    expect(sniffImageType(bytes(0x52, 0x49, 0x46, 0x46))).toBeNull() // RIFF but cut short
  })
  it('size limit and empty file', () => {
    expect(imageProblem(new Uint8Array())).toMatch(/trống/)
    expect(imageProblem(JPEG)).toBeNull()
    const big = new Uint8Array(IMAGE_MAX_BYTES + 1)
    big.set(JPEG)
    expect(imageProblem(big)).toMatch(/quá nặng/)
    expect(imageProblem(new TextEncoder().encode('hello'))).toMatch(/WebP, JPEG hoặc PNG/)
  })
  it('the device shrinks to fit 320 px, keeps the shape, never enlarges', () => {
    expect(fitWithin(4000, 3000)).toEqual({ width: IMAGE_SIDE, height: 240 })
    expect(fitWithin(1080, 1920)).toEqual({ width: 180, height: IMAGE_SIDE })
    expect(fitWithin(100, 50)).toEqual({ width: 100, height: 50 })
    expect(fitWithin(5000, 1)).toEqual({ width: IMAGE_SIDE, height: 1 })
    expect(fitWithin(0, 10)).toEqual({ width: 0, height: 0 })
    expect(SHRINK_STEPS[0]).toEqual({ side: IMAGE_SIDE, quality: 0.8 })
  })
})
