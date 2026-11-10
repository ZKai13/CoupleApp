import { useEffect, useLayoutEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import { FEEDBACK_LINK, MORE_GROUPS } from '../lib/moreLinks'
import UserMenu from './UserMenu'
import '../pages/More.css'
import './MorePanel.css'

// 动画的曲线和时间(animate skill:抽屉用 iOS 那条曲线,开 360ms、关 260ms;只动 transform 和 opacity)
const EASE_DRAWER = 'cubic-bezier(0.32, 0.72, 0, 1)'
const EASE_OUT = 'cubic-bezier(0.23, 1, 0.32, 1)'
const OPEN_MS = 360
const CLOSE_MS = 260
const DISMISS_DISTANCE = 120 // 往下拉超过这么多就关
const DISMISS_VELOCITY = 800 // 或者甩得够快(像素/秒)
const DRAG_SLOP = 6 // 手指动了几像素才算"在拉",不然就是普通的点

const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

// "更多":按底部的"更多"从下面拉上来的面板。往下拉、点灰色背景、选了一个功能都会收起来
function MorePanel({ onClose }) {
  const navigate = useNavigate()
  const sheetRef = useRef(null)
  const scrimRef = useRef(null)
  const dragRef = useRef(null) // 正在拉:{ id, startY, dy, samples, active }
  const closingRef = useRef(false)
  const suppressClickRef = useRef(false) // 刚拉完一下:那一下不要当成点到格子

  // 打开:面板从下面滑上来,背景慢慢变暗
  useLayoutEffect(() => {
    const sheet = sheetRef.current
    const scrim = scrimRef.current
    if (reduceMotion()) {
      sheet.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: EASE_OUT })
    } else {
      sheet.animate([{ transform: 'translateY(100%)' }, { transform: 'translateY(0)' }], { duration: OPEN_MS, easing: EASE_DRAWER })
    }
    scrim.animate([{ opacity: 0 }, { opacity: 1 }], { duration: OPEN_MS, easing: EASE_OUT })
    sheet.focus({ preventScroll: true })
    // 放得下(不用滚):整个面板都可以往下拉;放不下(小手机):面板正常滚动,只有顶上的横条可以拉
    if (sheet.scrollHeight <= sheet.clientHeight + 1) sheet.classList.add('is-fit')
  }, [])

  // 键盘按 Esc 也能关
  useEffect(() => {
    function onKey(e) {
      if (e.key === 'Escape') dismiss()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // 收起来:从现在的位置往下滑出去(fromY = 手指拉到的地方;velocity = 甩的速度,越快滑得越快)
  function dismiss(fromY = 0, velocity = 0) {
    if (closingRef.current) return
    closingRef.current = true
    const sheet = sheetRef.current
    const scrim = scrimRef.current
    const height = sheet.offsetHeight
    // 剩下的距离 ÷ 速度 = 需要的时间,夹在 120~260ms 之间:甩得快就跟着快
    const remaining = Math.max(height - fromY, 0)
    const ms = velocity > 0 ? Math.min(CLOSE_MS, Math.max(120, (remaining / velocity) * 1000)) : CLOSE_MS
    const frames = reduceMotion()
      ? [{ opacity: 1 }, { opacity: 0 }]
      : [{ transform: `translateY(${fromY}px)` }, { transform: 'translateY(100%)' }]
    const anim = sheet.animate(frames, { duration: ms, easing: velocity > 0 ? EASE_OUT : EASE_DRAWER, fill: 'forwards' })
    scrim.animate([{ opacity: getComputedStyle(scrim).opacity }, { opacity: 0 }], { duration: ms, easing: EASE_OUT, fill: 'forwards' })
    anim.onfinish = onClose
  }

  function go(to) {
    if (suppressClickRef.current) return
    navigate(to)
    dismiss()
  }

  // ---- 往下拉 ----
  function onPointerDown(e) {
    if (closingRef.current || (e.pointerType === 'mouse' && e.button !== 0)) return
    const fits = sheetRef.current.classList.contains('is-fit')
    if (!fits && !e.target.closest('.more-panel-grabber')) return
    dragRef.current = { id: e.pointerId, startY: e.clientY, dy: 0, samples: [], active: false }
  }

  function onPointerMove(e) {
    const drag = dragRef.current
    if (!drag || e.pointerId !== drag.id) return
    const raw = e.clientY - drag.startY
    if (!drag.active) {
      if (Math.abs(raw) < DRAG_SLOP) return
      // 往上拉没有用(面板已经全开了);只有往下才开始拉
      if (raw < 0) {
        dragRef.current = null
        return
      }
      drag.active = true
      e.currentTarget.setPointerCapture(e.pointerId)
      sheetRef.current.getAnimations().forEach((a) => a.cancel()) // 打开的动画还没播完:直接接手
    }
    drag.dy = Math.max(raw, 0)
    drag.samples.push({ y: e.clientY, t: e.timeStamp })
    if (drag.samples.length > 8) drag.samples.shift()
    sheetRef.current.style.transform = `translateY(${drag.dy}px)`
    // 拉得越下面,背景越亮(跟着手指)
    scrimRef.current.style.opacity = String(Math.max(0, 1 - drag.dy / sheetRef.current.offsetHeight))
  }

  function onPointerUp(e) {
    const drag = dragRef.current
    dragRef.current = null
    if (!drag || e.pointerId !== drag.id || !drag.active) return
    // 刚刚是在拉,不是在点:放开的那一下不要打开功能
    suppressClickRef.current = true
    setTimeout(() => (suppressClickRef.current = false), 0)

    // 松手时的速度:只看最后 100ms
    const recent = drag.samples.filter((s) => e.timeStamp - s.t < 100)
    const first = recent[0]
    const velocity = first && e.timeStamp > first.t ? ((e.clientY - first.y) / (e.timeStamp - first.t)) * 1000 : 0

    const sheet = sheetRef.current
    const scrim = scrimRef.current
    if (drag.dy > DISMISS_DISTANCE || velocity > DISMISS_VELOCITY) {
      sheet.style.transform = ''
      scrim.style.opacity = ''
      dismiss(drag.dy, Math.max(velocity, 0))
      return
    }
    // 不够:弹回去
    const from = drag.dy
    sheet.style.transform = ''
    scrim.style.opacity = ''
    sheet.animate([{ transform: `translateY(${from}px)` }, { transform: 'translateY(0)' }], { duration: 300, easing: EASE_DRAWER })
    scrim.animate([{ opacity: Math.max(0, 1 - from / sheet.offsetHeight) }, { opacity: 1 }], { duration: 300, easing: EASE_OUT })
  }

  return createPortal(
    <div className="more-panel-layer">
      <div ref={scrimRef} className="more-panel-scrim" onClick={() => dismiss()} />
      <div
        ref={sheetRef}
        className="more-panel"
        role="dialog"
        aria-modal="true"
        aria-label="更多"
        tabIndex={-1}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <span className="more-panel-grabber" aria-hidden="true">
          <span />
        </span>
        {MORE_GROUPS.map((group) => (
          <section key={group.title} className="more-panel-group">
            <h2 className="more-panel-title">{group.title}</h2>
            <div className="more-panel-grid">
              {group.items.map((item) => (
                <button key={item.to} type="button" className="more-panel-item" onClick={() => go(item.to)}>
                  <span className={`more-panel-icon${group.accent ? ' is-accent' : ''}`} aria-hidden="true">
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                      <path d={item.icon} />
                    </svg>
                  </span>
                  {item.title}
                </button>
              ))}
            </div>
          </section>
        ))}

        {/* 最下面:意见单 + 设置(我的资料、通知、退出登录) */}
        <div className="more-list more-panel-settings">
          <button type="button" className="more-row" onClick={() => go(FEEDBACK_LINK.to)}>
            <span className="more-row-icon" aria-hidden="true">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d={FEEDBACK_LINK.icon} />
              </svg>
            </span>
            <span className="more-row-title">{FEEDBACK_LINK.title}</span>
            <svg className="more-row-chevron" width="8" height="14" viewBox="0 0 8 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M1 1l6 6-6 6" />
            </svg>
          </button>
          <UserMenu />
        </div>
      </div>
    </div>,
    document.body,
  )
}

export default MorePanel
