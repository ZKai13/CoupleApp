// Service Worker:在手机后台待命的小程序。app 关着的时候,由它接住通知并显示出来。
// 另外帮忙把 app 的程序文件(/assets/ 里的)存在手机上,下次打开直接用,不用再下载。
// 网页本身(index.html)和数据都不存,永远拿最新的。

const ASSETS = 'assets-v1'
const MAX_FILES = 80 // 存太多就把最早存的删掉(每次发布新版本文件名都会变,旧的用不到了)

// 新版本的 Service Worker 装好就马上接手,不用等 app 全部关掉
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))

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
