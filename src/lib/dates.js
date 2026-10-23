// 日期小工具。数据库里的日期是 "2026-08-19" 这样的文字,这里统一用"本地时间的 0 点"来算,
// 避免时区差几个小时,导致天数多一天或少一天。

const DAY = 24 * 60 * 60 * 1000

export function parseDate(str) {
  const [y, m, d] = str.split('-').map(Number)
  return new Date(y, m - 1, d)
}

export function today() {
  const now = new Date()
  return new Date(now.getFullYear(), now.getMonth(), now.getDate())
}

// a 到 b 隔了几天(b 比 a 晚就是正数)
export function daysBetween(a, b) {
  const utcA = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())
  const utcB = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate())
  return Math.round((utcB - utcA) / DAY)
}

// 在一起第几天:在一起的那天算第 1 天
export function daysTogether(startStr) {
  return daysBetween(parseDate(startStr), today()) + 1
}

// 离下一个纪念日还有几天(每年重复,今天就是纪念日则返回 0)
export function daysUntilNext(dateStr) {
  const t = today()
  const d = parseDate(dateStr)
  let next = new Date(t.getFullYear(), d.getMonth(), d.getDate())
  if (next < t) next = new Date(t.getFullYear() + 1, d.getMonth(), d.getDate())
  return daysBetween(t, next)
}

// 下一个整数里程碑,比如第 100 天、365 天
const MILESTONES = [100, 200, 300, 365, 500, 600, 700, 730, 1000, 1095, 1500, 1825]

export function nextMilestone(days) {
  const target = MILESTONES.find((m) => m > days)
  return target ? { target, left: target - days } : null
}

export function formatDate(str) {
  const [y, m, d] = str.split('-').map(Number)
  return `${y} 年 ${m} 月 ${d} 日`
}
