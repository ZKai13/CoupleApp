import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import ErrorBoundary from './components/ErrorBoundary'
import { registerServiceWorker } from './lib/push'
import { installSheetGestures } from './lib/sheetGestures'
import { installOutbox } from './lib/outbox'
import { applyAccent } from './lib/accent'
import { installStatusBar } from './lib/statusBar'

// 主题颜色:画面出来之前先换好,不会先闪一下默认色
applyAccent()

// 装好在后台收通知的小程序(Service Worker)
registerServiceWorker()

// 所有从下面升起的面板:可以往下拉关掉,按 × 也会滑下去(lib/sheetGestures.js)
installSheetGestures()

// 面板打开、背后变暗时,手机最上面的状态栏也跟着变暗(lib/statusBar.js)
installStatusBar()

// 没网络时记下的东西:有网络了自动补送(lib/outbox.js)
installOutbox()

// app 开着的时候刚好发布了新版本:旧版本要的页面文件已经不在了,下载会失败。
// 这时重新载入一次,换成新版本(10 秒内只重来一次,免得一直重新载入)
window.addEventListener('vite:preloadError', (event) => {
  try {
    const last = Number(sessionStorage.getItem('reloadedAt') || 0)
    if (Date.now() - last < 10000) return
    sessionStorage.setItem('reloadedAt', String(Date.now()))
  } catch {
    // 存不了就直接重新载入
  }
  event.preventDefault()
  window.location.reload()
})

createRoot(document.getElementById('root')).render(
  <StrictMode>
    {/* 安全网:哪里出错都不会整个黑屏 */}
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
)
