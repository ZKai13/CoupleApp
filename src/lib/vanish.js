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
  // 同一个名字可以有好几块(比如健身那天的文字、照片、加油),一起消失
  const els = document.querySelectorAll(`[data-vanish="${CSS.escape(String(key))}"]`)

  // 1. 慢慢模糊、变淡、缩小一点(删除是"郑重"的动作,所以比一般动画慢一些)
  const frames = reduceMotion()
    ? [{ opacity: 1 }, { opacity: 0 }]
    : [
        { opacity: 1, filter: 'blur(0px)', transform: 'scale(1)' },
        { opacity: 0, filter: 'blur(8px)', transform: 'scale(0.96)' },
      ]
  await Promise.all(
    [...els].map((el) =>
      el.animate(frames, { duration: reduceMotion() ? 200 : 450, easing: EASE_OUT, fill: 'forwards' }).finished.catch(() => {}),
    ),
  )

  // 2. 记下其他项现在在哪 → 从列表里拿掉这一项(flushSync:马上画好) → 其他项从原来的位置滑到新位置
  const before = new Map()
  document.querySelectorAll('[data-vanish]').forEach((other) => {
    before.set(other.dataset.vanish, other.getBoundingClientRect().top)
  })
  flushSync(removeFromState)
  if (reduceMotion()) return

  // 每一项要移动多少。包在另一项里面的(比如某天卡片里的一行)只要补"比外面多走的那一段",
  // 不然外面滑一次、里面又跟着滑一次,会走两倍远
  const moved = new Map()
  document.querySelectorAll('[data-vanish]').forEach((other) => {
    const old = before.get(other.dataset.vanish)
    if (old !== undefined) moved.set(other, old - other.getBoundingClientRect().top)
  })
  moved.forEach((delta, other) => {
    const parent = other.parentElement.closest('[data-vanish]')
    const own = delta - (moved.get(parent) ?? 0)
    if (Math.abs(own) < 1) return
    other.animate([{ transform: `translateY(${own}px)` }, { transform: 'none' }], { duration: 300, easing: EASE_OUT })
  })
}
