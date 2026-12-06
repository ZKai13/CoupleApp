// Service Worker:在手机后台待命的小程序。app 关着的时候,由它接住通知并显示出来。
// 另外帮忙把 app 的程序文件(/assets/ 里的)和网页本身(index.html)存在手机上,打开 app 时直接用,不用等网络。
// 网页本身:先用手机上存的,同时在背景下载新的存起来 → 发布新版本后,"下一次"打开就是新版本。
// 数据(Supabase)不经过这里,永远是最新的。

const ASSETS = 'assets-v1'
const SHELL = 'shell-v1'
const MAX_FILES = 160 // 存太多就把最早存的删掉(每次发布新版本文件名都会变;一个版本约 70 个文件,留两个版本的量)

// 新版本的 Service Worker 装好就马上接手,不用等 app 全部关掉
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))

// 打开 app(或在 app 里重新整理):先给手机上存的网页,背景再去拿新的。
// 第一次打开(还没存过)或拿不到存的:照常上网拿
self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.mode !== 'navigate' || req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return
  event.respondWith(
    caches.open(SHELL).then(async (cache) => {
      const fresh = fetch(req)
        .then((res) => {
          if (res.ok && res.headers.get('content-type')?.includes('text/html')) cache.put('/', res.clone())
          return res
        })
      const saved = await cache.match('/')
      if (saved) {
        event.waitUntil(fresh.catch(() => {}))
        return saved
      }
      return fresh
    }),
  )
})

// /assets/ 里的文件名带着内容的指纹(比如 index-BEolk0ay.js),内容变了名字就变,
// 所以存过的可以放心一直用:先看手机上有没有,没有才去网络下载,下载完存一份
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url)
  if (event.request.method !== 'GET' || url.origin !== self.location.origin || !url.pathname.startsWith('/assets/')) return

  event.respondWith(
    caches.open(ASSETS).then(async (cache) => {
      const hit = await cache.match(event.request)
      if (hit) return hit
      const res = await fetch(event.request)
      if (res.ok) {
        await cache.put(event.request, res.clone())
        const keys = await cache.keys()
        await Promise.all(keys.slice(0, Math.max(0, keys.length - MAX_FILES)).map((k) => cache.delete(k)))
      }
      return res
    }),
  )
})

// 收到通知:服务器寄来的是 { title, body, url, tag, badge }
self.addEventListener('push', (event) => {
  const data = event.data ? event.data.json() : {}
  // 小纸条的通知会带着"还有几张没读":显示在 app 图标右上角的红色数字(iPhone 要 iOS 16.4 以上)
  const badge =
    typeof data.badge === 'number' && self.navigator.setAppBadge ? self.navigator.setAppBadge(data.badge).catch(() => {}) : null
  const show = self.registration.showNotification(data.title || '我们的小窝', {
    body: data.body || '',
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    // 同一种通知用同一个 tag:新的会盖掉旧的,不会在锁屏上堆一长串
    tag: data.tag,
    data: { url: data.url || '/' },
  })
  event.waitUntil(Promise.all([badge, show]))
})

// 点通知:app 已经开着就切过去并跳到对应的页面;没开就打开它
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = event.notification.data?.url || '/'

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      const client = list[0]
      if (client) {
        client.navigate(url)
        return client.focus()
      }
      return self.clients.openWindow(url)
    }),
  )
})
