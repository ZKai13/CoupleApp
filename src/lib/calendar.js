// 一起的日历:把纪念日、约会、固定支出、时光胶囊、自己加的事(考试周、旅行…)排进同一个月历
// 这里只负责"哪一天有什么",画出来在 pages/Calendar.jsx

// 自己加的事有哪几种(要和 supabase/calendar_events.sql 的 check 一致)
export const EVENT_KINDS = [
  { value: 'exam', label: '考试' },
  { value: 'trip', label: '旅行' },
  { value: 'busy', label: '忙' },
  { value: 'other', label: '其他' },
]

const pad = (n) => String(n).padStart(2, '0')

// '2026-11' 这个月的每一天
export function monthDays(month) {
  const [y, m] = month.split('-').map(Number)
  const count = new Date(y, m, 0).getDate()
  return Array.from({ length: count }, (_, i) => `${month}-${pad(i + 1)}`)
}

// 时间 → 当地的日期和时间
function localDay(iso) {
  const d = new Date(iso)
  return { day: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, time: `${pad(d.getHours())}:${pad(d.getMinutes())}` }
}

// sources:{ anniversaries, dates, bills, letters: [{ id, open_on, title }], events }
// 回传 { '2026-11-08': [{ key, kind, title, sub, to, event }] }
export function buildMonth(month, sources) {
  const [y, mm] = month.split('-').map(Number)
  const days = monthDays(month)
  const lastDay = days.length
  const out = Object.fromEntries(days.map((d) => [d, []]))
  const put = (day, item) => out[day]?.push(item)

  // 纪念日:每年同一天。在一起那天写"在一起 N 周年"
  for (const a of sources.anniversaries ?? []) {
    if (Number(a.date.slice(5, 7)) !== mm) continue
    const dd = Number(a.date.slice(8, 10))
    if (dd > lastDay) continue // 2/29 在不是闰年的那年就跳过
    const years = y - Number(a.date.slice(0, 4))
    if (years < 0) continue
    const title = a.is_main ? (years === 0 ? '在一起那天' : `在一起 ${years} 周年`) : a.title
    put(`${month}-${pad(dd)}`, { key: `anniv-${a.id}`, kind: 'anniv', title, to: '/anniversary' })
  }

  // 约会
  for (const d of sources.dates ?? []) {
    const { day, time } = localDay(d.starts_at)
    put(day, { key: `date-${d.id}`, kind: 'date', title: d.title || '约会', sub: d.status === 'accepted' ? time : `${time} · 等回应`, to: '/dates' })
  }

  // 固定支出:31 号在短的月份当最后一天
  for (const b of sources.bills ?? []) {
    const dd = Math.min(b.day_of_month, lastDay)
    put(`${month}-${pad(dd)}`, { key: `bill-${b.id}`, kind: 'bill', title: b.title, sub: `RM${(b.amount_cents / 100).toFixed(2)}`, to: '/expenses' })
  }

  // 时光胶囊:哪天可以打开
  for (const l of sources.letters ?? []) {
    put(l.open_on, { key: `letter-${l.id}`, kind: 'letter', title: l.title, to: '/letters' })
  }

  // 自己加的事:可以跨好几天(考试周、旅行)
  for (const e of sources.events ?? []) {
    for (const day of days) {
      if (day >= e.start_day && day <= e.end_day) {
        put(day, { key: `event-${e.id}`, kind: e.kind, title: e.title, sub: e.start_day === e.end_day ? '' : `${Number(e.start_day.slice(5, 7))}/${Number(e.start_day.slice(8))} – ${Number(e.end_day.slice(5, 7))}/${Number(e.end_day.slice(8))}`, event: e })
      }
    }
  }
  return out
}
