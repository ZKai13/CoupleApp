import { daysBetween, parseDate, toDateStr } from './dates.js'

// 下次见面(纯计算,tests/meet.test.js 测)
// 平常:星期一到五见面,周末不见。有自己设的日子(manual,今天或以后)就照那天
export function nextMeet(today, manual = []) {
  const set = manual.filter((d) => d >= today).sort()[0]
  if (set) return { day: set, left: daysBetween(parseDate(today), parseDate(set)), manual: true }
  const d = parseDate(today)
  while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() + 1)
  const day = toDateStr(d)
  return { day, left: daysBetween(parseDate(today), d), manual: false }
}

const WEEK = '日一二三四五六'
export function meetLabel(meet) {
  if (meet.left === 0) return '今天见面'
  if (meet.left === 1) return '明天见'
  return `还有 ${meet.left} 天见面`
}

export function meetDay(day) {
  const d = parseDate(day)
  return `${d.getMonth() + 1}/${d.getDate()} 星期${WEEK[d.getDay()]}`
}
