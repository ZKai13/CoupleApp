import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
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

const TAP_SLOP = 6 // 手指移动不超过 6px,就当成普通点击
const PRESS_SCALE = 1.05 // 按住时底色放大一点点
const SPRING = 'cubic-bezier(0.34, 1.56, 0.64, 1)' // 末尾会"冲过头再弹回来"的曲线
const SPRING_MS = 280

function TabBar() {
  const [unread, setUnread] = useState(0)
  // 换页面时 pathname 会变,拿它来触发"重新数一次未读"
  const { pathname } = useLocation()
  const navigate = useNavigate()

  // ref:抓住真正的网页元素;dragRef 记着"这次手指按下之后"的状态,改它不需要重画画面
  const navRef = useRef(null)
  const pillRef = useRef(null)
  const dragRef = useRef(null)
  // 拖动途中,底色经过哪一格,那一格的图标就先亮起来
  const [previewIndex, setPreviewIndex] = useState(null)

  const activeIndex = TABS.findIndex((tab) => [tab.to, ...(tab.also ?? [])].includes(pathname))
  const shownIndex = previewIndex ?? activeIndex

  // 相邻两格之间的距离(像素)。用量的,所以屏幕多宽都准
  function getStep() {
    const items = navRef.current.querySelectorAll('.tab-bar-item')
    return items[1].offsetLeft - items[0].offsetLeft
  }

  // 只改 transform(不改 left),手机上动画才顺滑。ms 为 0 就是"立刻跟手,不要动画"
  function movePill(x, scale, ms, easing) {
    const pill = pillRef.current
    pill.style.transition = ms ? `transform ${ms}ms ${easing}` : 'none'
    pill.style.transform = `translateX(${x}px) scale(${scale})`
  }

  function springMs() {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : SPRING_MS
  }

  // 页面换了(点击、后退等),底色就滑到对应那一格;第一次显示时直接放好,不播动画
  useLayoutEffect(() => {
    if (dragRef.current) return
    const pill = pillRef.current
    const first = !pill.dataset.ready
    pill.dataset.ready = '1'
    movePill(Math.max(activeIndex, 0) * getStep(), 1, first ? 0 : springMs(), SPRING)
  }, [activeIndex])

  // 转屏/改变窗口大小后,按钮宽度变了,底色要重新对齐
  useEffect(() => {
    function realign() {
      if (dragRef.current) return
      movePill(Math.max(activeIndex, 0) * getStep(), 1, 0)
    }
    window.addEventListener('resize', realign)
    return () => window.removeEventListener('resize', realign)
  }, [activeIndex])

  function onPointerDown(e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    if (dragRef.current) return // 已经有一根手指在拖了,忽略第二根
    const start = Math.max(activeIndex, 0) * getStep()
    dragRef.current = { id: e.pointerId, startX: e.clientX, start, x: start, moved: false }
    // "抓住"这根手指:之后手指滑出导航栏范围,事件也还是发给导航栏
    e.currentTarget.setPointerCapture(e.pointerId)
    movePill(start, PRESS_SCALE, 120, 'var(--ease-out)')
  }

  function onPointerMove(e) {
    const drag = dragRef.current
    if (!drag || e.pointerId !== drag.id) return
    const dx = e.clientX - drag.startX
    if (!drag.moved && Math.abs(dx) < TAP_SLOP) return
    drag.moved = true
    const step = getStep()
    // 底色跟着手指走,但不能滑出第一格和最后一格
    drag.x = Math.min(Math.max(drag.start + dx, 0), step * (TABS.length - 1))
    movePill(drag.x, PRESS_SCALE, 0)
    setPreviewIndex(Math.round(drag.x / step))
  }

  function onPointerUp(e) {
    const drag = dragRef.current
    if (!drag || e.pointerId !== drag.id) return
    dragRef.current = null
    const step = getStep()
    let target
    if (drag.moved) {
      // 拖动:停在离底色最近的那一格
      target = Math.round(drag.x / step)
    } else {
      // 点击:手指落在哪一格就去哪一格
      const nav = navRef.current
      const first = nav.querySelector('.tab-bar-item')
      const gap = step - first.offsetWidth
      const x = e.clientX - nav.getBoundingClientRect().left - first.offsetLeft + gap / 2
      target = Math.floor(x / step)
    }
    target = Math.min(Math.max(target, 0), TABS.length - 1)

    setPreviewIndex(null)
    // 松手:缩回原大小,同时用带回弹的曲线滑到那一格
    movePill(target * step, 1, springMs(), SPRING)
    if (target !== activeIndex && !TABS[target].soon) navigate(TABS[target].to)
  }

  function onPointerCancel() {
    // 系统打断了手势(比如来电):回到原来的那一格
    if (!dragRef.current) return
    dragRef.current = null
    setPreviewIndex(null)
    movePill(Math.max(activeIndex, 0) * getStep(), 1, springMs(), SPRING)
  }

  // 手指/鼠标造成的 click 一律不让链接自己跳转(上面的 onPointerUp 已经处理了)。
  // 键盘按 Enter 产生的 click,detail 是 0,放行,所以键盘照样能用
  function onClickCapture(e) {
    if (e.detail !== 0) e.preventDefault()
  }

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
    <nav
      className="tab-bar"
      ref={navRef}
      style={{ '--tab-count': TABS.length }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      onClickCapture={onClickCapture}
      onContextMenu={(e) => e.preventDefault()}
    >
      <span ref={pillRef} className={`tab-bar-pill${activeIndex < 0 ? ' hidden' : ''}`} aria-hidden="true" />
      {TABS.map((tab, index) => {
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

        const active = index === shownIndex
        return (
          <Link key={tab.to} to={tab.to} draggable={false} className={`tab-bar-item${active ? ' active' : ''}`}>
            {content}
          </Link>
        )
      })}
    </nav>
  )
}

export default TabBar
