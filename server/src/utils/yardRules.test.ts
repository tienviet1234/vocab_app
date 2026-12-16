import { describe, expect, it } from 'vitest'
import { YARD_MAX_BUBBLES, YARD_STARTER, emptyFacts, isCheerful, yardBubbles, yardMascotId } from './yardRules.js'
import { MASCOT_BY_ID } from './mascots.js'

describe('yardBubbles', () => {
  it('nothing today: no bubble, no "chưa học"', () => {
    expect(yardBubbles(emptyFacts())).toEqual([])
    expect(isCheerful(emptyFacts())).toBe(false)
  })
  it('best news first, at most 3', () => {
    const all = { ...emptyFacts(), wordsToday: 12, goalReached: true, streak: 4, studiedToday: true, boxMascotId: 'meo-muop', homeworkOnTime: 2, testsFinished: 1 }
    expect(yardBubbles(all)).toEqual(['🎁 Vừa mở được Mèo Mướp!', '🎯 Đạt mục tiêu hôm nay!', '✅ Xong 2 bài tập đúng hạn'])
    expect(yardBubbles(all).length).toBe(YARD_MAX_BUBBLES)
  })
  it('words, streak and one homework in plain words', () => {
    expect(yardBubbles({ ...emptyFacts(), wordsToday: 5, streak: 3, studiedToday: true, homeworkOnTime: 1 }))
      .toEqual(['✅ Xong bài tập đúng hạn', '🔥 3 ngày học liền', '📚 Học 5 từ hôm nay'])
  })
  it('a streak counts only once the child studied today, and from 2 days', () => {
    expect(yardBubbles({ ...emptyFacts(), streak: 5 })).toEqual([])
    expect(yardBubbles({ ...emptyFacts(), streak: 1, studiedToday: true })).toEqual([])
  })
  it('never a score, a rank or a number of mistakes', () => {
    const text = yardBubbles({ ...emptyFacts(), testsFinished: 1, wordsToday: 1 }).join(' ')
    expect(text).toBe('⏱️ Làm xong bài kiểm tra 📚 Học 1 từ hôm nay')
    expect(text).not.toMatch(/điểm|hạng|sai|\/10/)
  })
  it('"đang học" alone is not a bubble (shown as a pencil)', () => {
    expect(yardBubbles({ ...emptyFacts(), studyingNow: true })).toEqual([])
  })
  it('an unknown box mascot is skipped', () => {
    expect(yardBubbles({ ...emptyFacts(), boxMascotId: 'khong-co' })).toEqual([])
  })
})

describe('yardMascotId', () => {
  it('the opened mascot, else the starter sprout', () => {
    expect(MASCOT_BY_ID.has(YARD_STARTER)).toBe(true)
    expect(yardMascotId('meo-muop')).toBe('meo-muop')
    expect(yardMascotId(null)).toBe(YARD_STARTER)
    expect(yardMascotId('xoa-roi')).toBe(YARD_STARTER)
  })
})
