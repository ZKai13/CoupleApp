// 经期:从以前记下的每一次,算出平均周期、平均天数、现在是第几天、下次大约哪天。
// 全部是纯计算(不碰数据库),所以可以单独测试(tests/periods.test.js)。
// 日期都是 "2026-11-28" 这样的文字,用 dates.js 的小工具换算
import { daysBetween, parseDate, toDateStr } from './dates.js'

export const DEFAULT_CYCLE = 28 // 还没有足够记录时,先当作 28 天一次
export const DEFAULT_LENGTH = 5 // 每次先当作 5 天
const MAX_OPEN_DAYS = 10 // 忘了按"结束了":开始超过 10 天就当作已经结束

export const FLOWS = [
  { value: 'light', label: '少', drops: 1 },
  { value: 'medium', label: '中', drops: 2 },
  { value: 'heavy', label: '多', drops: 3 },
]

export const SYMPTOMS = ['肚子痛', '腰酸', '头痛', '想吃甜的', '没力气', '情绪低落', '长痘', '胸胀']

const addDays = (str, n) => {
  const d = parseDate(str)
  d.setDate(d.getDate() + n)
  return toDateStr(d)
}
const avg = (list) => Math.round(list.reduce((a, b) => a + b, 0) / list.length)

// periods:[{ start_on, end_on }](顺序随便);today:"2026-11-28"
export function periodSummary(periods, today) {
  const list = [...periods].sort((a, b) => a.start_on.localeCompare(b.start_on))

  // 每一次实际的结束日:没按"结束了"的,用"开始 + 平均天数"补(还在进行中的除外)
  const lengths = list
    .filter((p) => p.end_on)
    .map((p) => daysBetween(parseDate(p.start_on), parseDate(p.end_on)) + 1)
    .filter((n) => n >= 1 && n <= 15)
  const avgLength = lengths.length ? avg(lengths.slice(-6)) : DEFAULT_LENGTH

  // 周期 = 这次开始到下次开始隔几天。太短、太长(可能是忘了记)的不算
  const gaps = []
  for (let i = 1; i < list.length; i++) {
    const gap = daysBetween(parseDate(list[i - 1].start_on), parseDate(list[i].start_on))
    if (gap >= 15 && gap <= 60) gaps.push(gap)
  }
  const avgCycle = gaps.length ? avg(gaps.slice(-6)) : DEFAULT_CYCLE

  const last = list[list.length - 1] ?? null
  // 现在是不是在经期里:今天在开始和结束之间(还没按结束的,最多算 10 天)
  let current = null
  if (last && last.start_on <= today) {
    const day = daysBetween(parseDate(last.start_on), parseDate(today)) + 1
    const open = !last.end_on && day <= MAX_OPEN_DAYS
    if (open || (last.end_on && today <= last.end_on)) {
      current = { period: last, day, left: Math.max(0, avgLength - day) }
    }
  }

  // 下次大约哪天:最后一次开始 + 平均周期。已经过了那天还没来 = 推迟了几天
  const nextStart = last ? addDays(last.start_on, avgCycle) : null
  const daysToNext = nextStart ? daysBetween(parseDate(today), parseDate(nextStart)) : null
  // 一个周期里的第几天(画圆环用):从最后一次开始算
  const cycleDay = last ? daysBetween(parseDate(last.start_on), parseDate(today)) + 1 : null

  return {
    avgCycle,
    avgLength,
    hasHistory: gaps.length > 0,
    current,
    nextStart,
    daysToNext,
    late: daysToNext !== null && daysToNext < 0 && !current ? -daysToNext : 0,
    cycleDay,
  }
}

// 某一天是什么:'period'(来了)、'predicted'(预测会来)或 null。月历用
export function dayKind(day, periods, summary, today) {
  for (const p of periods) {
    const end = p.end_on ?? (p === summary.current?.period ? today : addDays(p.start_on, summary.avgLength - 1))
    if (day >= p.start_on && day <= end) return 'period'
  }
  if (summary.nextStart && day > today && !summary.current) {
    const start = summary.late ? addDays(today, 1) : summary.nextStart
    if (day >= start && day <= addDays(start, summary.avgLength - 1)) return 'predicted'
  }
  return null
}

// 以前的周期(新的在前):每一次几天、到下一次隔几天。最多 6 次
export function cycleHistory(periods, summary) {
  const list = [...periods].sort((a, b) => a.start_on.localeCompare(b.start_on))
  return list
    .map((p, i) => {
      const next = list[i + 1]
      const length = p.end_on ? daysBetween(parseDate(p.start_on), parseDate(p.end_on)) + 1 : null
      const cycle = next ? daysBetween(parseDate(p.start_on), parseDate(next.start_on)) : null
      return { period: p, length, cycle: cycle ?? summary.avgCycle, ongoing: !next }
    })
    .reverse()
    .slice(0, 6)
}
