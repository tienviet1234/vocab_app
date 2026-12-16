import { api, type SessionPayload } from './api'
import type { PictureId } from '../../server/src/utils/familyRules'

const data = <T,>(p: Promise<{ data: { data: T } }>) => p.then((r) => r.data.data)

export interface FamilySignUpBody {
  joinCode: string
  childName: string
  picture: PictureId
  username?: string
  password?: string
  sameNameOk?: boolean
}
export interface FamilySignUpResult {
  cardToken: string
  child: { id: string; name: string; shortName: string; username: string }
  joinedClass: { id: string; name: string }
}
export interface IssuedCard { studentId: string; name: string; shortName: string; token: string; hasPicture: boolean }

/** Family sign-up + login cards (server/src/controllers/familyController.ts). Card tokens live only in memory. */
export const familyService = {
  signUp: (body: FamilySignUpBody) => data<FamilySignUpResult>(api.post('/auth/family-signups', body)),
  lookupCard: (token: string) => data<{ id: string; name: string; lockMinutes: number; hasPicture: boolean }>(api.post('/auth/card-lookups', { token })),
  cardLogin: (token: string, picture: PictureId) => data<SessionPayload>(api.post('/auth/card-sessions', { token, picture })),
  issueCards: (classId: string, studentIds: string[]) =>
    data<{ className: string; items: IssuedCard[] }>(api.post(`/classes/${classId}/login-cards`, { studentIds })),
  setPicture: (classId: string, studentId: string, picture: PictureId) =>
    data<{ set: true }>(api.put(`/classes/${classId}/students/${studentId}/picture`, { picture })),
}
