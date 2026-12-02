import { describe, it, expect } from 'vitest'
import {
  canWriteVocab, isValidLessonDate, itemProblem, kindFitsScope, planVocabInsert, readableOwner, vocabKey,
  type VocabActor,
} from './vocabRules.js'

describe('vocabKey', () => {
  it('ignores case and extra spaces', () => {
    expect(vocabKey('  Ice   Cream ')).toBe('ice cream')
    expect(vocabKey('APPLE')).toBe(vocabKey('apple'))
  })
  it('treats composed and decomposed accents the same', () => {
    expect(vocabKey('café')).toBe(vocabKey('café'))
  })
})

describe('isValidLessonDate', () => {
  it('accepts real calendar dates only', () => {
    expect(isValidLessonDate('2026-11-28')).toBe(true)
    expect(isValidLessonDate('2028-02-29')).toBe(true)
    expect(isValidLessonDate('2026-02-30')).toBe(false)
    expect(isValidLessonDate('28/11/2026')).toBe(false)
    expect(isValidLessonDate('0026-11-28')).toBe(false)
  })
})

describe('kindFitsScope', () => {
  it('class lists are lesson words, notebooks never are', () => {
    expect(kindFitsScope('lesson', 'class')).toBe(true)
    expect(kindFitsScope('notMemorized', 'class')).toBe(false)
    expect(kindFitsScope('lesson', 'student')).toBe(false)
    expect(kindFitsScope('assigned', 'student')).toBe(true)
  })
})

describe('itemProblem', () => {
  it('flags empty and too long fields', () => {
    expect(itemProblem({ word: '  ' })).toMatch(/Thiếu từ/)
    expect(itemProblem({ word: 'a'.repeat(101) })).toMatch(/100/)
    expect(itemProblem({ word: 'ok', meaning: 'x'.repeat(301) })).toMatch(/300/)
    expect(itemProblem({ word: 'ok', meaning: 'được' })).toBeNull()
  })
})

describe('planVocabInsert', () => {
  it('skips words already in the list and repeats inside the request', () => {
    const plan = planVocabInsert(['Apple'], [
      { word: 'apple', meaning: 'táo' },
      { word: 'banana', meaning: 'chuối' },
      { word: ' Banana ', meaning: 'chuối 2' },
      { word: '   ' },
    ])
    expect(plan.toInsert).toEqual([{ word: 'banana', meaning: 'chuối', example: '' }])
    expect(plan.skipped).toEqual([
      { word: 'apple', reason: 'duplicate' },
      { word: 'Banana', reason: 'duplicate' },
      { word: '   ', reason: 'invalid' },
    ])
  })
  it('keeps the spelling, tidies spaces, trims fields', () => {
    const plan = planVocabInsert([], [{ word: ' Ice   Cream ', meaning: ' kem ', example: ' I like ice cream. ' }])
    expect(plan.toInsert[0]).toEqual({ word: 'Ice Cream', meaning: 'kem', example: 'I like ice cream.' })
  })
})

describe('permissions', () => {
  const student: VocabActor = { role: 'student', userId: 's1', teachesClass: false, inClass: true }
  const teacher: VocabActor = { role: 'teacher', userId: 't1', teachesClass: true, inClass: false }
  it('teacher writes any list of own class only', () => {
    expect(canWriteVocab(teacher, 'class')).toBe(true)
    expect(canWriteVocab(teacher, 'student', 's9')).toBe(true)
    expect(canWriteVocab({ ...teacher, teachesClass: false }, 'class')).toBe(false)
  })
  it('student writes only own notebook in a class they are in', () => {
    expect(canWriteVocab(student, 'student', 's1')).toBe(true)
    expect(canWriteVocab(student, 'student', 's2')).toBe(false)
    expect(canWriteVocab(student, 'class')).toBe(false)
    expect(canWriteVocab({ ...student, inClass: false }, 'student', 's1')).toBe(false)
  })
  it('words the teacher put into a notebook are read-only for the student, not for the teacher', () => {
    expect(canWriteVocab(student, 'student', 's1', 's1')).toBe(true)
    expect(canWriteVocab(student, 'student', 's1', 't1')).toBe(false)
    expect(canWriteVocab(teacher, 'student', 's1', 's1')).toBe(true)
  })
  it('student reads only own notebook, whatever id is asked', () => {
    expect(readableOwner(student, 's2')).toEqual({ allowed: true, owner: 's1' })
    expect(readableOwner({ ...student, inClass: false })).toEqual({ allowed: false, owner: 's1' })
    expect(readableOwner(teacher, 's2')).toEqual({ allowed: true, owner: 's2' })
    expect(readableOwner({ ...teacher, teachesClass: false }).allowed).toBe(false)
  })
})
