import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import { ALL_PAGES, FEEDBACK_LINK, MORE_GROUPS } from '../lib/moreLinks'
import { useMoreStatus } from '../lib/moreStatus'
import { useProfile } from '../lib/ProfileContext'
import { DEFAULT_FEATURED, FEATURED_COUNT, useShortcuts } from '../lib/shortcuts'
import { useLongPress } from '../lib/longPress'
import UserMenu from './UserMenu'
import ShortcutEditor from './ShortcutEditor'
import {
  BACK_MS,
  DISMISS_DISTANCE,
  DISMISS_VELOCITY,
  DRAG_SLOP,
  EASE_DRAWER,
  EASE_OUT,
  closeDuration,
  reduceMotion,
  releaseVelocity,
} from '../lib/sheetGestures'
import './MorePanel.css'

// 拉的手感和其他面板同一套(lib/sheetGestures.js);只有"打开"的时间是这里自己的
const OPEN_MS = 360

// "更多":按底部的"更多"从下面拉上来的面板。往下拉、点灰色背景、选了一个功能都会收起来
function MorePanel({ onClose }) {
  const navigate = useNavigate()
  const { user, partnerName } = useProfile()
  const status = useMoreStatus(user.id, partnerName) // 上面四张大卡片的"现在怎样"
  // 上面四张大卡片放哪四个:每个人自己选(长按其中一张就能换),存在 lib/shortcuts.js
  const [featuredIds, saveFeatured] = useShortcuts('featured', user.id)
  const [editing, setEditing] = useState(false)
  const holdFeatured = useLongPress(() => setEditing(true))
  const byPath = Object.fromEntries(ALL_PAGES.map((p) => [p.to, p]))
  const featured = featuredIds.map((to) => byPath[to]).filter(Boolean)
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

  // 键盘按 Esc 也能关(上面还开着别的面板时,先让那个面板关)
  useEffect(() => {
    function onKey(e) {
      if (e.key === 'Escape' && !document.querySelector('.sheet-scrim')) dismiss()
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
    const ms = closeDuration(remaining, velocity)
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
    // 盖在上面的面板(我的资料、排大卡片)也会把事件传上来:不是按在这个面板上的不管
    if (!sheetRef.current.contains(e.target)) return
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

    const velocity = releaseVelocity(drag.samples, e.clientY, e.timeStamp)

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
    sheet.animate([{ transform: `translateY(${from}px)` }, { transform: 'translateY(0)' }], { duration: BACK_MS, easing: EASE_DRAWER })
    scrim.animate([{ opacity: Math.max(0, 1 - from / sheet.offsetHeight) }, { opacity: 1 }], { duration: BACK_MS, easing: EASE_OUT })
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
        {/* 标题一行:右边是意见单(笔)和自己的头像(资料与设置) */}
        <div className="more-panel-head">
          <h2 className="more-panel-heading">更多</h2>
          <button type="button" className="more-panel-round" aria-label={FEEDBACK_LINK.title} onClick={() => go(FEEDBACK_LINK.to)}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d={FEEDBACK_LINK.icon} />
            </svg>
          </button>
          <UserMenu />
        </div>

        {/* 最上面:四张大卡片,写着现在的状态;有事要做的(等你回答、信可以打开了…)整张变淡粉色。长按换成别的 */}
        <div className="more-featured">
          {featured.map((item) => {
            const st = status[item.to]
            return (
              <button
                key={item.to}
                type="button"
                className={`more-featured-card${st?.hot ? ' is-hot' : ''}`}
                onClick={() => go(item.to)}
                {...holdFeatured}
              >
                <span className="more-featured-icon" aria-hidden="true">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <path d={item.icon} />
                  </svg>
                </span>
                <span className="more-featured-title">{item.title}</span>
                <span className="more-featured-status">{st?.text ?? '\u00a0'}</span>
              </button>
            )
          })}
        </div>

        {/* 下面:每组一排方卡片,左右滑(像 App Store 一排一排的);已经在上面大卡片的不重复 */}
        {MORE_GROUPS.map((group) => {
          const items = group.items.filter((item) => !featuredIds.includes(item.to))
          if (!items.length) return null
          return (
            <section key={group.title} className="more-panel-group">
              <h2 className="more-panel-title">{group.title}</h2>
              <div className="more-shelf">
                {items.map((item) => (
                  <button key={item.to} type="button" className={`more-panel-item is-${group.tint}`} onClick={() => go(item.to)}>
                    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d={item.icon} />
                    </svg>
                    <span className="more-panel-item-title">{item.title}</span>
                  </button>
                ))}
              </div>
            </section>
          )
        })}

        {editing && (
          <ShortcutEditor
            title="上面四张大卡片"
            groups={MORE_GROUPS.map((g) => ({ title: g.title, items: g.items.map((i) => ({ ...i, id: i.to })) }))}
            value={featuredIds}
            max={FEATURED_COUNT}
            exact
            defaults={DEFAULT_FEATURED}
            onSave={saveFeatured}
            onClose={() => setEditing(false)}
          />
        )}
      </div>
    </div>,
    document.body,
  )
}

export default MorePanel
