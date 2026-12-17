import { Schema, model, type Document, type Types } from 'mongoose'
import { TEST_KINDS, TEST_LIMITS, type TestKind } from '../utils/testRules.js'

/**
 * "⏱️ Bài kiểm tra" set by the teacher (utils/testRules.ts): words of the chosen lesson days,
 * N questions, a time limit, open from `opensAt` to `closesAt`. One attempt per student.
 */
export interface ITest extends Document {
  classId: Types.ObjectId
  title: string
  /** Lesson days whose CLASS words are asked ([] = every class word). */
  dates: string[]
  questionCount: number
  kinds: TestKind[]
  minutes: number
  opensAt: Date
  closesAt: Date
  /** The teacher closed it before `closesAt` (closesAt was moved to that moment). */
  closedEarlyAt?: Date | null
  /** "📺 Kiểm tra tại lớp" (utils/roomRules.ts): only who scans the projected code gets in, the teacher starts everybody. */
  room?: boolean
  roomStartedAt?: Date | null
  createdBy: Types.ObjectId
  createdAt: Date
  updatedAt: Date
}

const TestSchema = new Schema<ITest>(
  {
    classId: { type: Schema.Types.ObjectId, ref: 'Class', required: true },
    title: { type: String, required: true, trim: true, maxlength: TEST_LIMITS.title },
    dates: { type: [{ type: String, match: /^\d{4}-\d{2}-\d{2}$/ }], default: [] },
    questionCount: { type: Number, required: true, min: TEST_LIMITS.questionsMin, max: TEST_LIMITS.questionsMax },
    kinds: { type: [{ type: String, enum: TEST_KINDS }], required: true },
    minutes: { type: Number, required: true, min: TEST_LIMITS.minutesMin, max: TEST_LIMITS.minutesMax },
    opensAt: { type: Date, required: true },
    closesAt: { type: Date, required: true },
    closedEarlyAt: { type: Date, default: null },
    room: { type: Boolean, default: false },
    roomStartedAt: { type: Date, default: null },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
)
TestSchema.index({ classId: 1, opensAt: -1 })

export const Test = model<ITest>('Test', TestSchema)
/** Not counting rooms the teacher opened and never started: nobody "missed" those. */
export const TEST_RAN = { $or: [{ room: { $ne: true } }, { roomStartedAt: { $ne: null } }] }

/** A student let into the room of a test: by the projected code, or by the teacher's hand. */
export interface ITestEntry extends Document {
  testId: Types.ObjectId
  classId: Types.ObjectId
  studentId: Types.ObjectId
  how: 'code' | 'teacher'
  createdAt: Date
}
const TestEntrySchema = new Schema<ITestEntry>(
  {
    testId: { type: Schema.Types.ObjectId, ref: 'Test', required: true },
    classId: { type: Schema.Types.ObjectId, ref: 'Class', required: true },
    studentId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    how: { type: String, enum: ['code', 'teacher'], required: true },
  },
  { timestamps: true },
)
TestEntrySchema.index({ testId: 1, studentId: 1 }, { unique: true })
export const TestEntry = model<ITestEntry>('TestEntry', TestEntrySchema)

/**
 * One student's single attempt. The paper (words, options) is made by the server at the
 * start and kept here with every answer — the evidence. Never deleted (EVIDENCE_KEEP_DAYS:
 * kept at least 180 days; tests are few, so kept for good like study answers).
 */
export interface ITestQuestion {
  wordId: Types.ObjectId | null
  word: string
  meaning: string
  kind: TestKind
  options: string[]
  /** null = not answered (yet). */
  given: string | null
  correct: boolean
  /** Server time the answer arrived. */
  answeredAt: Date | null
  msSpent: number
  /** The child's own answers on this word BEFORE the test (askAgainRules.ts compares with them). */
  pastRight?: number
  pastWrong?: number
}
export interface ITestAttempt extends Document {
  testId: Types.ObjectId
  classId: Types.ObjectId
  studentId: Types.ObjectId
  startedAt: Date
  deadline: Date
  questions: ITestQuestion[]
  /** Set when the student pressed "Nộp bài" (handedIn) or once the deadline passed (settled on reading). */
  finishedAt: Date | null
  handedIn: boolean
  correct: number
  total: number
  score: number | null
  /** The last sign of life of the open page (every 30 s). */
  lastSeenAt?: Date | null
  /** Devices the paper was opened on (random ids made by the app, nothing about the device itself). */
  devices?: string[]
  /** Every time the child left the screen: during which question, for how long (null = not back). */
  aways?: { at: Date; index: number; ms: number | null }[]
  /** The teacher asked aloud after "Nên hỏi lại". Never changes the score. */
  check?: { result: 'knows' | 'doesNot'; at: Date; by: Types.ObjectId } | null
  createdAt: Date
  updatedAt: Date
}

const TestAttemptSchema = new Schema<ITestAttempt>(
  {
    testId: { type: Schema.Types.ObjectId, ref: 'Test', required: true },
    classId: { type: Schema.Types.ObjectId, ref: 'Class', required: true },
    studentId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    startedAt: { type: Date, required: true },
    deadline: { type: Date, required: true },
    questions: {
      type: [{
        _id: false,
        wordId: { type: Schema.Types.ObjectId, default: null },
        word: { type: String, required: true },
        meaning: { type: String, required: true },
        kind: { type: String, enum: TEST_KINDS, required: true },
        options: { type: [String], default: [] },
        given: { type: String, default: null },
        correct: { type: Boolean, default: false },
        answeredAt: { type: Date, default: null },
        msSpent: { type: Number, default: 0, min: 0 },
        pastRight: { type: Number, default: 0 },
        pastWrong: { type: Number, default: 0 },
      }],
      required: true,
    },
    finishedAt: { type: Date, default: null },
    handedIn: { type: Boolean, default: false },
    correct: { type: Number, default: 0, min: 0 },
    total: { type: Number, required: true, min: 0 },
    score: { type: Number, default: null },
    lastSeenAt: { type: Date, default: null },
    devices: { type: [String], default: [] },
    aways: { type: [{ _id: false, at: { type: Date, required: true }, index: { type: Number, required: true }, ms: { type: Number, default: null } }], default: [] },
    check: {
      type: new Schema({
        result: { type: String, enum: ['knows', 'doesNot'], required: true }, at: { type: Date, required: true },
        by: { type: Schema.Types.ObjectId, ref: 'User', required: true },
      }, { _id: false }),
      default: null,
    },
  },
  { timestamps: true },
)
// One attempt per student per test — two "Bắt đầu" at once still make one.
TestAttemptSchema.index({ testId: 1, studentId: 1 }, { unique: true })
TestAttemptSchema.index({ classId: 1, studentId: 1, startedAt: -1 })

export const TestAttempt = model<ITestAttempt>('TestAttempt', TestAttemptSchema)
