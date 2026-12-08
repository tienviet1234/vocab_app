import { api } from './api'
import type { DailyGoal, GoalDay, LeaderRow } from '../../server/src/utils/pointsRules'

export interface Leaderboard {
  /** Off = the teacher hid it; students then get no rows. */
  on: boolean
  today: string
  weekStart: string
  /** The signed-in student's id (null for the teacher). */
  me: string | null
  students: LeaderRow[]
}
export interface MyPoints { today: string; goal: DailyGoal; todayPoints: number; total: number; week: GoalDay[] }

const data = <T,>(p: Promise<{ data: { data: T } }>) => p.then((r) => r.data.data)

export const pointsService = {
  leaderboard: (classId: string) => data<Leaderboard>(api.get(`/classes/${classId}/leaderboard`)),
  mine: () => data<MyPoints>(api.get('/me/points')),
  setGoal: (goal: DailyGoal) => data<{ goal: DailyGoal }>(api.put('/me/daily-goal', { goal })),
}
