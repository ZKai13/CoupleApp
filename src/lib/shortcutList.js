import { ALL_PAGES, FEATURED } from './moreLinks.js'

// 快捷入口可以放哪些、默认是什么、存下来的清单怎么检查(纯计算,tests/shortcuts.test.js 测)
// 存和拿在 lib/shortcuts.js

// 首页那一排小药丸可以放的:前面几个是"直接打开新增"的动作,后面是所有页面
export const QUICK_ACTIONS = [
  { id: 'expense', title: '记一笔', to: '/expenses?do=add', icon: 'M6 5h12a3 3 0 0 1 3 3v9a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3zM3 10h18M15.5 15H18' },
  { id: 'meal', title: '拍一餐', icon: 'M4 8h3l2-3h6l2 3h3v11H4zM12 16.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z' }, // 没有 to:首页直接打开相机
  { id: 'fitness', title: '健身打卡', to: '/fitness?do=add', icon: 'M6 8v8M3 10v4M18 8v8M21 10v4M6 12h12' },
  { id: 'saving', title: '存一笔', to: '/savings?do=add', icon: 'M5 11a7 6 0 0 1 13-2h2v4l-2 1-1 3h-3v-2H9v2H6l-1-3a6 6 0 0 1 0-3zM15 9h.01M10 6.5h3' },
  { id: 'note', title: '写纸条', to: '/notes', icon: 'M4 6h16v12H4zM4 6l8 7 8-7' },
]

// 页面的 id 就是它的网址(像 '/memories')
export const QUICK_CHOICES = [...QUICK_ACTIONS, ...ALL_PAGES.map((p) => ({ ...p, id: p.to }))]

export const DEFAULT_HOME = ['expense', 'meal', 'fitness', 'saving', 'note']
export const DEFAULT_FEATURED = FEATURED.map((p) => p.to)
export const HOME_MAX = 8
export const FEATURED_COUNT = 4

const VALID = {
  home: new Set(QUICK_CHOICES.map((c) => c.id)),
  featured: new Set(ALL_PAGES.map((p) => p.to)),
}

// 拿到的清单可能有旧的、不认得的 id(以后拿掉某个功能),先过滤;剩下不够就用默认的
export function cleanList(kind, list) {
  if (!Array.isArray(list)) return null
  const ok = [...new Set(list)].filter((id) => VALID[kind].has(id))
  if (kind === 'featured') {
    if (ok.length >= FEATURED_COUNT) return ok.slice(0, FEATURED_COUNT)
    // 不够四个:用默认的补满(补的时候跳过已经有的)
    return [...ok, ...DEFAULT_FEATURED.filter((id) => !ok.includes(id))].slice(0, FEATURED_COUNT)
  }
  return ok.length ? ok.slice(0, HOME_MAX) : null
}
