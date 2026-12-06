import { useEffect, useLayoutEffect, useRef } from 'react'

// 一些共用的小动画(只动 opacity 和 transform 类的属性,手机上不卡)
export const EASE_OUT = 'cubic-bezier(0.23, 1, 0.32, 1)'

export function reduceMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

// 换分页时,分页按钮下面的内容淡进来、往上浮一点点(150ms)。
// 用法:const tabsRef = useSwapIn(现在选的分页);<div ref={tabsRef} role="tablist">…
// 会动的是分页按钮"后面"的那些东西(不用另外包一层);第一次打开页面不动
export function useSwapIn(key) {
  const ref = useRef(null)
  const first = useRef(true)
  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    const reduce = reduceMotion()
    const frames = reduce
      ? [{ opacity: 0 }, { opacity: 1 }]
      : [
          { opacity: 0, translate: '0 6px' },
          { opacity: 1, translate: '0 0' },
        ]
    for (let el = ref.current?.nextElementSibling; el; el = el.nextElementSibling) {
      // 浮在画面上的(右下角的 +、面板)不动
      if (getComputedStyle(el).position === 'fixed') continue
      el.animate(frames, { duration: reduce ? 120 : 150, easing: EASE_OUT })
    }
  }, [key])
  return ref
}

// 刚新增的那一项:从小一点、透明,长成原来的样子(250ms)。打开页面时原本就有的不动。
// list:现在的项目;ready:第一次拿回来了没;prefix:那一项 data-vanish 的前缀(例如 'wish-')
export function useEnterAnimation(list, ready, prefix) {
  const seen = useRef(null)
  useEffect(() => {
    if (!ready) return
    const ids = list.map((item) => String(item.id))
    if (seen.current === null) {
      seen.current = new Set(ids)
      return
    }
    const fresh = ids.filter((id) => !seen.current.has(id))
    seen.current = new Set(ids)
    if (fresh.length === 0) return
    const reduce = reduceMotion()
    const frames = reduce
      ? [{ opacity: 0 }, { opacity: 1 }]
      : [
          { opacity: 0, scale: '0.96' },
          { opacity: 1, scale: '1' },
        ]
    for (const id of fresh) {
      document.querySelectorAll(`[data-vanish="${CSS.escape(prefix + id)}"]`).forEach((el) => {
        el.animate(frames, { duration: reduce ? 150 : 250, easing: EASE_OUT })
      })
    }
  }, [list, ready, prefix])
}

// 数字从 0 数到 value(一开始快、快到的时候慢下来)。直接改文字,不经过 React(不用一秒重画 60 次)
// 用法:const ref = useCountUp(23);<span ref={ref}>23</span>
export function useCountUp(value, duration = 600) {
  const ref = useRef(null)
  // 最新的数字:动画中途被打断时补回这个,不是动画开始时的旧数字(不然数字变了会被旧的盖回去)
  const latest = useRef(value)
  useLayoutEffect(() => {
    latest.current = value
  })
  useEffect(() => {
    const el = ref.current
    if (!el || !Number.isFinite(value) || value <= 0 || reduceMotion()) return
    const start = performance.now()
    let frame
    function step(now) {
      const t = Math.min(1, (now - start) / duration)
      el.textContent = String(Math.round(value * (1 - (1 - t) ** 4)))
      if (t < 1) frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => {
      cancelAnimationFrame(frame)
      el.textContent = String(latest.current)
    }
  }, [value, duration])
  return ref
}
