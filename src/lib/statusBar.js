// 手机最上面的状态栏(时间、电池那一条)不属于网页,颜色是 index.html 的 theme-color 决定的。
// 所以面板打开、背后变暗时,状态栏不会跟着暗,会留一条亮亮的。
// 这里盯着页面:有灰色遮罩(.sheet-scrim / .more-panel-scrim)出现,就把状态栏换成"页面底色 + 遮罩"混出来的颜色;
// 遮罩没了就换回原本的颜色
const SCRIMS = '.sheet-scrim, .more-panel-scrim'

// "rgb(246, 242, 236)" / "rgba(0, 0, 0, 0.45)" / "#f6f2ec" → [r, g, b, a]
function parse(color) {
  const c = color.trim()
  if (c.startsWith('#')) return [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)).concat(1)
  const n = c.match(/[\d.]+/g)?.map(Number) ?? [0, 0, 0]
  return [n[0], n[1], n[2], n[3] ?? 1]
}

const hex = (rgb) => '#' + rgb.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')

export function installStatusBar() {
  const metas = [...document.querySelectorAll('meta[name="theme-color"]')]
  const original = metas.map((m) => m.content)
  let dimmed = false

  function update() {
    const scrim = document.querySelector(SCRIMS)
    if (!scrim && !dimmed) return
    if (!scrim) {
      metas.forEach((m, i) => (m.content = original[i]))
      dimmed = false
      return
    }
    const [r, g, b, a] = parse(getComputedStyle(scrim).backgroundColor)
    // 页面底色:index.css 里的 --canvas(深色模式会自己换成深色那一个)
    const [br, bg, bb] = parse(getComputedStyle(document.documentElement).getPropertyValue('--canvas'))
    const mixed = hex([br * (1 - a) + r * a, bg * (1 - a) + g * a, bb * (1 - a) + b * a])
    metas.forEach((m) => (m.content = mixed))
    dimmed = true
  }

  // 面板都是用 portal 直接放进 <body>,所以只要看 body 底下有没有东西加进来 / 拿掉
  new MutationObserver(update).observe(document.body, { childList: true, subtree: true })
}
