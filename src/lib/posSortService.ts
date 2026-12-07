import { api } from './api'
import type { SortItem } from '@/business/posSortSession'
import type { PosCode } from '../../server/src/utils/dictionaryRules'
import type { SortReport } from '../../server/src/utils/posSortRules'

export interface SortRoundData { boxes: PosCode[]; skipped: number; items: SortItem[] }
export type SortReportData = SortReport & { unsortable: { count: number; examples: string[] } }

const data = <T,>(p: Promise<{ data: { data: T } }>) => p.then((r) => r.data.data)

export const posSortService = {
  /** A lesson day's round, or the words the student last sorted wrong. */
  items: (classId: string, opts: { date: string } | { mode: 'mistakes' }) =>
    data<SortRoundData>(api.get(`/classes/${classId}/pos-sort-items`, { params: opts })),
  report: (classId: string, days: '7' | '14' | '30') =>
    data<SortReportData>(api.get(`/classes/${classId}/pos-sort-report`, { params: { days } })),
}
