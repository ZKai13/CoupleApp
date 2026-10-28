// Service Worker:在手机后台待命的小程序。app 关着的时候,由它接住通知并显示出来。
// 这里只管通知,不做离线缓存。

// 收到通知:服务器寄来的是 { title, body, url, tag }
self.addEventListener('push', (event) => {
  const data = event.data ? event.data.json() : {}
  event.waitUntil(
    self.registration.showNotification(data.title || '我们的小窝', {
      body: data.body || '',
      icon: '/icon-192.png',
      badge: '/icon-192.png',
      // 同一种通知用同一个 tag:新的会盖掉旧的,不会在锁屏上堆一长串
      tag: data.tag,
      data: { url: data.url || '/' },
    }),
  )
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
