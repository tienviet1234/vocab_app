import { api } from './api'
import type { DailyGoal, GoalDay, LeaderRow } from '../../server/src/utils/pointsRules'
import type { YardKid } from '../../server/src/utils/yardRules'

export interface Leaderboard {
  /** Off = the teacher hid it; students then get no rows. */
  on: boolean
  today: string
  weekStart: string
  /** The signed-in student's id (null for the teacher). */
  me: string | null
  students: LeaderRow[]
}
/** "Sân lớp": off = the teacher hid the class board; students then get nobody. */
export interface Yard { on: boolean; today: string; me: string | null; kids: YardKid[] }
export interface MyPoints { today: string; goal: DailyGoal; todayPoints: number; total: number; week: GoalDay[] }

const data = <T,>(p: Promise<{ data: { data: T } }>) => p.then((r) => r.data.data)

export const pointsService = {
  leaderboard: (classId: string) => data<Leaderboard>(api.get(`/classes/${classId}/leaderboard`)),
  yard: (classId: string) => data<Yard>(api.get(`/classes/${classId}/yard`)),
  mine: () => data<MyPoints>(api.get('/me/points')),
  setGoal: (goal: DailyGoal) => data<{ goal: DailyGoal }>(api.put('/me/daily-goal', { goal })),
}
