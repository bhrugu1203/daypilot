// Keeps DayPilot working with no internet, and shows reminders when it is closed.
const NAME = 'daypilot-__VERSION__', FILES = '__FILES__'
// Saves an update only when every file arrived and belongs to the same version. Otherwise the working copy stays and it tries again later.
async function install() {
  const got = await Promise.all(FILES.map(async f => { const r = await fetch(new Request(f, { cache: 'reload' })); if (!r.ok || (f !== '/' && /text\/html/.test(r.headers.get('content-type') || ''))) throw new Error('Not ready: ' + f); return [f, r] }))
  const page = await got.find(([f]) => f === '/')[1].clone().text()
  if (!FILES.filter(f => f.startsWith('/assets/')).every(f => page.includes(f))) throw new Error('Not ready: mixed versions')
  const c = await caches.open(NAME); await Promise.all(got.map(([f, r]) => c.put(f, r)))
}
self.addEventListener('install', e => e.waitUntil(install()))
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('daypilot-') && n !== NAME).map(n => caches.delete(n)))).then(() => self.clients.claim())))
self.addEventListener('message', e => { if (e.data === 'update') self.skipWaiting() })
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url)
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/') || u.pathname.startsWith('/cal/')) return
  const key = e.request.mode === 'navigate' ? '/' : u.pathname
  e.respondWith(caches.open(NAME).then(c => c.match(key)).then(r => r || fetch(e.request)))
})
self.addEventListener('push', e => {
  let n = {}; try { n = e.data.json().notification || {} } catch { /* unreadable message: show a plain one */ }
  const url = n.data?.url || n.navigate || '/'
  e.waitUntil(self.registration.showNotification(n.title || 'DayPilot', { body: n.body || 'Open DayPilot to see your reminder.', tag: n.tag, icon: '/icon-192.png', badge: '/icon-192.png', data: { url } }))
})
self.addEventListener('notificationclick', e => {
  e.notification.close(); const url = new URL(e.notification.data?.url || '/', location.origin).href
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async l => { const c = l[0]; if (c) { await c.focus(); c.postMessage({ navigate: url }) } else await self.clients.openWindow(url) }))
})
