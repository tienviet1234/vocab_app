import { api } from './api'
import type { Monitoring } from '../../server/src/utils/monitoringRules'
import type { WeeklyChecks } from '@/business/weeklyView'

export type { Monitoring }
export type MonitoringRange = '7' | '14' | '30'

export const monitoringService = {
  get: (classId: string, days: MonitoringRange) =>
    api.get<{ data: Monitoring }>(`/classes/${classId}/monitoring`, { params: { days } }).then((r) => r.data.data),
  /** The weekly check (default: last week) — teacher only. */
  weekly: (classId: string, week?: string) =>
    api.get<{ data: WeeklyChecks }>(`/classes/${classId}/weekly-checks`, { params: week ? { week } : {} }).then((r) => r.data.data),
}
