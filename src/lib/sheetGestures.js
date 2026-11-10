// 所有从下面升起来的面板(.sheet-scrim > .sheet)都可以:
//   1. 手指往下拉 → 面板跟着手指走;拉够多或甩得够快就收起来,不够就弹回去
//   2. 按 × 或点灰色背景 → 面板往下滑走再关(以前是"啪"一下不见)
// 不用每个面板各写一次:在 main.jsx 装一次,监听整个网页,看到 .sheet 就处理。
// 真正"关掉"还是交给每个面板自己原本的代码:动画播完,再帮忙按一次 × 或点一次背景。
// (更多的底部面板 MorePanel 有自己的一套,不是 .sheet,这里不管它)

// 拉面板的手感(更多面板 MorePanel 也用同一套,改这里两边一起变)
export const EASE_DRAWER = 'cubic-bezier(0.32, 0.72, 0, 1)'
export const EASE_OUT = 'cubic-bezier(0.23, 1, 0.32, 1)'
export const CLOSE_MS = 260
export const BACK_MS = 300
export const DISMISS_DISTANCE = 120 // 往下拉超过这么多就关
export const DISMISS_VELOCITY = 800 // 或者甩得够快(像素/秒)
export const DRAG_SLOP = 6 // 手指动了几像素才算"在拉"
const SCRIM_ALPHA = 0.5 // 要和 UserMenu.css 的 .sheet-scrim 背景一样

export const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

// 松手时的速度(像素/秒):只看最后 100ms 的手指移动
export function releaseVelocity(samples, y, t) {
  const first = samples.find((s) => t - s.t < 100)
  return first && t > first.t ? ((y - first.y) / (t - first.t)) * 1000 : 0
}

// 收起来要多久:剩下的距离 ÷ 甩的速度,夹在 120~260ms 之间(甩得快就跟着快;没甩就用标准的)
export function closeDuration(remaining, velocity) {
  return velocity > 0 ? Math.min(CLOSE_MS, Math.max(120, (remaining / velocity) * 1000)) : CLOSE_MS
}

// 这些地方按下去是在打字、选字、拉滑杆:不当成拉面板
const isFormControl = (el) => el.closest('input, textarea, select, [contenteditable="true"], .no-sheet-drag')

let drag = null // { sheet, scrim, startY, dy, samples, active, pointerId }
const allowed = new WeakSet() // 动画播完后"帮忙按"的那一下,放它过去

function scrimColor(progress) {
  return `rgba(0, 0, 0, ${(SCRIM_ALPHA * (1 - progress)).toFixed(3)})`
}

// 面板往下滑走、背景变亮,播完再真的关
function slideAway(sheet, scrim, closer, fromY = 0, velocity = 0) {
  if (sheet.dataset.closing) return
  sheet.dataset.closing = '1'
  sheet.style.animation = 'none' // 打开的动画(CSS)如果还在播,停掉,换成往下滑
  const height = sheet.offsetHeight
  const remaining = Math.max(height - fromY, 0)
  const ms = closeDuration(remaining, velocity)
  const frames = reduceMotion()
    ? [{ opacity: 1 }, { opacity: 0 }]
    : [{ transform: `translateY(${fromY}px)` }, { transform: `translateY(${height}px)` }]
  const anim = sheet.animate(frames, { duration: reduceMotion() ? 150 : ms, easing: velocity > 0 ? EASE_OUT : EASE_DRAWER, fill: 'forwards' })
  const from = scrim.style.backgroundColor || scrimColor(0)
  scrim.animate([{ backgroundColor: from }, { backgroundColor: scrimColor(1) }], { duration: ms, easing: EASE_OUT, fill: 'forwards' })
  anim.onfinish = () => {
    // 这一下是我们自己按的,不要再拦下来
    allowed.add(closer)
    closer.click()
    allowed.delete(closer)
    // 面板没有真的关掉(比如那个按钮其实不是关):放回原位
    requestAnimationFrame(() => {
      if (sheet.isConnected) {
        anim.cancel()
        sheet.getAnimations().forEach((a) => a.cancel())
        scrim.getAnimations().forEach((a) => a.cancel())
        scrim.style.backgroundColor = ''
        delete sheet.dataset.closing
      }
    })
  }
}

// 怎么关这个面板:有 × 就按 ×,没有就点背景(每个面板的背景本来就是"点了关")
const closerOf = (sheet, scrim) => sheet.querySelector('.sheet-close') ?? scrim

// ---- 拉 ----
function start(target, y, t, pointerId) {
  const sheet = target.closest?.('.sheet')
  const scrim = sheet?.parentElement
  if (!sheet || !scrim?.classList.contains('sheet-scrim') || sheet.dataset.closing || isFormControl(target)) return
  drag = { sheet, scrim, startY: y, dy: 0, samples: [{ y, t }], active: false, pointerId }
}

// 回传 true = 这一下我们接手了(要挡住浏览器的滚动)
function move(y, t) {
  if (!drag) return false
  const raw = y - drag.startY
  if (!drag.active) {
    if (Math.abs(raw) < DRAG_SLOP) return false
    // 往上拉、或面板里面已经往下滚过了:让它正常滚动,不是在拉面板
    if (raw < 0 || drag.sheet.scrollTop > 0) {
      drag = null
      return false
    }
    drag.active = true
    drag.sheet.style.animation = 'none'
    drag.startY = y // 从现在开始算,面板不会突然跳 6px
    // 打字的键盘还开着:先收起来
    if (document.activeElement && drag.sheet.contains(document.activeElement)) document.activeElement.blur()
  }
  drag.dy = Math.max(y - drag.startY, 0)
  drag.samples.push({ y, t })
  if (drag.samples.length > 8) drag.samples.shift()
  if (!reduceMotion()) drag.sheet.style.transform = `translateY(${drag.dy}px)`
  drag.scrim.style.backgroundColor = scrimColor(Math.min(1, drag.dy / drag.sheet.offsetHeight))
  return true
}

function end(y, t) {
  const d = drag
  drag = null
  if (!d?.active) return
  const velocity = releaseVelocity(d.samples, y, t)
  const { sheet, scrim, dy } = d
  sheet.style.transform = ''
  if (dy > DISMISS_DISTANCE || velocity > DISMISS_VELOCITY) {
    slideAway(sheet, scrim, closerOf(sheet, scrim), dy, Math.max(velocity, 0))
    return
  }
  // 不够:弹回去
  scrim.style.backgroundColor = ''
  if (reduceMotion()) return
  sheet.animate([{ transform: `translateY(${dy}px)` }, { transform: 'translateY(0)' }], { duration: BACK_MS, easing: EASE_DRAWER })
  scrim.animate([{ backgroundColor: scrimColor(Math.min(1, dy / sheet.offsetHeight)) }, { backgroundColor: scrimColor(0) }], { duration: BACK_MS, easing: EASE_OUT })
}

export function installSheetGestures() {
  // 手机:用 touch 事件。手指按在面板上才临时加上"移动 / 放开"的监听,放开就拿掉:
  // 平常滑页面时浏览器不用等我们(不会卡)。接手的时候 preventDefault,浏览器才不会拿去滚动
  const onTouchMove = (e) => {
    if (drag && move(e.touches[0].clientY, e.timeStamp)) e.preventDefault()
  }
  const onTouchEnd = (e) => {
    document.removeEventListener('touchmove', onTouchMove)
    document.removeEventListener('touchend', onTouchEnd)
    document.removeEventListener('touchcancel', onTouchEnd)
    if (drag) end(e.changedTouches[0]?.clientY ?? drag.startY, e.timeStamp)
  }
  document.addEventListener(
    'touchstart',
    (e) => {
      if (e.touches.length !== 1) return
      start(e.target, e.touches[0].clientY, e.timeStamp)
      if (!drag) return
      document.addEventListener('touchmove', onTouchMove, { passive: false })
      document.addEventListener('touchend', onTouchEnd)
      document.addEventListener('touchcancel', onTouchEnd)
    },
    { passive: true },
  )

  // 电脑(鼠标):一样可以拉
  document.addEventListener('pointerdown', (e) => e.pointerType === 'mouse' && e.button === 0 && start(e.target, e.clientY, e.timeStamp, e.pointerId))
  document.addEventListener('pointermove', (e) => e.pointerType === 'mouse' && drag && move(e.clientY, e.timeStamp))
  document.addEventListener('pointerup', (e) => {
    if (e.pointerType !== 'mouse' || !drag) return
    const wasActive = drag.active
    end(e.clientY, e.timeStamp)
    // 刚刚是在拉:放开的那一下不要变成"点"
    if (wasActive) {
      const swallow = (ev) => {
        ev.stopPropagation()
        ev.preventDefault()
      }
      document.addEventListener('click', swallow, { capture: true, once: true })
      setTimeout(() => document.removeEventListener('click', swallow, { capture: true }), 0)
    }
  })

  // 按 × 或点灰色背景:先拦下来,播完往下滑的动画,再真的关
  document.addEventListener(
    'click',
    (e) => {
      const el = e.target
      if (allowed.has(el) || allowed.has(el.closest?.('.sheet-close'))) return
      const close = el.closest?.('.sheet-close')
      const isScrim = el.classList?.contains('sheet-scrim')
      if (!close && !isScrim) return
      const sheet = isScrim ? el.querySelector(':scope > .sheet') : close.closest('.sheet')
      const scrim = sheet?.parentElement
      if (!sheet || !scrim?.classList.contains('sheet-scrim')) return
      e.stopPropagation()
      e.preventDefault()
      slideAway(sheet, scrim, close ?? scrim)
    },
    { capture: true },
  )
}
