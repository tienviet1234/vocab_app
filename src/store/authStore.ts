import { create } from 'zustand'
import { api, refreshSession, setAccessToken, type SessionPayload } from '@/lib/api'
import { forgetPushOnThisDevice } from '@/lib/pushReminders'

type User = SessionPayload['user']

interface AuthState {
  user: User | null
  /** true until the first refresh attempt on app start has finished. */
  booting: boolean
  boot: () => Promise<void>
  signIn: (payload: SessionPayload) => void
  signOut: () => Promise<void>
  clear: () => void
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  booting: true,
  boot: async () => {
    try {
      const session = await refreshSession()
      set({ user: session?.user ?? null, booting: false })
    } catch {
      // Server unreachable (Render cold start / offline): show login, user can retry.
      set({ user: null, booting: false })
    }
  },
  signIn: (payload) => {
    setAccessToken(payload.accessToken)
    set({ user: payload.user })
  },
  signOut: async () => {
    // While still signed in: this device stops getting the student's homework reminders.
    await forgetPushOnThisDevice()
    await api.delete('/auth/sessions').catch(() => undefined)
    setAccessToken(null)
    set({ user: null })
  },
  clear: () => {
    setAccessToken(null)
    set({ user: null })
  },
}))
