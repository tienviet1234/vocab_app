import { describe, expect, it } from 'vitest'
import { canReadGroups, canWriteGroups, GROUP_LIMITS, groupNameProblem, planAddWords } from './groupRules.js'
import type { VocabActor } from './vocabRules.js'

const student = (userId: string, inClass = true): VocabActor => ({ role: 'student', userId, teachesClass: false, inClass })
const teacher = (teachesClass = true): VocabActor => ({ role: 'teacher', userId: 't', teachesClass, inClass: false })

describe('group names', () => {
  it('needs a name, not too long, not the same as another group of the student', () => {
    expect(groupNameProblem('  ', [])).toBe('Em đặt tên cho nhóm nhé.')
    expect(groupNameProblem('a'.repeat(GROUP_LIMITS.name + 1), [])).toMatch(/dài quá/)
    expect(groupNameProblem('  Con   VẬT ', ['con vật'])).toBe('Em đã có nhóm tên này rồi.')
    expect(groupNameProblem('Con vật', ['Đồ ăn'])).toBeNull()
  })
  it('Vietnamese typed two ways (composed / decomposed) is the same name', () => {
    expect(groupNameProblem('Đồ ăn'.normalize('NFD'), ['Đồ ăn'.normalize('NFC')])).toBe('Em đã có nhóm tên này rồi.')
  })
})

describe('who may see / change groups', () => {
  it('teacher of the class reads any student’s groups, never writes', () => {
    expect(canReadGroups(teacher(), 's1')).toBe(true)
    expect(canWriteGroups(teacher(), 's1')).toBe(false)
    expect(canReadGroups(teacher(false), 's1')).toBe(false)
  })
  it('a student reads and writes only their own, only while in the class', () => {
    expect(canReadGroups(student('s1'), 's1')).toBe(true)
    expect(canWriteGroups(student('s1'), 's1')).toBe(true)
    expect(canReadGroups(student('s1'), 's2')).toBe(false)
    expect(canWriteGroups(student('s1'), 's2')).toBe(false)
    expect(canWriteGroups(student('s1', false), 's1')).toBe(false)
    expect(canReadGroups(student('s1', false), 's1')).toBe(false)
  })
})

describe('adding words', () => {
  it('skips words already in, words the student cannot see, duplicates in the request', () => {
    expect(planAddWords(['a'], ['a', 'b', 'b', 'zz', 'c'], new Set(['a', 'b', 'c']))).toEqual({ toAdd: ['b', 'c'], alreadyIn: 1, notVisible: 1, overLimit: 0 })
  })
  it(`stops at ${GROUP_LIMITS.words} words per group`, () => {
    const current = Array.from({ length: GROUP_LIMITS.words - 1 }, (_, i) => `c${i}`)
    const plan = planAddWords(current, ['x', 'y', 'z'], new Set(['x', 'y', 'z']))
    expect(plan).toEqual({ toAdd: ['x'], alreadyIn: 0, notVisible: 0, overLimit: 2 })
  })
})
