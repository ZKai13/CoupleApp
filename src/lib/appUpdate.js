// 有新版本了没:看网上的网页(index.html)用的主程序文件名,和手机上现在跑的一不一样。
// 每次发布,主程序的文件名(/assets/index-xxxx.js)都会变,所以名字不同 = 有新版本
// (配合 public/sw.js:手机上存着旧的网页,按"刷新"时先把新的存进去,再重新载入)

const CHECK_EVERY = 5 * 60 * 1000 // 最多 5 分钟看一次
let lastCheck = 0

// 从网页的 HTML 找主程序文件名:"/assets/index-BEolk0ay.js";找不到 = null
export function entryOf(html) {
  return html.match(/\/assets\/index-[\w-]+\.js/)?.[0] ?? null
}

// 有新版本:回传网上那份网页(按刷新时要存进手机);没有、看不了(没网络、开发模式):null
export async function checkForUpdate() {
  const current = document.querySelector('script[type="module"][src*="/assets/index-"]')?.getAttribute('src')
  if (!current) return null // 开发模式(npm run dev)没有打包好的文件名,不用看
  const now = Date.now()
  if (now - lastCheck < CHECK_EVERY) return null
  lastCheck = now
  try {
    const res = await fetch('/', { cache: 'no-store' })
    if (!res.ok) return null
    const next = entryOf(await res.clone().text())
    return next && next !== entryOf(current) ? res : null
  } catch {
    return null
  }
}

// 按"刷新":把新的网页存进手机(不然 Service Worker 会先给旧的),再重新载入
export async function applyUpdate(res) {
  try {
    const cache = await caches.open('shell-v1')
    await cache.put('/', res)
  } catch {
    // 存不了也没关系:重新载入一次,下次打开一样会是新的
  }
  window.location.reload()
}
