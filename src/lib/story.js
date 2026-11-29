// 纪念日页的「我们的故事」:把在一起那天、走过的里程碑、以后的日子排成一条时间线
import { daysBetween, parseDate, toDateStr } from './dates.js'

// 整数天的里程碑(周年另外算,所以这里不放 365、730…)
const DAY_MARKS = [100, 200, 300, 500, 600, 700, 1000, 1500, 2000]

const YEAR_WORDS = ['', '一', '两', '三', '四', '五', '六', '七', '八', '九', '十']
const yearTitle = (n) => (YEAR_WORDS[n] ? `${YEAR_WORDS[n]}周年` : `${n} 周年`)

// 某个日期(每年重复)今天以后(包括今天)的下一次
function nextOccurrence(dateStr, t) {
  const d = parseDate(dateStr)
  let next = new Date(t.getFullYear(), d.getMonth(), d.getDate())
  if (next < t) next = new Date(t.getFullYear() + 1, d.getMonth(), d.getDate())
  return next
}

// main:在一起那天(可能没有);others:其他纪念日;t:今天 0 点
// 回传 { days, next, items }
//   items 由旧到新,每个 { key, kind: 'done'|'now'|'next', date, title, sub, item? }
//   item = 点了可以修改的那一个纪念日
export function storyTimeline(main, others, t) {
  const past = []
  const future = []
  let days = null

  if (main) {
    const start = parseDate(main.date)
    days = daysBetween(start, t) + 1
    past.push({ key: 'start', date: start, title: main.title || '在一起', sub: '第 1 天' })
    for (const n of DAY_MARKS) {
      const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + n - 1)
      const entry = { key: `d${n}`, date, title: `第 ${n} 天`, sub: '' }
      if (n < days) past.push(entry)
      else {
        future.push(entry)
        break // 以后的只放下一个,太远的不用排
      }
    }
    for (let y = 1; ; y++) {
      const date = new Date(start.getFullYear() + y, start.getMonth(), start.getDate())
      const entry = { key: `y${y}`, date, title: yearTitle(y), sub: '' }
      if (date < t) past.push(entry)
      else {
        future.push(entry)
        break
      }
    }
  }

  for (const item of others) {
    const d = parseDate(item.date)
    // 在一起之后才发生的事(第一次旅行之类):放进走过的路
    if (main && d >= parseDate(main.date) && d < t) past.push({ key: `p${item.id}`, date: d, title: item.title, item })
    future.push({ key: `n${item.id}`, date: nextOccurrence(item.date, t), title: item.title, item })
  }

  // 未来的:离今天几天
  for (const f of future) f.left = daysBetween(t, f.date)
  future.sort((a, b) => a.left - b.left || a.title.localeCompare(b.title))
  past.sort((a, b) => a.date - b.date)
  const next = future[0] ?? null

  const items = [
    ...past.map((p) => ({ ...p, kind: 'done', sub: p.sub ?? (days ? `第 ${daysBetween(parseDate(main.date), p.date) + 1} 天` : '') })),
  ]
  if (main) {
    items.push({
      key: 'now',
      kind: 'now',
      date: t,
      title: `第 ${days} 天`,
      sub: next ? (next.left === 0 ? `今天是${next.title}` : `下一个:${next.title} · ${next.left} 天`) : '',
    })
  }
  for (const f of future) {
    items.push({ ...f, kind: 'next', sub: f.left === 0 ? '就是今天' : `还有 ${f.left} 天` }) // 以后的:都写还有几天
  }
  return { days, next, items: items.map((x) => ({ ...x, dateStr: toDateStr(x.date) })) }
}
