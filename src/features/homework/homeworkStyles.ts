import { C } from '@/constants/colors'
import type { CellTone } from '@/business/homeworkView'
import type { Urgency } from '../../../server/src/utils/homeworkRules'

/** Board cells: mint = done, sun = late, lilac = waiting for the teacher, white dashed = nothing yet. */
export const TONE: Record<CellTone, { background: string; color: string; border: string }> = {
  done: { background: C.mintSoft, color: C.mintInk, border: `2px solid ${C.mintSoft}` },
  late: { background: C.sunSoft, color: C.ink, border: `2px solid ${C.sunSoft}` },
  waiting: { background: C.brandSoft, color: C.brand, border: `2px solid ${C.brandSoft}` },
  missing: { background: C.white, color: C.muted, border: `2px dashed ${C.line}` },
  overdue: { background: C.coralSoft, color: C.ink, border: `2px dashed ${C.coral}` },
}

/** Due chip / the student's reminder card. */
export const URGENCY: Record<Urgency, { background: string; color: string; accent: string }> = {
  overdue: { background: C.coralSoft, color: C.ink, accent: C.coral },
  soon: { background: C.sunSoft, color: C.ink, accent: C.sun },
  later: { background: C.brandSoft, color: C.brand, accent: C.brand },
}
