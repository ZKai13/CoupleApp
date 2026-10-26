import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import './TabBar.css'

// 底部的按钮们。soon: true 的是还没做的,按了没反应(现在没有)
// also:这个按钮"管辖"的其他页面。比如在购物清单页,"更多"也要亮着
const TABS = [
  { to: '/', icon: '🏠', label: '首页' },
  { to: '/expenses', icon: '💰', label: '记账' },
  { to: '/notes', icon: '💌', label: '小纸条' },
  { to: '/more', icon: '➕', label: '更多', also: ['/shopping', '/anniversary', '/feedback'] },
]

function TabBar() {
  const [unread, setUnread] = useState(0)
  // 换页面时 pathname 会变,拿它来触发"重新数一次未读"
  const { pathname } = useLocation()
  // ref 像一根"绳子",让我们能抓到真正的 <nav> 元素
  const navRef = useRef(null)

  // 换页面后,把亮着的那颗按钮滑到中间,免得它藏在看不见的那一边
  useEffect(() => {
    const nav = navRef.current
    const active = nav?.querySelector('.tab-bar-item.active')
    if (!nav || !active) return
    const target = active.offsetLeft - (nav.clientWidth - active.clientWidth) / 2
    nav.scrollTo({ left: target, behavior: 'smooth' })
  }, [pathname])

  useEffect(() => {
    function loadUnread() {
      supabase.rpc('unread_notes_count').then(({ data }) => setUnread(data ?? 0))
    }

    loadUnread()

    // 对方发了新纸条时马上更新红点
    const channel = supabase
      .channel('tabbar_notes_changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notes' }, loadUnread)
      .subscribe()

    // 小纸条页面记好"已读"之后会发这个通知,收到就重新数一次
    window.addEventListener('notes-seen', loadUnread)

    return () => {
      supabase.removeChannel(channel)
      window.removeEventListener('notes-seen', loadUnread)
    }
  }, [pathname])

  return (
    <nav className="tab-bar" ref={navRef}>
      {TABS.map((tab) => {
        const content = (
          <>
            <span className="tab-bar-icon">
              {tab.icon}
              {tab.to === '/notes' && unread > 0 && pathname !== '/notes' && (
                <span className="tab-bar-dot" aria-label={`${unread} 张未读`}>
                  {unread > 99 ? '99+' : unread}
                </span>
              )}
            </span>
            <span className="tab-bar-label">{tab.label}</span>
          </>
        )

        // 还没做的功能:普通的 div,不是链接,所以按了没反应
        if (tab.soon) {
          return (
            <div key={tab.to} className="tab-bar-item" aria-disabled="true">
              {content}
            </div>
          )
        }

        const paths = [tab.to, ...(tab.also ?? [])]
        const active = paths.includes(pathname)
        return (
          <Link key={tab.to} to={tab.to} className={`tab-bar-item${active ? ' active' : ''}`}>
            {content}
          </Link>
        )
      })}
    </nav>
  )
}

export default TabBar
