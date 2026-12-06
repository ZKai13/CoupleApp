import { useEffect, useState } from 'react'
import { applyUpdate, checkForUpdate } from '../lib/appUpdate'
import { haptic } from '../lib/haptic'
import './UpdatePrompt.css'

// 发布了新版本:Tab 栏上面出现一条"有新版本了 · 刷新",按了就换成新版本。
// 打开 app 时看一次,之后每次从背景切回来再看(最多 5 分钟一次,lib/appUpdate.js)
function UpdatePrompt() {
  const [update, setUpdate] = useState(null) // 网上那份新的网页;null = 没有新版本
  const [later, setLater] = useState(false) // 按了 ×:这次先不提醒

  useEffect(() => {
    const look = () => {
      if (document.visibilityState !== 'visible') return
      checkForUpdate().then((res) => res && setUpdate(res))
    }
    const timer = setTimeout(look, 3000) // 打开 3 秒后才看:先让首页的资料拿完
    document.addEventListener('visibilitychange', look)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', look)
    }
  }, [])

  if (!update || later) return null
  return (
    <div className="update-prompt" role="status">
      <span className="update-prompt-text">有新版本了</span>
      <button
        className="update-prompt-go"
        onClick={() => {
          haptic()
          applyUpdate(update)
        }}
      >
        刷新
      </button>
      <button className="update-prompt-close" onClick={() => setLater(true)} aria-label="等一下再说">
        <svg width="12" height="12" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <path d="M2 2l10 10M12 2L2 12" />
        </svg>
      </button>
    </div>
  )
}

export default UpdatePrompt
