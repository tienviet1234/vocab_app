import { describe, expect, it } from 'vitest'
import {
  ACTIVITY_ACTIONS, ACTIVITY_LABEL, EVIDENCE_KEEP_DAYS, EVIDENCE_PHOTO_MAX_BYTES, EVIDENCE_PHOTO_STEPS, EVIDENCE_PHOTO_TARGET_BYTES, GIVEN_MAX,
  PHOTO_FULL_KEEP_DAYS, changedFields, cleanGiven, clientAnsweredAt, evidenceKeptUntil, gradeChanged, photoStage,
} from './evidenceRules.js'

const DAY = 86400_000
const at = (s: string) => new Date(s).getTime()

describe('evidence kept 180 days (owner 13/12)', () => {
  it('180 days from the moment it happened', () => {
    expect(EVIDENCE_KEEP_DAYS).toBe(180)
    expect(evidenceKeptUntil('2026-12-15T12:00:00Z')).toBe(at('2027-06-13T12:00:00Z'))
  })
  it('what the student typed: one line, trimmed, capped', () => {
    expect(cleanGiven('  aple \n  pie ')).toBe('aple pie')
    expect(cleanGiven('x'.repeat(500))).toHaveLength(GIVEN_MAX)
    expect(cleanGiven(undefined)).toBe('')
    expect(cleanGiven(42)).toBe('')
  })
  it('the device time of an answer is used only when plausible', () => {
    const now = at('2026-12-15T12:00:00Z')
    expect(clientAnsweredAt(now - 3 * 3600_000, now)?.getTime()).toBe(now - 3 * 3600_000) // saved offline 3 h ago
    expect(clientAnsweredAt(now + 60_000, now)?.getTime()).toBe(now) // clock 1 min fast: never in the future
    expect(clientAnsweredAt(now + 10 * 60_000, now)).toBeNull() // clock far off
    expect(clientAnsweredAt(now - 15 * DAY, now)).toBeNull()
    expect(clientAnsweredAt(undefined, now)).toBeNull()
    expect(clientAnsweredAt(Number.NaN, now)).toBeNull()
    expect(clientAnsweredAt('2026-12-15', now)).toBeNull()
  })
})

describe('workbook photos after grading', () => {
  const handed = '2026-12-01T10:00:00Z'
  it('never touched while not graded', () => {
    expect(photoStage({ submittedAt: handed, gradedAt: null }, at('2028-01-01T00:00:00Z'))).toBe('keep')
  })
  it('full for 60 days after grading, then the small copy until 180 days after handing in', () => {
    const graded = '2026-12-02T10:00:00Z'
    expect(PHOTO_FULL_KEEP_DAYS).toBe(60)
    expect(photoStage({ submittedAt: handed, gradedAt: graded }, at(graded) + 59 * DAY)).toBe('keep')
    expect(photoStage({ submittedAt: handed, gradedAt: graded }, at(graded) + 60 * DAY)).toBe('shrink')
    expect(photoStage({ submittedAt: handed, gradedAt: graded }, at(handed) + 180 * DAY - 1)).toBe('shrink')
    expect(photoStage({ submittedAt: handed, gradedAt: graded }, at(handed) + 180 * DAY)).toBe('delete')
  })
  it('graded late (day 170): the full photo still gets its 60 days, then goes', () => {
    const graded = new Date(at(handed) + 170 * DAY)
    expect(photoStage({ submittedAt: handed, gradedAt: graded }, at(handed) + 200 * DAY)).toBe('keep')
    expect(photoStage({ submittedAt: handed, gradedAt: graded }, graded.getTime() + 60 * DAY)).toBe('delete')
  })
  it('the evidence copy is small but readable', () => {
    expect(EVIDENCE_PHOTO_TARGET_BYTES).toBeLessThan(EVIDENCE_PHOTO_MAX_BYTES)
    expect(EVIDENCE_PHOTO_STEPS[0].side).toBeGreaterThanOrEqual(560)
    expect(EVIDENCE_PHOTO_STEPS.every((s) => s.side >= 560)).toBe(true)
  })
})

describe('history and the actions log', () => {
  it('a grade goes to history only when it really changed', () => {
    const prev = { score: 8, comment: 'Tốt', gradedAt: '2026-12-01T00:00:00Z' }
    expect(gradeChanged(prev, { score: 8, comment: 'Tốt' })).toBe(false)
    expect(gradeChanged(prev, { score: 9, comment: 'Tốt' })).toBe(true)
    expect(gradeChanged(prev, { score: 8, comment: 'Rất tốt' })).toBe(true)
    expect(gradeChanged({ score: null, comment: '', gradedAt: null }, { score: 9, comment: '' })).toBe(false) // first grade
  })
  it('only the fields that changed (dates by time, lists by content)', () => {
    const d = new Date('2026-12-20T14:00:00Z')
    expect(changedFields(
      { title: 'A', dueAt: d, posBoxes: ['n', 'v'], goal: 80 },
      { title: 'A', dueAt: new Date(d.getTime()), posBoxes: ['n', 'adj'], goal: undefined },
    )).toEqual({ posBoxes: { from: '["n","v"]', to: '["n","adj"]' } })
    expect(changedFields({ dueAt: d }, { dueAt: new Date(d.getTime() + 3600_000) })).toEqual({
      dueAt: { from: '2026-12-20T14:00:00.000Z', to: '2026-12-20T15:00:00.000Z' },
    })
  })
  it('every action has a Vietnamese label', () => {
    for (const a of ACTIVITY_ACTIONS) expect(ACTIVITY_LABEL[a]).toMatch(/\S/)
  })
})
