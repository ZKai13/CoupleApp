import { useEffect, useLayoutEffect, useRef, useState, lazy, Suspense } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { MORE_ROUTES } from '../lib/moreLinks'
// 更多面板用到才下载(首页打开更快);手指一按下"更多"就先开始下载
const loadMorePanel = () => import('./MorePanel')
const MorePanel = lazy(loadMorePanel)
import { supabase } from '../lib/supabase'
import './TabBar.css'

// 底部的按钮们。soon: true 的是还没做的,按了没反应(现在没有)
// also:这个按钮"管辖"的其他页面。比如在购物清单页,"更多"也要亮着
const TABS = [
  { to: '/', icon: 'M4 10.5 12 4l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5.5h-5V20H5a1 1 0 0 1-1-1z', label: '首页' },
  {
    to: '/expenses',
    icon: 'M6 5h12a3 3 0 0 1 3 3v9a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3zM3 10h18M15.5 15H18',
    label: '记账',
    also: ['/analysis'],
  },
  {
    to: '/notes',
    icon: 'M5 6h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2zM3.5 7.5 12 13l8.5-5.5',
    label: '小纸条',
    also: ['/notes/kept', '/notes/search'],
  },
  {
    to: '/more',
    icon: 'M5 4h4a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM15 4h4a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM5 14h4a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-4a1 1 0 0 1 1-1zM15 14h4a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1v-4a1 1 0 0 1 1-1z',
    label: '更多',
    also: MORE_ROUTES, // 底下全部的功能(lib/moreLinks.js)
  },
]

const TAP_SLOP = 6 // 手指移动不超过 6px,就当成普通点击
const PRESS_SCALE = 1.05 // 按住时底色放大一点点
// 弹簧参数(apple-design):damping 越小回弹越明显,response 越小越快
const SPRING_DAMPING = 0.8
const SPRING_RESPONSE = 0.3 // 秒
const FLICK_DECEL = 0.99 // 甩出去之后"滑行"多远:越小滑得越近
const VELOCITY_WINDOW = 100 // 只看松手前最近 100ms 的手指移动,算出松手时的速度

// 算出一段弹簧动画的每一帧位置。v0 是起步速度(px/秒),这样手指甩出去的速度能"接"进动画里,
// 拖动和动画之间没有断层。结果是一串 transform,交给浏览器的 element.animate() 去播
function springFrames(from, to, v0, fromScale) {
  const w0 = (2 * Math.PI) / SPRING_RESPONSE
  const z = SPRING_DAMPING
  const wd = w0 * Math.sqrt(1 - z * z)
  const d0 = from - to
  const frames = []
  const dt = 1 / 60
  let t = 0
  for (; t < 1.2; t += dt) {
    const decay = Math.exp(-z * w0 * t)
    const d = decay * (d0 * Math.cos(wd * t) + ((v0 + z * w0 * d0) / wd) * Math.sin(wd * t))
    const scale = 1 + (fromScale - 1) * Math.exp(-14 * t)
    frames.push({ transform: `translateX(${to + d}px) scale(${scale})` })
    // 离终点不到半个像素了,就当停稳了
    if (t > 0.1 && Math.abs(d) < 0.5) break
  }
  frames.push({ transform: `translateX(${to}px) scale(1)` })
  return { frames, duration: Math.round(t * 1000) }
}

function TabBar() {
  const [unread, setUnread] = useState(0)
  // 换页面时 pathname 会变,拿它来触发"重新数一次未读"
  const { pathname } = useLocation()
  const navigate = useNavigate()

  // ref:抓住真正的网页元素;dragRef 记着"这次手指按下之后"的状态,改它不需要重画画面
  const navRef = useRef(null)
  const pillRef = useRef(null)
  const dragRef = useRef(null)
  const springRef = useRef(null) // 正在播放的弹簧动画
  const lastTargetRef = useRef(0) // 底色最近一次被安排去的那一格
  // 拖动途中,底色经过哪一格,那一格的图标就先亮起来
  const [previewIndex, setPreviewIndex] = useState(null)
  // "更多"不换页:从下面拉出面板
  const [panelOpen, setPanelOpen] = useState(false)

  const activeIndex = TABS.findIndex((tab) => [tab.to, ...(tab.also ?? [])].includes(pathname))
  // 面板关掉时(可能已经换了页)要拿最新的这一页
  const activeIndexRef = useRef(activeIndex)
  activeIndexRef.current = activeIndex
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

  // 底色"此刻在屏幕上"的真实位置(动画播到一半时也读得准)
  function currentX() {
    return new DOMMatrix(getComputedStyle(pillRef.current).transform).m41
  }

  // 如果有弹簧动画还在播:停掉它,并让底色停在当下的位置,方便手指接管
  function stopSpring() {
    const anim = springRef.current
    if (!anim) return
    const x = currentX()
    anim.cancel()
    springRef.current = null
    movePill(x, 1, 0)
  }

  // 松手:用弹簧滑到第 index 格。v0 是松手时手指的速度
  function settleTo(index, v0 = 0) {
    const pill = pillRef.current
    const to = index * getStep()
    lastTargetRef.current = index
    stopSpring()
    const from = currentX()
    // 开了"减少动态效果":不弹,直接到位
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      movePill(to, 1, 0)
      return
    }
    const { frames, duration } = springFrames(from, to, v0, PRESS_SCALE)
    // 先把最终位置写进 style,动画播完(或被打断取消)后,底色就留在这里
    movePill(to, 1, 0)
    springRef.current = pill.animate(frames, { duration, easing: 'linear' })
    springRef.current.onfinish = () => {
      springRef.current = null
    }
  }

  // 页面换了不是因为手指(比如按返回、页面里的链接),底色也要滑过去;
  // 第一次显示时直接放好,不播动画
  useLayoutEffect(() => {
    if (dragRef.current) return
    const pill = pillRef.current
    const index = Math.max(activeIndex, 0)
    if (!pill.dataset.ready) {
      pill.dataset.ready = '1'
      lastTargetRef.current = index
      movePill(index * getStep(), 1, 0)
      return
    }
    // 手指松手时已经安排好动画了,别重复安排(会打断带着速度的弹簧)
    if (lastTargetRef.current === index) return
    settleTo(index)
  }, [activeIndex])

  // 转屏/改变窗口大小后,按钮宽度变了,底色要重新对齐
  useEffect(() => {
    function realign() {
      if (dragRef.current) return
      stopSpring()
      movePill(Math.max(activeIndex, 0) * getStep(), 1, 0)
    }
    window.addEventListener('resize', realign)
    return () => window.removeEventListener('resize', realign)
  }, [activeIndex])

  function onPointerDown(e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    if (dragRef.current) return // 已经有一根手指在拖了,忽略第二根
    // 如果上一个弹簧动画还没播完,手指可以直接"抓住"它:从它当下的位置开始,不会跳一下
    stopSpring()
    const start = currentX()
    dragRef.current = { id: e.pointerId, startX: e.clientX, start, x: start, moved: false, samples: [] }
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
    // 记下最近几次手指的位置和时间,松手时用来算速度
    drag.samples.push({ t: e.timeStamp, x: e.clientX })
    while (drag.samples.length > 1 && e.timeStamp - drag.samples[0].t > VELOCITY_WINDOW) {
      drag.samples.shift()
    }
  }

  // 松手时手指的横向速度(像素/秒)。最后一次移动离松手太久,说明手指其实停住了,速度算 0
  function releaseVelocity(drag, upTime) {
    const { samples } = drag
    if (samples.length < 2) return 0
    const first = samples[0]
    const last = samples[samples.length - 1]
    if (upTime - last.t > VELOCITY_WINDOW || last.t === first.t) return 0
    return ((last.x - first.x) / (last.t - first.t)) * 1000
  }

  function onPointerUp(e) {
    const drag = dragRef.current
    if (!drag || e.pointerId !== drag.id) return
    dragRef.current = null
    const step = getStep()
    let target
    let velocity = 0
    if (drag.moved) {
      // 拖动:先算出"按这个速度会滑到哪里"(动量投射),再停在离那里最近的一格。
      // 所以轻轻一甩就能越过一格,不用把底色真的拖过去
      velocity = releaseVelocity(drag, e.timeStamp)
      const projected = drag.x + ((velocity / 1000) * FLICK_DECEL) / (1 - FLICK_DECEL)
      target = Math.round(projected / step)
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
    // 松手:缩回原大小,同时用弹簧滑到那一格(带着手指的速度,有一点回弹)
    settleTo(target, velocity)
    if (TABS[target].to === '/more') setPanelOpen(true)
    else if (target !== activeIndex && !TABS[target].soon) navigate(TABS[target].to)
  }

  function onPointerCancel() {
    // 系统打断了手势(比如来电):回到原来的那一格
    if (!dragRef.current) return
    dragRef.current = null
    setPreviewIndex(null)
    settleTo(Math.max(activeIndex, 0))
  }

  // 手指/鼠标造成的 click 一律不让链接自己跳转(上面的 onPointerUp 已经处理了)。
  // 键盘按 Enter 产生的 click,detail 是 0,放行,所以键盘照样能用
  function onClickCapture(e) {
    if (e.detail !== 0) e.preventDefault()
  }

  // ---- 滚动时自动隐藏 ----
  // scrollHidden:因为往下滚而收起;focusHidden:因为输入框聚焦(键盘出来了)而收起
  const hideRef = useRef({ scrollHidden: false, focusHidden: false, lastY: 0, acc: 0 })

  function applyHidden() {
    const { scrollHidden, focusHidden } = hideRef.current
    const hidden = scrollHidden || focusHidden
    navRef.current.dataset.hidden = String(hidden)
    // 写在最外层 <html> 上,让别的元素(比如小纸条的输入栏)也能跟着一起沉下去
    if (hidden) document.documentElement.dataset.tabbarHidden = 'true'
    else delete document.documentElement.dataset.tabbarHidden
  }

  useEffect(() => {
    const state = hideRef.current
    let ticking = false

    function update() {
      ticking = false
      const y = window.scrollY
      const max = document.documentElement.scrollHeight - window.innerHeight
      // iPhone 橡皮筋:拉过头时 scrollY 会小于 0 或大于最大值,这时的数字不可信,跳过
      if (y < 0 || y > max) return

      const dy = y - state.lastY
      state.lastY = y

      // 小纸条滑到最下面(在看最新的):也要显示。收起来的话输入栏会沉下去,和最后一张纸条之间空一大块
      const notesEnd = window.location.pathname === '/notes' && max - y < 8

      if (y === 0 || notesEnd) {
        // 在最顶端:一定显示
        state.acc = 0
        state.scrollHidden = false
      } else if (dy > 0) {
        // 往下滚:累计滚了超过 10px 才收起,避免手指轻微抖动就收
        state.acc += dy
        if (state.acc > 10) state.scrollHidden = true
      } else if (dy < 0) {
        // 往上滚:哪怕一点点也马上出来
        state.acc = 0
        state.scrollHidden = false
      }
      applyHidden()
    }

    // 滚动事件一秒会来几十次,用 requestAnimationFrame 让每一帧最多处理一次
    function onScroll() {
      if (ticking) return
      ticking = true
      requestAnimationFrame(update)
    }

    // 会打开键盘的才算;选照片(file)不会,选完焦点还留在上面,按钮栏就一直不出来
    const isField = (el) => el instanceof Element && el.matches('input:not([type="file"]), textarea, select, [contenteditable]')
    function onFocusIn(e) {
      if (!isField(e.target)) return
      state.focusHidden = true
      applyHidden()
    }
    function onFocusOut(e) {
      // 只是从一个输入框跳到另一个:不用先出来再收回去
      if (isField(e.relatedTarget)) return
      state.focusHidden = false
      state.scrollHidden = false
      applyHidden()
    }

    // 页面自己滚动(比如小纸条自动滚到底)之后,重新从当前位置开始算,并保持显示
    function onReset() {
      state.scrollHidden = false
      state.acc = 0
      state.lastY = Math.max(window.scrollY, 0)
      applyHidden()
    }

    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('tabbar-reset', onReset)
    document.addEventListener('focusin', onFocusIn)
    document.addEventListener('focusout', onFocusOut)
    return () => {
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('tabbar-reset', onReset)
      document.removeEventListener('focusin', onFocusIn)
      document.removeEventListener('focusout', onFocusOut)
      delete document.documentElement.dataset.tabbarHidden
    }
  }, [])

  // 换页面:导航栏重置为显示,并从新页面当前的滚动位置重新开始算
  useEffect(() => {
    const state = hideRef.current
    state.scrollHidden = false
    state.acc = 0
    state.lastY = Math.max(window.scrollY, 0)
    applyHidden()
  }, [pathname])

  useEffect(() => {
    function loadUnread() {
      supabase.rpc('unread_notes_count').then(({ data, error }) => {
        if (error) return
        setUnread(data ?? 0)
        // app 图标右上角的红色数字跟着一起变(看完就消失)。不支持的手机就跳过
        if (data) navigator.setAppBadge?.(data).catch(() => {})
        else navigator.clearAppBadge?.().catch(() => {})
      })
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
    <>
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
              {/* 线性图标(DESIGN.md:不用 emoji 当图标),颜色跟着文字走 */}
              <svg
                width="22"
                height="22"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={index === shownIndex ? 2 : 1.8}
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d={tab.icon} />
              </svg>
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
        // "更多":按钮,打开底部面板(键盘按 Enter 也一样)
        if (tab.to === '/more') {
          return (
            <button
              key={tab.to}
              type="button"
              className={`tab-bar-item${active || panelOpen ? ' active' : ''}`}
              aria-haspopup="dialog"
              aria-expanded={panelOpen}
              onPointerDown={loadMorePanel}
              onClick={() => setPanelOpen(true)}
            >
              {content}
            </button>
          )
        }
        return (
          <Link key={tab.to} to={tab.to} draggable={false} className={`tab-bar-item${active ? ' active' : ''}`}>
            {content}
          </Link>
        )
      })}
    </nav>
    {panelOpen && (
      <Suspense fallback={null}>
      <MorePanel
        onClose={() => {
          setPanelOpen(false)
          settleTo(Math.max(activeIndexRef.current, 0)) // 底色回到现在这一页
        }}
      />
      </Suspense>
    )}
    </>
  )
}

export default TabBar
