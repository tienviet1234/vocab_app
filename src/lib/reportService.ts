import { api } from './api'
import type { FullReport, LinkState, ReportData, ReportPeriod, ReportSection } from '../../server/src/utils/reportRules'

export interface ReportLink {
  id: string
  studentId: string
  studentName: string
  token: string
  sections: ReportSection[]
  periodDays: number
  createdAt: string
  expiresAt: string
  revokedAt: string | null
  views: number
  lastViewedAt: string | null
  state: LinkState
}
export interface SharedReport { data: ReportData; sections: ReportSection[]; createdAt: string; expiresAt: string }

const data = <T,>(p: Promise<{ data: { data: T } }>) => p.then((r) => r.data.data)

export const reportService = {
  /** Teacher: everything a report CAN show for one child (pick the parts with pickSections). */
  preview: (classId: string, studentId: string, days: ReportPeriod) => data<FullReport>(api.get(`/classes/${classId}/progress-preview`, { params: { studentId, days } })),
  list: (classId: string) => data<ReportLink[]>(api.get(`/classes/${classId}/progress-reports`)),
  create: (classId: string, body: { studentIds: string[]; days: ReportPeriod; sections: ReportSection[]; note: string }) =>
    data<ReportLink[]>(api.post(`/classes/${classId}/progress-reports`, body)),
  revoke: (id: string) => data<{ id: string }>(api.delete(`/progress-reports/${id}`)),
  /** Parent (no account): the page behind the link. */
  shared: (token: string) => data<SharedReport>(api.get(`/shared-reports/${token}`)),
}
