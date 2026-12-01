// 购物清单用到的小工具(纯计算,tests/shopping.test.js 测)

// 东西的小图标:按名字猜(像记账打 Grab 会自动选交通)。猜不到就用购物袋
const ICONS = {
  egg: 'M12 3c3.5 0 6 5 6 9.5a6 6 0 0 1-12 0C6 8 8.5 3 12 3z',
  milk: 'M9 3h6v3l2 3v12H7V9l2-3zM7 12h10',
  leaf: 'M5 19C5 10 11 5 19 5c0 8-5 14-14 14zM5 19l8-8',
  apple: 'M12 7c-2-2-7-1-7 5s4 9 7 7c3 2 7-1 7-7s-5-7-7-5zM12 7c0-2 1-3 3-4',
  bread: 'M5 10a4 3 0 0 1 2-5h10a4 3 0 0 1 2 5v9H5z',
  cup: 'M5 9h11v6a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4zM16 11h2a2 2 0 0 1 0 4h-2M8 3v3M12 3v3',
  bottle: 'M8 7h8l1 3v10H7V10zM10 4h4v3h-4z',
  tissue: 'M8 4h10a2 2 0 0 1 2 2v12H8M8 4a3 3 0 0 0 0 6 3 3 0 0 0 0-6zM8 10v8',
  bowl: 'M4 11h16a8 8 0 0 1-16 0zM9 4.5c0 1-1 1.5-1 2.5M13 4.5c0 1-1 1.5-1 2.5M17 4.5c0 1-1 1.5-1 2.5',
  drop: 'M12 3.5c3 3.6 6 6.9 6 10.2a6 6 0 0 1-12 0c0-3.3 3-6.6 6-10.2z',
  meat: 'M15 4a6 6 0 0 1 4 10l-6 6a4 4 0 0 1-6-1 3 3 0 0 1-3-4 4 4 0 0 1 1-5l6-5a6 6 0 0 1 4-1zM8 16l-2 2',
  fish: 'M3 12c3-4 8-6 13-3l4-3v12l-4-3c-5 3-10 1-13-3zM15 11h.01',
  snack: 'M6 4h12l-1 4 1 4-1 4 1 4H6l1-4-1-4 1-4zM10 10h4M10 14h4',
  bag: 'M5 9h14l-1 11H6zM9 9V7a3 3 0 0 1 6 0v2',
}

// 关键字 → 图标(小写比对;先比到先算)
const KEYWORDS = [
  [['蛋', 'egg'], 'egg'],
  [['奶', 'milk', '优格', '酸奶', 'yogurt', 'yakult', '养乐多'], 'milk'],
  [['菜', '葱', '姜', '蒜', '萝卜', '番茄', '西红柿', '土豆', '马铃薯', '洋葱', '菇', '豆芽', 'veg'], 'leaf'],
  [['果', '苹果', '香蕉', '橙', '葡萄', '西瓜', '草莓', '芒果', '榴莲', 'apple', 'banana', 'fruit'], 'apple'],
  [['面包', '吐司', 'bread', '饼干', 'cracker'], 'bread'],
  [['咖啡', '茶', 'coffee', 'tea', 'milo', '美禄'], 'cup'],
  [['洗', '沐浴', '洗发', '牙膏', '清洁', '漂白', 'soap', 'shampoo', '洗洁精', '洗衣'], 'bottle'],
  [['纸', 'tissue', '卫生', '湿巾'], 'tissue'],
  [['面', '米', '饭', 'noodle', 'rice', '泡面', 'maggi'], 'bowl'],
  [['水', 'water', '饮料', '可乐', 'coke', '果汁', 'juice', '油', '酱', 'sauce'], 'drop'],
  [['肉', '鸡', '猪', '牛', 'chicken', 'beef', 'pork', '香肠', 'sausage'], 'meat'],
  [['鱼', '虾', 'fish', 'prawn', '海鲜'], 'fish'],
  [['零食', '薯片', '巧克力', '糖', 'chips', 'chocolate', 'snack'], 'snack'],
]

export function itemIcon(name) {
  const n = String(name ?? '').toLowerCase()
  for (const [words, icon] of KEYWORDS) {
    if (words.some((w) => n.includes(w))) return ICONS[icon]
  }
  return ICONS.bag
}

// 链接 → 小标签上的字:Shopee、Lazada…其他就写网站名
const SHOPS = [
  ['shopee', 'Shopee'],
  ['lazada', 'Lazada'],
  ['tiktok', 'TikTok'],
  ['taobao', '淘宝'],
  ['tb.cn', '淘宝'],
  ['zalora', 'Zalora'],
  ['sephora', 'Sephora'],
  ['uniqlo', 'Uniqlo'],
  ['ikea', 'IKEA'],
  ['amazon', 'Amazon'],
]

// 打的链接没写 https:// 也可以;不是网址就当没写
export function normalizeLink(raw) {
  const s = String(raw ?? '').trim()
  if (!s) return null
  const withScheme = /^https?:\/\//i.test(s) ? s : `https://${s}`
  try {
    const url = new URL(withScheme)
    if (!url.hostname.includes('.')) return null
    return url.href
  } catch {
    return null
  }
}

export function linkLabel(link) {
  try {
    const host = new URL(link).hostname.replace(/^www\./, '')
    const shop = SHOPS.find(([key]) => host.includes(key))
    if (shop) return shop[1]
    const name = host.split('.').slice(-2, -1)[0] || host
    return name.length > 12 ? `${name.slice(0, 11)}…` : name.charAt(0).toUpperCase() + name.slice(1)
  } catch {
    return '链接'
  }
}

// 1267 → "RM 1,267"、12.5 → "RM 12.50"
export function formatRM(cents) {
  const amount = cents / 100
  const text = Number.isInteger(amount)
    ? amount.toLocaleString('en-US')
    : amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  return `RM ${text}`
}

// "这一趟":最后一次买到东西往前 12 小时内买到的,算同一趟去超市
const TRIP_MS = 12 * 60 * 60 * 1000
export function tripCount(items) {
  const times = items.filter((i) => i.is_bought && i.bought_at).map((i) => new Date(i.bought_at).getTime())
  if (!times.length) return 0
  const last = Math.max(...times)
  return times.filter((t) => last - t <= TRIP_MS).length
}

// 名字一样(不分大小写、前后空白)就算同一样东西:再加一次 = 把"最近买过"的那一样放回来
export const sameName = (a, b) => String(a).trim().toLowerCase() === String(b).trim().toLowerCase()

// 最近 12 小时内买到的(「要买」旁边的小圆环:这一趟买了几样)
export function boughtRecently(items, now = Date.now()) {
  return items.filter((i) => i.is_bought && i.bought_at && now - new Date(i.bought_at).getTime() <= TRIP_MS).length
}
