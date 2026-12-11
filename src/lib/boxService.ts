import { api } from './api'
import type { BoxTier } from '../../server/src/utils/rewardRules'
import type { Rarity } from '../../server/src/utils/mascots'

export interface Box {
  id: string
  reason: 'dayComplete' | 'streak' | 'homework' | 'homeworkStreak'
  tier: BoxTier
  lessonDate?: string
  streakDays?: number
  classId?: string
  earnedAt: string
  openedAt?: string
  mascotId?: string
  wasNew?: boolean
}

export interface BoxesData {
  today: string
  /** Picture on the leaderboard: rarest opened mascot + the frame worn (null = none). */
  avatar: { mascotId: string | null; frame: string | null }
  unopened: Box[]
  opened: Box[]
  collection: { mascotId: string; count: number; firstAt: string }[]
  streak: { days: number; studiedToday: boolean; toNextBox: number; every: number }
  odds: Record<BoxTier, Record<Rarity, number>>
}

const data = <T,>(p: Promise<{ data: { data: T } }>) => p.then((r) => r.data.data)

export const boxService = {
  list: () => data<BoxesData>(api.get('/boxes')),
  open: (id: string) => data<Box>(api.post(`/boxes/${id}/opening`)),
  /** Wear the frame of a complete mascot set; null takes it off. */
  setFrame: (frame: string | null) => data<{ frame: string | null }>(api.put('/me/avatar-frame', { frame })),
}
