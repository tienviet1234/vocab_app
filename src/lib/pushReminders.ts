/**
 * Homework reminders on the phone (Web Push, phase 11). The service worker (public/sw.js)
 * only shows the notification — it caches nothing. The server sends a short text with no
 * name and no homework content (server/src/services/homeworkJobs.ts).
 *
 * iPhone / iPad: Safari allows it only for an app added to the home screen (iOS 16.4+).
 */
import { pushService } from './homeworkService'

export type PushState = 'unsupported' | 'needsInstall' | 'denied' | 'off' | 'on'

/** VAPID public key (base64url) → bytes for PushManager.subscribe. */
export function base64UrlToBytes(value: string): Uint8Array<ArrayBuffer> {
  const base64 = (value + '='.repeat((4 - (value.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(base64)
  const out = new Uint8Array(new ArrayBuffer(raw.length))
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
  return out
}

const isIos = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
const isStandalone = () => window.matchMedia?.('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true
const hasPush = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

async function existingSubscription(): Promise<PushSubscription | null> {
  const reg = await navigator.serviceWorker.getRegistration('/')
  return (await reg?.pushManager.getSubscription()) ?? null
}

export async function pushState(): Promise<PushState> {
  if (!hasPush()) return isIos() && !isStandalone() ? 'needsInstall' : 'unsupported'
  if (Notification.permission === 'denied') return 'denied'
  if (Notification.permission !== 'granted') return 'off'
  return (await existingSubscription()) ? 'on' : 'off'
}

/** Ask permission (must run from a tap), subscribe, tell the server. */
export async function turnPushOn(publicKey: string): Promise<PushState> {
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') return permission === 'denied' ? 'denied' : 'off'
  await navigator.serviceWorker.register('/sw.js', { scope: '/' })
  const reg = await navigator.serviceWorker.ready
  const sub = (await reg.pushManager.getSubscription()) ?? await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64UrlToBytes(publicKey) })
  const json = sub.toJSON() as { endpoint?: string; keys?: { p256dh?: string; auth?: string } }
  if (!json.endpoint || !json.keys?.p256dh || !json.keys.auth) throw new Error('Máy này chưa bật được nhắc. Thử lại sau nhé.')
  await pushService.subscribe({ endpoint: json.endpoint, keys: { p256dh: json.keys.p256dh, auth: json.keys.auth } })
  return 'on'
}

export async function turnPushOff(): Promise<PushState> {
  const sub = await existingSubscription()
  if (sub) {
    await pushService.unsubscribe(sub.endpoint)
    await sub.unsubscribe()
  }
  return 'off'
}

/**
 * On sign-out (a phone shared by brothers and sisters): stop this device getting the
 * signed-out student's reminders. Runs before the token is dropped; never blocks sign-out.
 */
export async function forgetPushOnThisDevice(): Promise<void> {
  try {
    if (!hasPush()) return
    const sub = await existingSubscription()
    if (!sub) return
    await pushService.unsubscribe(sub.endpoint).catch(() => undefined)
    await sub.unsubscribe()
  } catch { /* nothing to undo: sign-out goes on */ }
}
