import { api } from './api'
import type { Monitoring } from '../../server/src/utils/monitoringRules'

export type { Monitoring }
export type MonitoringRange = '7' | '14' | '30'

export const monitoringService = {
  get: (classId: string, days: MonitoringRange) =>
    api.get<{ data: Monitoring }>(`/classes/${classId}/monitoring`, { params: { days } }).then((r) => r.data.data),
}
