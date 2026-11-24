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

// 把日期变成数据库用的文字:2026-10-29(按手机的本地时间)
export function toDateStr(d) {
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

// 今天,文字格式
export function todayStr() {
  return toDateStr(new Date())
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

// 今天是不是值得庆祝的大日子:在一起 N 周年,或第 100 / 365 / 1000… 天(和早上的通知用同一份 MILESTONES)。
// 是的话返回印章上要写的 { number, unit },不是就 null
export function celebration(startStr) {
  const start = parseDate(startStr)
  const t = today()
  const years = t.getFullYear() - start.getFullYear()
  if (years >= 1 && daysUntilNext(startStr) === 0) return { number: years, unit: '周年' }
  const days = daysTogether(startStr)
  if (MILESTONES.includes(days)) return { number: days, unit: '天' }
  return null
}

// 刚过的里程碑:第 N 天之后 within 天以内(包括当天),返回 N;首页放"我们的前 N 天"回顾的入口
export function recentMilestone(startStr, within = 7) {
  const days = daysTogether(startStr)
  return MILESTONES.find((m) => days >= m && days - m < within) ?? null
}

// 快到的里程碑(包括今天刚好是):within 天以内才算,用来在首页提醒
export function milestoneSoon(days, within = 7) {
  const target = MILESTONES.find((m) => m >= days)
  return target && target - days <= within ? { target, left: target - days } : null
}

// 下面三个处理的是"带时间的时刻",比如数据库里的 created_at

// 同一天的纸条要归到一起,所以需要一个"这是哪一天"的标记
export function dayKey(iso) {
  const d = new Date(iso)
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`
}

// 今天 / 昨天 / 10 月 23 日
export function dayLabel(iso) {
  const d = new Date(iso)
  const diff = daysBetween(new Date(d.getFullYear(), d.getMonth(), d.getDate()), today())
  if (diff === 0) return '今天'
  if (diff === 1) return '昨天'
  return `${d.getMonth() + 1} 月 ${d.getDate()} 日`
}

// 14:05
export function timeLabel(iso) {
  const d = new Date(iso)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

// 刚刚 / 10 分钟前 / 3 小时前(状态卡右上角用)
export function agoLabel(iso) {
  const minutes = Math.floor((Date.now() - new Date(iso)) / 60000)
  if (minutes < 1) return '刚刚'
  if (minutes < 60) return `${minutes} 分钟前`
  return `${Math.floor(minutes / 60)} 小时前`
}

export function formatDate(str) {
  const [y, m, d] = str.split('-').map(Number)
  return `${y} 年 ${m} 月 ${d} 日`
}

// "2026-10-26" -> "10/26 星期一"(账单按天分组时的小标题)
export function dayHeading(str) {
  const d = parseDate(str)
  const weekday = '日一二三四五六'[d.getDay()]
  return `${d.getMonth() + 1}/${d.getDate()} 星期${weekday}`
}

// 月份加减:'2026-10' 加 -1 变成 '2026-09'(跨年也对)。记账、分析、日历、健身、状态日历都用
export function shiftMonth(month, delta) {
  const [y, m] = month.split('-').map(Number)
  const d = new Date(y, m - 1 + delta, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

// 时间 → "11 月 7 日"(存钱记录、测验记录用)
export function monthDayLabel(iso) {
  const d = new Date(iso)
  return `${d.getMonth() + 1} 月 ${d.getDate()} 日`
}
