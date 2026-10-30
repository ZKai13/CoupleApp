import { flushSync } from 'react-dom'

// 删除动画:那一项慢慢模糊、变淡、缩小一点,最后不见;下面的项目再顺顺地滑上来补位。
// 用法:列表里每一项加 data-vanish="唯一的名字",删除时
//   await vanish('item-12', () => setItems((list) => list.filter((x) => x.id !== 12)))
// 再去数据库删。动画只动 opacity / filter / transform,手机上不卡

const EASE_OUT = 'cubic-bezier(0.23, 1, 0.32, 1)'

function reduceMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

export async function vanish(key, removeFromState) {
  const el = document.querySelector(`[data-vanish="${CSS.escape(String(key))}"]`)

  // 1. 慢慢模糊、变淡、缩小一点(删除是"郑重"的动作,所以比一般动画慢一些)
  if (el) {
    const frames = reduceMotion()
      ? [{ opacity: 1 }, { opacity: 0 }]
      : [
          { opacity: 1, filter: 'blur(0px)', transform: 'scale(1)' },
          { opacity: 0, filter: 'blur(8px)', transform: 'scale(0.96)' },
        ]
    await el
      .animate(frames, { duration: reduceMotion() ? 200 : 450, easing: EASE_OUT, fill: 'forwards' })
      .finished.catch(() => {})
  }

  // 2. 记下其他项现在在哪 → 从列表里拿掉这一项(flushSync:马上画好) → 其他项从原来的位置滑到新位置
  const before = new Map()
  document.querySelectorAll('[data-vanish]').forEach((other) => {
    before.set(other.dataset.vanish, other.getBoundingClientRect().top)
  })
  flushSync(removeFromState)
  if (reduceMotion()) return
  document.querySelectorAll('[data-vanish]').forEach((other) => {
    const old = before.get(other.dataset.vanish)
    if (old === undefined) return
    const delta = old - other.getBoundingClientRect().top
    if (Math.abs(delta) < 1) return
    other.animate([{ transform: `translateY(${delta}px)` }, { transform: 'none' }], { duration: 300, easing: EASE_OUT })
  })
}
