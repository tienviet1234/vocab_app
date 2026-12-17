import { Router } from 'express'
import { env } from '../config/env.js'
import rateLimit from 'express-rate-limit'
import { authenticate, requireRole } from '../middleware/auth.js'
import { validate } from '../middleware/validate.js'
import * as auth from '../controllers/authController.js'
import * as classes from '../controllers/classController.js'
import * as vocab from '../controllers/vocabController.js'
import * as study from '../controllers/studyController.js'
import * as boxes from '../controllers/boxController.js'
import * as monitoring from '../controllers/monitoringController.js'
import * as dictionary from '../controllers/dictionaryController.js'
import * as posSort from '../controllers/posSortController.js'
import * as groups from '../controllers/groupController.js'
import * as speed from '../controllers/speedController.js'
import * as points from '../controllers/pointsController.js'
import * as images from '../controllers/wordImageController.js'
import * as homework from '../controllers/homeworkController.js'
import * as push from '../controllers/pushController.js'
import * as reports from '../controllers/reportController.js'
import * as evidence from '../controllers/evidenceController.js'
import * as tests from '../controllers/testController.js'
import * as room from '../controllers/testRoomController.js'
import * as family from '../controllers/familyController.js'
import * as yard from '../controllers/yardController.js'
import * as weekly from '../controllers/weeklyController.js'
import * as selfStudy from '../controllers/selfStudyController.js'
import {
  classCreateBody, classStudentParams, classUpdateBody, idParams, joinBody, joinCodeParams,
  loginBody, registerTeacherBody, resetPasswordBody,
  cardLoginBody, cardLookupBody, familySignUpBody, issueCardsBody, pictureBody,
  groupCreateBody, groupListQuery, groupUpdateBody, groupWordParams, groupWordsBody, posSortAnswerBody, posSortItemsQuery, speedRoundBody, dailyGoalBody, wordImageBody, wordImageQuery, emojiFillBody,
  assignmentListQuery, assignmentCreateBody, assignmentBundleBody, reportPreviewQuery, reportCreateBody, reportTokenParams, assignmentUpdateBody, boardQuery, submissionPhotoBody, handInBody, gradeBody, photoQuery,
  pushSubscribeBody, pushUnsubscribeQuery, avatarFrameBody,
  dictionaryFillBody, dictionaryQuery, vocabCreateBody, vocabDaysQuery, vocabListQuery, vocabUpdateBody, studyItemsQuery, reviewBody, activityLogQuery, studentRecordQuery, studentAnswersQuery, monitoringQuery, weeklyChecksQuery,
  testCreateBody, testUpdateBody, testAnswerParams, testAnswerBody, testStartBody, testPresenceBody, testCheckBody,
  roomCodeBody, roomTicketBody, roomLoginBody, roomLetInBody,
  goalCreateBody, goalStopBody, selfWorkBody, selfReviewBody,
} from '../schemas/index.js'
import { loginAttemptKey } from '../utils/accountRules.js'

// A whole class often signs up from ONE school wifi (one IP): keep the general
// limit generous, count only FAILED logins strictly.
const tooFast = { success: false, code: 'RATE_LIMIT', message: 'Thao tác nhanh quá, đợi vài phút rồi thử lại nhé.' }
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: env.AUTH_RATE_LIMIT, standardHeaders: true, legacyHeaders: false, message: tooFast })
const failedLoginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, limit: 40, skipSuccessfulRequests: true, standardHeaders: true, legacyHeaders: false,
  message: { success: false, code: 'RATE_LIMIT', message: 'Đăng nhập sai quá nhiều lần, thử lại sau 15 phút.' },
})
// Per ACCOUNT, independent of IP: a caller can fake the IP the server sees (see
// loginAttemptKey), so this is what actually stops password guessing on one account.
const failedLoginPerAccountLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, limit: 10, skipSuccessfulRequests: true, standardHeaders: true, legacyHeaders: false,
  keyGenerator: (req) => loginAttemptKey((req.body as { identifier?: unknown } | undefined)?.identifier),
  message: { success: false, code: 'RATE_LIMIT', message: 'Tài khoản này nhập sai mật khẩu quá nhiều lần, thử lại sau 15 phút.' },
})
// A parent's link has no account behind it: keep guessing pointless (the token is 144 random bits anyway).
const sharedReportLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 120, standardHeaders: true, legacyHeaders: false, message: tooFast })
const joinPreviewLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 120, standardHeaders: true, legacyHeaders: false, message: tooFast })

// A 6-digit code that lives a minute: only WRONG ones are counted (a whole class scans from one wifi).
const wrongRoomCodeLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, limit: 60, skipSuccessfulRequests: true, standardHeaders: true, legacyHeaders: false,
  message: { success: false, code: 'RATE_LIMIT', message: 'Nhập sai mã quá nhiều lần. Em nhờ cô nhé.' },
})

export const apiRouter = Router()

apiRouter.use('/auth', authLimiter)
apiRouter.post('/auth/teachers', validate({ body: registerTeacherBody }), auth.registerTeacher)
// Children's accounts are opened by a parent from the class QR (familyController) — no self sign-up.
apiRouter.post('/auth/family-signups', validate({ body: familySignUpBody }), family.familySignUp)
apiRouter.post('/auth/card-lookups', validate({ body: cardLookupBody }), family.cardLookup)
apiRouter.post('/auth/card-sessions', validate({ body: cardLoginBody }), family.cardLogin)
apiRouter.post('/auth/sessions', failedLoginLimiter, failedLoginPerAccountLimiter, validate({ body: loginBody }), auth.login)
apiRouter.delete('/auth/sessions', auth.logout)
apiRouter.post('/auth/refresh', auth.refresh)
apiRouter.get('/auth/me', authenticate, auth.me)

apiRouter.get('/join-codes/:code', joinPreviewLimiter, validate({ params: joinCodeParams }), classes.previewJoinCode)
apiRouter.post('/class-memberships', authenticate, requireRole('student'), validate({ body: joinBody }), classes.joinClass)

apiRouter.get('/classes', authenticate, classes.listClasses)
apiRouter.post('/classes', authenticate, requireRole('teacher'), validate({ body: classCreateBody }), classes.createClass)
apiRouter.get('/classes/:id', authenticate, validate({ params: idParams }), classes.getClass)
apiRouter.put('/classes/:id', authenticate, requireRole('teacher'), validate({ params: idParams, body: classUpdateBody }), classes.updateClass)
apiRouter.post('/classes/:id/login-cards', authenticate, requireRole('teacher'), validate({ params: idParams, body: issueCardsBody }), family.issueCards)
apiRouter.put('/classes/:id/students/:studentId/picture', authenticate, requireRole('teacher'), validate({ params: classStudentParams, body: pictureBody }), family.setPicture)
apiRouter.post('/classes/:id/join-code', authenticate, requireRole('teacher'), validate({ params: idParams }), classes.regenerateJoinCode)
apiRouter.delete('/classes/:id/students/:studentId', authenticate, requireRole('teacher'), validate({ params: classStudentParams }), classes.removeStudent)
apiRouter.put(
  '/classes/:id/students/:studentId/password', authenticate, requireRole('teacher'),
  validate({ params: classStudentParams, body: resetPasswordBody }), classes.resetStudentPassword,
)

// Vocabulary by lesson day. Who may read/write which list is decided per request
// (utils/vocabRules.ts): students write only their own notebook.
apiRouter.get('/classes/:id/vocab-days', authenticate, validate({ params: idParams, query: vocabDaysQuery }), vocab.listVocabDays)
apiRouter.get('/vocab-words', authenticate, validate({ query: vocabListQuery }), vocab.listVocabWords)
apiRouter.post('/vocab-words', authenticate, validate({ body: vocabCreateBody }), vocab.createVocabWords)
apiRouter.put('/vocab-words/:id', authenticate, validate({ params: idParams, body: vocabUpdateBody }), vocab.updateVocabWord)
apiRouter.delete('/vocab-words/:id', authenticate, validate({ params: idParams }), vocab.deleteVocabWord)

// Pictures for words (utils/imageRules.ts): the class's teacher only. Pictures are kept in
// this app's database; the <img> address is signed (no login header on an <img>).
apiRouter.put('/vocab-words/:id/image', authenticate, requireRole('teacher'), validate({ params: idParams, body: wordImageBody }), images.setWordImage)
apiRouter.delete('/vocab-words/:id/image', authenticate, requireRole('teacher'), validate({ params: idParams }), images.removeWordImage)
apiRouter.post('/classes/:id/emoji-fills', authenticate, requireRole('teacher'), validate({ params: idParams, body: emojiFillBody }), images.fillEmoji)
apiRouter.get('/word-images/:id', validate({ params: idParams, query: wordImageQuery }), images.getWordImage)

// Pronunciation + part of speech from the built-in dictionary (data/dictionary.tsv.gz):
// nothing is sent to an outside service. A fill writes ONLY empty fields.
apiRouter.get('/dictionary-entries', authenticate, validate({ query: dictionaryQuery }), dictionary.lookupEntries)
apiRouter.post('/classes/:id/dictionary-fills', authenticate, validate({ params: idParams, body: dictionaryFillBody }), dictionary.fillClassWords)

// Study (students only): sessions, answers, own progress. The server schedules
// reviews (utils/srsRules.ts); the client only reports right/wrong.
apiRouter.get('/classes/:id/study-items', authenticate, requireRole('student'), validate({ params: idParams, query: studyItemsQuery }), study.studyItems)
apiRouter.get('/classes/:id/my-progress', authenticate, requireRole('student'), validate({ params: idParams }), study.myProgress)
apiRouter.post('/reviews', authenticate, requireRole('student'), validate({ body: reviewBody }), study.createReview)

// "Ôn nhanh 60 giây": the server grades every answer again (utils/speedRules.ts); no Leitner box changes.
apiRouter.get('/classes/:id/speed-review', authenticate, requireRole('student'), validate({ params: idParams }), speed.speedReview)
apiRouter.post('/speed-rounds', authenticate, requireRole('student'), validate({ body: speedRoundBody }), speed.createSpeedRound)

// ⭐ points (worked out from the answers, utils/pointsRules.ts), daily goal, class leaderboard.
apiRouter.get('/classes/:id/leaderboard', authenticate, validate({ params: idParams }), points.leaderboard)
// "Sân lớp": the class's mascots + app-written good news of today (utils/yardRules.ts).
apiRouter.get('/classes/:id/yard', authenticate, validate({ params: idParams }), yard.yard)
apiRouter.get('/me/points', authenticate, requireRole('student'), points.myPoints)
apiRouter.put('/me/daily-goal', authenticate, requireRole('student'), validate({ body: dailyGoalBody }), points.setDailyGoal)

// Blind boxes (students only). Earned by learning only — no purchase route exists.
apiRouter.get('/boxes', authenticate, requireRole('student'), boxes.listBoxes)
apiRouter.put('/me/avatar-frame', authenticate, requireRole('student'), validate({ body: avatarFrameBody }), boxes.setAvatarFrame)
apiRouter.post('/boxes/:id/opening', authenticate, requireRole('student'), validate({ params: idParams }), boxes.openBox)

// "Xếp loại từ": the server grades every answer (utils/posSortRules.ts); the class's
// teacher sees the results. Boxes are set with PUT /classes/:id { posBoxes }.
apiRouter.get('/classes/:id/pos-sort-items', authenticate, requireRole('student'), validate({ params: idParams, query: posSortItemsQuery }), posSort.posSortItems)
apiRouter.post('/pos-sort-answers', authenticate, requireRole('student'), validate({ body: posSortAnswerBody }), posSort.createPosSortAnswer)
apiRouter.get('/classes/:id/pos-sort-report', authenticate, requireRole('teacher'), validate({ params: idParams, query: monitoringQuery }), posSort.posSortReport)

// A student's own word groups (utils/groupRules.ts): only the student changes them, the teacher looks.
apiRouter.get('/word-groups', authenticate, validate({ query: groupListQuery }), groups.listGroups)
apiRouter.post('/word-groups', authenticate, validate({ body: groupCreateBody }), groups.createGroup)
apiRouter.put('/word-groups/:id', authenticate, validate({ params: idParams, body: groupUpdateBody }), groups.updateGroup)
apiRouter.delete('/word-groups/:id', authenticate, validate({ params: idParams }), groups.deleteGroup)
apiRouter.post('/word-groups/:id/words', authenticate, validate({ params: idParams, body: groupWordsBody }), groups.addGroupWords)
apiRouter.delete('/word-groups/:id/words/:wordId', authenticate, validate({ params: groupWordParams }), groups.removeGroupWord)

// Homework (utils/homeworkRules.ts): the class's teacher gives it per lesson day; the
// automatic kinds are worked out from the answers, photo / sentences are handed in and graded.
apiRouter.get('/classes/:id/assignments', authenticate, validate({ params: idParams, query: assignmentListQuery }), homework.listAssignments)
apiRouter.post('/classes/:id/assignments', authenticate, requireRole('teacher'), validate({ params: idParams, body: assignmentBundleBody }), homework.createAssignmentBundle)
apiRouter.get('/classes/:id/homework-followups', authenticate, requireRole('teacher'), validate({ params: idParams }), homework.homeworkFollowUpList)
apiRouter.get('/classes/:id/activity-logs', authenticate, requireRole('teacher'), validate({ params: idParams, query: activityLogQuery }), evidence.listActivityLogs)
apiRouter.get('/classes/:id/students/:studentId/record', authenticate, requireRole('teacher'), validate({ params: classStudentParams, query: studentRecordQuery }), evidence.studentRecord)
apiRouter.get('/classes/:id/students/:studentId/answers', authenticate, requireRole('teacher'), validate({ params: classStudentParams, query: studentAnswersQuery }), evidence.studentAnswers)

// "⏱️ Bài kiểm tra" (utils/testRules.ts): the teacher sets it, each student has one attempt;
// the server makes each paper, keeps the clock and grades every answer.
apiRouter.get('/classes/:id/tests', authenticate, validate({ params: idParams }), tests.listTests)
apiRouter.post('/classes/:id/tests', authenticate, requireRole('teacher'), validate({ params: idParams, body: testCreateBody }), tests.createTest)
apiRouter.get('/tests/:id/results', authenticate, requireRole('teacher'), validate({ params: idParams }), tests.testResults)
apiRouter.patch('/tests/:id', authenticate, requireRole('teacher'), validate({ params: idParams, body: testUpdateBody }), tests.updateTest)
apiRouter.delete('/tests/:id', authenticate, requireRole('teacher'), validate({ params: idParams }), tests.deleteTest)
apiRouter.post('/tests/:id/attempts', authenticate, requireRole('student'), validate({ params: idParams, body: testStartBody }), tests.startAttempt)
apiRouter.put('/tests/:id/students/:studentId/check', authenticate, requireRole('teacher'), validate({ params: classStudentParams, body: testCheckBody }), tests.checkAttempt)
apiRouter.post('/test-attempts/:id/presence', authenticate, requireRole('student'), validate({ params: idParams, body: testPresenceBody }), tests.presence)
// "📺 Kiểm tra tại lớp" (utils/roomRules.ts): a code that changes every 30 s, a waiting room, one start for all.
apiRouter.get('/tests/:id/room', authenticate, requireRole('teacher'), validate({ params: idParams }), room.roomBoard)
apiRouter.post('/tests/:id/room-start', authenticate, requireRole('teacher'), validate({ params: idParams }), room.startRoom)
apiRouter.post('/tests/:id/room-entries', authenticate, requireRole('teacher'), validate({ params: idParams, body: roomLetInBody }), room.letIn)
apiRouter.post('/room-codes', wrongRoomCodeLimiter, validate({ body: roomCodeBody }), room.openTicket)
apiRouter.post('/room-entries', authenticate, requireRole('student'), validate({ body: roomTicketBody }), room.joinRoom)
apiRouter.post('/auth/room-sessions', validate({ body: roomLoginBody }), room.roomLogin)
apiRouter.get('/test-attempts/:id', authenticate, requireRole('student'), validate({ params: idParams }), tests.getAttempt)
apiRouter.put('/test-attempts/:id/answers/:index', authenticate, requireRole('student'), validate({ params: testAnswerParams, body: testAnswerBody }), tests.answerQuestion)
apiRouter.post('/test-attempts/:id/finish', authenticate, requireRole('student'), validate({ params: idParams }), tests.finishAttempt)
apiRouter.get('/classes/:id/homework-board', authenticate, requireRole('teacher'), validate({ params: idParams, query: boardQuery }), homework.homeworkBoard)
apiRouter.get('/me/homework', authenticate, requireRole('student'), homework.myHomework)
apiRouter.post('/assignments', authenticate, requireRole('teacher'), validate({ body: assignmentCreateBody }), homework.createAssignment)
apiRouter.get('/assignments/:id', authenticate, validate({ params: idParams }), homework.getAssignment)
apiRouter.put('/assignments/:id', authenticate, requireRole('teacher'), validate({ params: idParams, body: assignmentUpdateBody }), homework.updateAssignment)
apiRouter.delete('/assignments/:id', authenticate, requireRole('teacher'), validate({ params: idParams }), homework.deleteAssignment)
apiRouter.get('/assignments/:id/submissions', authenticate, requireRole('teacher'), validate({ params: idParams }), homework.listSubmissions)
apiRouter.put('/assignments/:id/submission', authenticate, requireRole('student'), validate({ params: idParams, body: handInBody }), homework.handIn)
apiRouter.post('/assignments/:id/submission-photos', authenticate, requireRole('student'), validate({ params: idParams, body: submissionPhotoBody }), homework.addSubmissionPhoto)
apiRouter.delete('/submission-photos/:id', authenticate, requireRole('student'), validate({ params: idParams }), homework.removeSubmissionPhoto)
apiRouter.get('/submission-photos/:id', validate({ params: idParams, query: photoQuery }), homework.getSubmissionPhoto)
apiRouter.put('/submissions/:id/grade', authenticate, requireRole('teacher'), validate({ params: idParams, body: gradeBody }), homework.gradeSubmission)

// "Em tự học" (utils/promiseRules.ts): goals the student sets, work handed in without being asked.
// The teacher looks and may score; nothing is edited or deleted, no ⭐, no boxes.
apiRouter.get('/classes/:id/goals', authenticate, validate({ params: idParams }), selfStudy.listGoals)
apiRouter.post('/classes/:id/goals', authenticate, requireRole('student'), validate({ params: idParams, body: goalCreateBody }), selfStudy.createGoal)
apiRouter.patch('/goals/:id', authenticate, requireRole('student'), validate({ params: idParams, body: goalStopBody }), selfStudy.stopGoal)
apiRouter.get('/classes/:id/self-works', authenticate, validate({ params: idParams }), selfStudy.listSelfWorks)
apiRouter.post('/classes/:id/self-works', authenticate, requireRole('student'), validate({ params: idParams, body: selfWorkBody }), selfStudy.createSelfWork)
apiRouter.put('/self-works/:id/review', authenticate, requireRole('teacher'), validate({ params: idParams, body: selfReviewBody }), selfStudy.reviewSelfWork)

// Parents' progress report (utils/reportRules.ts): the class's teacher picks child, period and
// parts, and gets one private view-only link per child; parents open it without an account.
apiRouter.get('/classes/:id/progress-preview', authenticate, requireRole('teacher'), validate({ params: idParams, query: reportPreviewQuery }), reports.previewReport)
apiRouter.get('/classes/:id/progress-reports', authenticate, requireRole('teacher'), validate({ params: idParams }), reports.listReports)
apiRouter.post('/classes/:id/progress-reports', authenticate, requireRole('teacher'), validate({ params: idParams, body: reportCreateBody }), reports.createReports)
apiRouter.delete('/progress-reports/:id', authenticate, requireRole('teacher'), validate({ params: idParams }), reports.revokeReport)
apiRouter.get('/shared-reports/:token', sharedReportLimiter, validate({ params: reportTokenParams }), reports.sharedReport)

// Reminders on the phone (Web Push): only a short text, no names or homework content.
apiRouter.get('/push-key', authenticate, push.pushKey)
apiRouter.post('/push-subscriptions', authenticate, requireRole('student'), validate({ body: pushSubscribeBody }), push.subscribe)
apiRouter.delete('/push-subscriptions', authenticate, validate({ query: pushUnsubscribeQuery }), push.unsubscribe)

// Teacher monitoring (own class only, checked in the controller).
apiRouter.get('/classes/:id/monitoring', authenticate, requireRole('teacher'), validate({ params: idParams, query: monitoringQuery }), monitoring.classMonitoring)
apiRouter.get('/classes/:id/weekly-checks', authenticate, requireRole('teacher'), validate({ params: idParams, query: weeklyChecksQuery }), weekly.classWeeklyChecks)
