import { useEffect, useState } from 'react'
import { useOutbox } from '../lib/outbox'
import './OfflineBanner.css'

// 最上面一个小胶囊:没网络时告诉你"记下的东西会自动补送";有网络但还没送完时写"正在送出"
function OfflineBanner() {
  const [online, setOnline] = useState(navigator.onLine)
  const waiting = useOutbox().length

  useEffect(() => {
    const on = () => setOnline(true)
    const off = () => setOnline(false)
    window.addEventListener('online', on)
    window.addEventListener('offline', off)
    return () => {
      window.removeEventListener('online', on)
      window.removeEventListener('offline', off)
    }
  }, [])

  if (online && waiting === 0) return null
  return (
    <div className="offline-banner" role="status">
      {online ? `正在送出 ${waiting} 样…` : waiting > 0 ? `没有网络 · ${waiting} 样等有网络自动送出` : '没有网络 · 记下的东西会自动补送'}
    </div>
  )
}

export default OfflineBanner
