/*
 * Sổ Từ — homework reminders only (phase 11). This worker shows the notification the
 * server pushes and opens the app when it is tapped. It caches NOTHING and has no fetch
 * handler, so it can never keep an old version of the app on a phone.
 */
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))

self.addEventListener('push', (event) => {
  let data = {}
  try {
    data = event.data ? event.data.json() : {}
  } catch {
    data = {}
  }
  const title = data.title || 'Sổ Từ'
  event.waitUntil(self.registration.showNotification(title, {
    body: data.body || 'Em có bài tập sắp hết hạn.',
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    tag: 'homework',
    renotify: true,
    data: { url: typeof data.url === 'string' && data.url.startsWith('/') ? data.url : '/app' },
  }))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = (event.notification.data && event.notification.data.url) || '/app'
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    for (const w of windows) {
      if ('focus' in w) {
        await w.focus()
        if ('navigate' in w) await w.navigate(url).catch(() => undefined)
        return
      }
    }
    await self.clients.openWindow(url)
  })())
})
