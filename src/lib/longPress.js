import { useRef } from 'react'
import { haptic } from './haptic'

// 长按:手指按住不动 0.5 秒就叫 fn(会轻震一下),放开那一下不会再当成"点一下"。
// 手指一移动(在滑动)就取消,所以左右滑那一排、往下拉面板都不会误触。
// 用法:<button {...longPress} onClick={…}>,longPress = useLongPress(() => …)
const HOLD_MS = 500
const MOVE_PX = 8

export function useLongPress(fn) {
  const timer = useRef(null)
  const start = useRef(null)
  const fired = useRef(false)

  function cancel() {
    clearTimeout(timer.current)
    timer.current = null
  }

  return {
    onPointerDown(e) {
      if (e.pointerType === 'mouse' && e.button !== 0) return
      fired.current = false
      start.current = { x: e.clientX, y: e.clientY }
      cancel()
      timer.current = setTimeout(() => {
        fired.current = true
        haptic()
        fn()
      }, HOLD_MS)
    },
    onPointerMove(e) {
      if (!timer.current || !start.current) return
      if (Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y) > MOVE_PX) cancel()
    },
    onPointerUp: cancel,
    onPointerCancel: cancel,
    onPointerLeave: cancel,
    // 长按完放开:这一下不要打开那一页
    onClickCapture(e) {
      if (!fired.current) return
      fired.current = false
      e.preventDefault()
      e.stopPropagation()
    },
    // 长按时手机自己的菜单(拷贝链接之类)不要跳出来
    onContextMenu(e) {
      e.preventDefault()
    },
  }
}
