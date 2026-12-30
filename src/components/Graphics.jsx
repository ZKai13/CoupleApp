// 暮色的图形元素(DESIGN.md「图形元素」):全部是细线、手绘感、胭脂色,同一套笔触。
// 颜色都跟着 currentColor 走,所以外面写 color: var(--primary) 就会变色,深色模式也自动跟着变。
import './Graphics.css'

// 线条共用的样子:圆头、圆角转折,看起来像笔画出来的
const STROKE = {
  fill: 'none',
  stroke: 'currentColor',
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
}

// 红线:把两个人连起来,中间打一个结(月老牵红线)。宽度跟着外面的容器伸缩。
// draw 为 true 时,线会从左边(我)一笔画到右边(她)
export function RedThread({ draw = false, className = '' }) {
  return (
    <svg className={`gfx-thread${draw ? ' is-drawing' : ''} ${className}`} viewBox="0 0 260 56" strokeWidth="1.6" {...STROKE} aria-hidden="true">
      {/* pathLength="1":把线的总长当成 1,动画只要从 1 走到 0,不用量线有多长 */}
      <path pathLength="1" d="M0 28 C 40 50, 92 50, 118 36 C 136 27, 140 10, 129 9 C 118 8, 118 25, 132 31 C 160 44, 220 50, 260 28" />
    </svg>
  )
}

// 小结:一小段带结的红线,放在标题上方
export function Knot({ width = 64, className = '' }) {
  return (
    <svg className={`gfx-knot ${className}`} width={width} height={(width * 20) / 64} viewBox="0 0 64 20" strokeWidth="1.6" {...STROKE} aria-hidden="true">
      <path d="M2 12 C 14 18, 26 16, 32 11 C 37 7, 37 2, 33 2 C 29 2, 29 8, 34 10 C 42 13, 54 14, 62 8" />
    </svg>
  )
}

// 软软的波浪分隔线:放在"还没到的"和"已经过去的"之间
export function WavyDivider({ className = '' }) {
  return (
    <svg className={`gfx-wavy ${className}`} viewBox="0 0 334 14" preserveAspectRatio="none" strokeWidth="1.4" {...STROKE} aria-hidden="true">
      <path d="M0 7 C 40 13, 80 1, 120 7 S 200 13, 240 7 S 310 1, 334 7" vectorEffect="non-scaling-stroke" />
    </svg>
  )
}

// 印章:双圈的圆章,盖着一个数字(比如 1000 天),歪一点点像真的盖上去
// stamp 为 true 时,打开页面会"盖"一下
export function Seal({ number, unit = '天', size = 84, stamp = false, className = '' }) {
  return (
    <span className={`gfx-seal${stamp ? ' is-stamping' : ''} ${className}`} style={{ width: size, height: size }}>
      <span className="gfx-seal-number" style={{ fontSize: size * 0.26 }}>
        {number}
      </span>
      <span className="gfx-seal-unit" style={{ fontSize: Math.max(10, size * 0.13) }}>
        {unit}
      </span>
    </span>
  )
}

// 信封:小纸条用。封口是一颗爱心火漆印。
// open = true:封口翻开,一张信纸从里面露出一截(时光胶囊"可以打开了")
export function Envelope({ width = 108, open = false, className = '' }) {
  if (open) {
    return (
      <svg className={`gfx-envelope is-open ${className}`} width={width} height={(width * 92) / 108} viewBox="0 -18 108 92" aria-hidden="true">
        {/* 翻上去的封口 */}
        <path d="M4 8 L54 -16 L104 8" fill="var(--canvas)" stroke="var(--ink)" strokeWidth="1.4" strokeLinejoin="round" />
        {/* 露出来的信纸,上面几条横线 */}
        <rect x="16" y="-6" width="76" height="46" rx="2" fill="var(--surface-raised)" stroke="var(--ink)" strokeWidth="1.2" />
        <path d="M26 6h56M26 14h56M26 22h40" stroke="var(--hairline)" strokeWidth="1.4" strokeLinecap="round" />
        {/* 信封前面那一片(盖住信纸下半截) */}
        <path d="M4 8 L54 42 L104 8 V68 H4 Z" fill="var(--canvas)" stroke="var(--ink)" strokeWidth="1.4" strokeLinejoin="round" />
        <circle cx="54" cy="52" r="7" fill="var(--primary)" />
        <path d="M54 55.5s-3.2-1.9-3.2-4.3a1.8 1.8 0 0 1 3.2-1 1.8 1.8 0 0 1 3.2 1c0 2.4-3.2 4.3-3.2 4.3z" fill="var(--surface-soft)" />
      </svg>
    )
  }
  return (
    <svg className={`gfx-envelope ${className}`} width={width} height={(width * 74) / 108} viewBox="0 0 108 74" aria-hidden="true">
      <path d="M4 8 h100 v60 h-100 z" fill="var(--canvas)" stroke="var(--ink)" strokeWidth="1.4" strokeLinejoin="round" />
      <path d="M4 8 L54 42 L104 8" fill="none" stroke="var(--ink)" strokeWidth="1.4" strokeLinejoin="round" />
      <circle cx="54" cy="42" r="9" fill="var(--primary)" />
      <path d="M54 46.5s-4-2.4-4-5.4a2.2 2.2 0 0 1 4-1.3 2.2 2.2 0 0 1 4 1.3c0 3-4 5.4-4 5.4z" fill="var(--surface-soft)" />
    </svg>
  )
}

// 虚线足迹:恋爱地图用。一条点点虚线连起去过的地方,终点是地图针
export function Footprints({ width = 132, className = '' }) {
  return (
    <svg className={`gfx-footprints ${className}`} width={width} height={(width * 78) / 132} viewBox="0 0 132 78" aria-hidden="true">
      <path d="M14 62 C 30 30, 52 70, 68 40 S 104 14, 118 22" fill="none" stroke="var(--primary)" strokeWidth="1.6" strokeLinecap="round" strokeDasharray="1 5" />
      <circle cx="14" cy="62" r="5" fill="var(--surface-soft)" stroke="var(--ink)" strokeWidth="1.4" />
      <circle cx="68" cy="40" r="5" fill="var(--surface-soft)" stroke="var(--ink)" strokeWidth="1.4" />
      <path d="M118 30s-7-6.5-7-12a7 7 0 0 1 14 0c0 5.5-7 12-7 12z" fill="var(--primary)" />
      <circle cx="118" cy="18" r="2.4" fill="var(--surface-soft)" />
    </svg>
  )
}

// 手绘小涂鸦:点缀用(纪念日当天、两个人都答完题…)
const DOODLES = {
  heart: { box: '0 0 36 36', d: 'M18 31 C 8 24, 3 17, 6 11 C 9 5, 16 6, 18 12 C 20 6, 28 5, 30 11 C 32 18, 26 24, 18 31' },
  sparkle: { box: '0 0 32 32', d: 'M16 2 v8 M16 22 v8 M2 16 h8 M22 16 h8 M8 8 l3 3 M21 21 l3 3 M8 24 l3 -3 M21 11 l3 -3' },
  check: { box: '0 0 28 22', d: 'M3 11 l7 7 l15 -15' },
  underline: { box: '0 0 110 10', d: 'M3 6 C 30 2, 60 9, 107 4' },
}

export function Doodle({ kind = 'heart', size = 24, className = '' }) {
  const { box, d } = DOODLES[kind]
  const [, , w, h] = box.split(' ').map(Number)
  return (
    <svg className={`gfx-doodle ${className}`} width={size} height={(size * h) / w} viewBox={box} strokeWidth="1.8" {...STROKE} aria-hidden="true">
      <path d={d} />
    </svg>
  )
}

// 小线条图标:代替原来放在文字前面的 emoji(📍🕑📷💪…)。颜色跟着文字走
const ICONS = {
  clock: 'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18zM12 7v5l3 2',
  wallet: 'M6 5h12a3 3 0 0 1 3 3v9a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3zM3 10h18M15.5 15H18',
  pin: 'M12 21s-7-6.5-7-12a7 7 0 0 1 14 0c0 5.5-7 12-7 12zM12 11.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  camera: 'M4 8h3l2-3h6l2 3h3v11H4zM12 16.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z',
  dumbbell: 'M6 8v8M3 10v4M18 8v8M21 10v4M6 12h12',
  dice: 'M5 4h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM8.5 8.5h.01M15.5 15.5h.01M12 12h.01M15.5 8.5h.01M8.5 15.5h.01',
  chat: 'M5 5h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-7l-4 3v-3H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z',
  heart: 'M12 20s-7.5-4.6-7.5-10.2A4.2 4.2 0 0 1 12 7.2a4.2 4.2 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20z',
  sight: 'M3 19l6-9 4 6 3-4 5 7zM16 5.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3z',
  food: 'M4 11h16a8 8 0 0 1-16 0zM9 4.5c0 1-1 1.5-1 2.5M13 4.5c0 1-1 1.5-1 2.5M17 4.5c0 1-1 1.5-1 2.5',
  stay: 'M3 18V7M3 14h18v4M21 14v-2a3 3 0 0 0-3-3h-7v5M7 11.5a1.5 1.5 0 1 0 0-.01',
  transport: 'M5 11l2-5h10l2 5M4 11h16v6H4zM7 17v2M17 17v2M7.5 14h1M15.5 14h1',
  movie: 'M4 5h16v14H4zM8 5v14M16 5v14M4 9.5h4M4 14.5h4M16 9.5h4M16 14.5h4',
  // 存钱罐
  piggy: 'M5 11a7 6 0 0 1 13-2h2v4l-2 1-1 3h-3v-2H9v2H6l-1-3a6 6 0 0 1 0-3zM15 9h.01M10 6.5h3',
  // 小水滴(经期)
  drop: 'M12 3.5c3 3.6 6 6.9 6 10.2a6 6 0 0 1-12 0c0-3.3 3-6.6 6-10.2z',
  // 小纸条(信封)
  note: 'M4 6h16v12H4zM4 6l8 7 8-7',
  // 小纸条的回应(笑、抱抱、哭哭、哇)和长按菜单
  smile: 'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18zM8 14a4.5 4.5 0 0 0 8 0M9 9.5h.01M15 9.5h.01',
  hug: 'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18zM8 10.5c.6-1 1.7-1 2.3 0M13.7 10.5c.6-1 1.7-1 2.3 0M9 14a3.5 3.5 0 0 0 6 0M3.5 17c2 .2 3.5 1 4 3M20.5 17c-2 .2-3.5 1-4 3',
  cry: 'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18zM8.5 16.5a4 4 0 0 1 7 0M8 10h2M14 10h2M8.5 12.2v2.2',
  wow: 'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18zM12 13.7a1.8 1.8 0 1 1 0 3.6 1.8 1.8 0 0 1 0-3.6M9 9.5h.01M15 9.5h.01',
  reply: 'M10 8V4l-7 7 7 7v-4c5 0 8 1.5 11 5-1-6-4-11-11-11z',
  bookmark: 'M6 4h12v16l-6-4.5L6 20z',
  plus: 'M12 5v14M5 12h14',
  search: 'M11 4.5a6.5 6.5 0 1 1 0 13 6.5 6.5 0 0 1 0-13zM16 16l4.5 4.5',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
  trash: 'M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13',
  link: 'M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1',
  down: 'M12 5v14M6 13l6 6 6-6',
  close: 'M6 6l12 12M18 6 6 18',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  cart: 'M4 6h2M4 12h2M4 18h2M10 6h10M10 12h10M10 18h10',
  calendar: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
  photo: 'M4 5h16v14H4zM4 16l5-5 4 4 2-2 5 4M15.5 9.5h.01',
}

export function Icon({ name, size = 16, className = '' }) {
  return (
    <svg className={`gfx-icon ${className}`} width={size} height={size} viewBox="0 0 24 24" strokeWidth="1.8" {...STROKE} aria-hidden="true">
      <path d={ICONS[name]} />
    </svg>
  )
}
