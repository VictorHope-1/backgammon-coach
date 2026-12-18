// Service worker for the installed app (Android, iPhone, desktop).
// - The app itself (HTML, JS, CSS, icons) and the puzzle library are cached, so
//   puzzles, past reviews and the library work with no connection.
// - Accounts (/api) and the gnubg engine (/engine) always go to the network.
const VERSION = 'v3'
const SHELL = `shell-${VERSION}`
const DATA = `data-${VERSION}`
const PRECACHE = ['/', '/manifest.webmanifest', '/favicon.svg', '/icon-192.png', '/puzzles/library.json']

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()))
})

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== SHELL && k !== DATA).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (e) => {
  const req = e.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== location.origin) return
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/engine/') || url.pathname === '/healthz') return
  // the Android download page and file: always fresh, and far too big to cache
  if (url.pathname === '/android' || url.pathname.startsWith('/android/')) return

  // pages: network first, so a new version shows up straight away; cached copy offline
  if (req.mode === 'navigate' && url.pathname === '/') {
    e.respondWith(
      fetch(req)
        .then((r) => {
          const copy = r.clone()
          caches.open(SHELL).then((c) => c.put('/', copy))
          return r
        })
        .catch(() => caches.match('/')),
    )
    return
  }

  // hashed build files never change: cache first
  if (url.pathname.startsWith('/assets/')) {
    e.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((r) => {
            if (r.ok) {
              const copy = r.clone()
              caches.open(SHELL).then((c) => c.put(req, copy))
            }
            return r
          }),
      ),
    )
    return
  }

  // everything else (puzzle library, icons): serve the cached copy, refresh it in the background
  e.respondWith(
    caches.open(DATA).then(async (c) => {
      const hit = (await c.match(req)) || (await caches.match(req))
      const fresh = fetch(req)
        .then((r) => {
          if (r.ok) c.put(req, r.clone())
          return r
        })
        .catch(() => hit)
      return hit || fresh
    }),
  )
})

// Turn reminders for friend games (server/push.mjs). Clicking one opens the game,
// reusing an open window of the app if there is one.
self.addEventListener('push', (e) => {
  let m = {}
  try {
    m = e.data ? e.data.json() : {}
  } catch {
    m = { title: 'Gammonly', body: e.data ? e.data.text() : '' }
  }
  e.waitUntil(
    self.registration.showNotification(m.title || 'Gammonly', {
      body: m.body || '',
      tag: m.tag,
      renotify: !!m.tag,
      icon: '/icon-192.png',
      badge: '/icon-192.png',
      data: { url: m.url || '/' },
    }),
  )
})

self.addEventListener('notificationclick', (e) => {
  e.notification.close()
  const url = new URL(e.notification.data?.url || '/', self.location.origin).href
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if (new URL(c.url).origin === self.location.origin && 'focus' in c) {
          c.navigate(url).catch(() => {})
          return c.focus()
        }
      }
      return self.clients.openWindow(url)
    }),
  )
})
