import axios, { AxiosError, type InternalAxiosRequestConfig } from 'axios'

const baseURL = `${import.meta.env.VITE_API_URL ?? ''}/api`

export const api = axios.create({ baseURL, withCredentials: true, timeout: 20_000 })

let accessToken: string | null = null
export function setAccessToken(token: string | null): void {
  accessToken = token
}

api.interceptors.request.use((config) => {
  if (accessToken) config.headers.Authorization = `Bearer ${accessToken}`
  return config
})

export interface SessionPayload {
  accessToken: string
  user: { id: string; name: string; role: 'teacher' | 'student'; email?: string; username?: string }
}

/**
 * The server accepts each refresh token ONCE (it rotates). Every caller must go
 * through this single in-flight promise — two parallel refreshes would make the
 * second one fail and log the user out.
 */
let refreshing: Promise<SessionPayload | null> | null = null
let onSessionLost: (() => void) | null = null
export function setOnSessionLost(fn: () => void): void {
  onSessionLost = fn
}

export function refreshSession(): Promise<SessionPayload | null> {
  if (!refreshing) {
    refreshing = axios
      .post<{ data: SessionPayload }>(`${baseURL}/auth/refresh`, {}, { withCredentials: true, timeout: 20_000 })
      .then((r) => {
        setAccessToken(r.data.data.accessToken)
        return r.data.data
      })
      .catch((err: AxiosError) => {
        // Only a real "no/expired session" answer ends the session; network errors keep it.
        if (err.response?.status === 401) {
          setAccessToken(null)
          return null
        }
        throw err
      })
      .finally(() => {
        refreshing = null
      })
  }
  return refreshing
}

api.interceptors.response.use(
  (r) => r,
  async (error: AxiosError) => {
    const original = error.config as (InternalAxiosRequestConfig & { _retried?: boolean }) | undefined
    const isAuthCall = original?.url?.startsWith('/auth/')
    if (error.response?.status === 401 && original && !original._retried && !isAuthCall) {
      original._retried = true
      const session = await refreshSession().catch(() => undefined)
      if (session) return api(original)
      if (session === null) onSessionLost?.()
    }
    return Promise.reject(error)
  },
)

/** The server's Vietnamese message, or a generic one. */
export function errorMessage(err: unknown, fallback = 'Có lỗi xảy ra, thử lại nhé.'): string {
  const e = err as AxiosError<{ message?: string }>
  if (e?.response?.data?.message) return e.response.data.message
  if (e?.code === 'ERR_NETWORK' || e?.code === 'ECONNABORTED') return 'Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.'
  return fallback
}
