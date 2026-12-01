import { daysBetween, parseDate } from './dates.js'

// 「月亮」页用到的(纯计算,tests/moons.test.js 测)

export const SLOTS = [
  { value: 'morning', label: '早上' },
  { value: 'afternoon', label: '下午' },
  { value: 'night', label: '晚上' },
  { value: 'late', label: '深夜' },
]

export const PROTECTIONS = [
  { value: 'condom', label: '安全套' },
  { value: 'other', label: '其他' },
  { value: 'none', label: '没有' },
]

// 现在几点 → 默认选哪个时段
export function slotNow(date = new Date()) {
  const h = date.getHours()
  if (h >= 5 && h < 12) return 'morning'
  if (h >= 12 && h < 18) return 'afternoon'
  if (h >= 18 && h < 23) return 'night'
  return 'late'
}

// 上面的三个数字:这个月几次、距离上次几天、平均一周几次(最近 8 周)
export function moonStats(moons, today) {
  const month = today.slice(0, 7)
  const thisMonth = moons.filter((m) => m.day.slice(0, 7) === month).length
  const last = moons.map((m) => m.day).filter((d) => d <= today).sort().pop() ?? null
  const sinceLast = last ? daysBetween(parseDate(last), parseDate(today)) : null
  const recent = moons.filter((m) => m.day <= today && daysBetween(parseDate(m.day), parseDate(today)) < 56).length
  const perWeek = Math.round((recent / 8) * 10) / 10
  return { thisMonth, sinceLast, perWeek }
}
