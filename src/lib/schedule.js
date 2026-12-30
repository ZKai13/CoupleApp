// 行程:某一天两个人各有什么、画在哪里、几点到几点都有空
// 这里只算,画出来在 pages/Schedule.jsx

import { parseDate, toDateStr } from './dates.js'

const DAY_MIN = 24 * 60

// '09:30' 或 '09:30:00' → 570(从 0 点算起第几分钟)
export function toMinutes(time) {
  const [h, m] = time.split(':').map(Number)
  return h * 60 + m
}

// 570 → '9:30'
export const clock = (min) => `${Math.floor(min / 60)}:${String(min % 60).padStart(2, '0')}`

export function addDays(day, n) {
  const d = parseDate(day)
  return toDateStr(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n))
}

// 那一天所在的星期:星期日到星期六
export function weekOf(day) {
  const first = addDays(day, -parseDate(day).getDay())
  return Array.from({ length: 7 }, (_, i) => addDays(first, i))
}

// 自己加的这一件,那天有没有(每星期的:同一个星期几、还没结束、那天没被删掉)
export function happensOn(event, day) {
  if (!event.weekly) return event.day === day
  return (
    day >= event.day &&
    parseDate(day).getDay() === parseDate(event.day).getDay() &&
    (!event.until || day <= event.until) &&
    !(event.skip_days ?? []).includes(day)
  )
}

// 那一天的全部行程,照时间排。
// events = 自己加的;linked = 从 Google / iCloud 来的(title 是 null = 对方只让我看到"忙")
export function itemsOn(day, events, linked) {
  const out = []
  for (const e of events) {
    if (happensOn(e, day)) out.push({ key: e.id, user_id: e.user_id, title: e.title, start: toMinutes(e.start_time), end: toMinutes(e.end_time), busy: true, event: e })
  }
  const dayStart = parseDate(day).getTime()
  const dayEnd = parseDate(addDays(day, 1)).getTime()
  for (const e of linked) {
    const item = { key: `${e.source}-${e.id}`, user_id: e.user_id, title: e.title === null ? '忙' : e.title || '(没有名字)', busy: e.busy, source: e.source }
    if (e.first_day) {
      if (e.first_day <= day && e.last_day >= day) out.push({ ...item, allDay: true, start: 0, end: DAY_MIN })
      continue
    }
    // 跨过午夜的:只画今天这一段
    const a = Math.max(new Date(e.starts_at).getTime(), dayStart)
    const b = Math.min(new Date(e.ends_at).getTime(), dayEnd)
    if (b > a) out.push({ ...item, start: Math.round((a - dayStart) / 60000), end: Math.round((b - dayStart) / 60000) })
  }
  return out.sort((a, b) => a.start - b.start || a.end - b.end)
}

// 同一个人同一时间有两件事:左右分开放。每一件多了 lane(第几格)、lanes(一共几格)
export function withLanes(items) {
  const out = []
  let group = []
  let groupEnd = -1
  const close = () => {
    const lanes = Math.max(0, ...group.map((i) => i.lane)) + 1
    out.push(...group.map((i) => ({ ...i, lanes })))
    group = []
  }
  for (const item of items) {
    if (group.length > 0 && item.start >= groupEnd) close()
    let lane = 0
    while (group.some((i) => i.lane === lane && i.end > item.start)) lane++
    group.push({ ...item, lane })
    groupEnd = group.length === 1 ? item.end : Math.max(groupEnd, item.end)
  }
  if (group.length > 0) close()
  return out
}

// 两个人都有空的时间:夹在两件事中间、至少 1 小时的。
// 有一个人那天什么都没放,就不猜(可能只是还没放进来)
export function sharedGaps(mine, theirs) {
  const busy = (list) => list.filter((i) => i.busy && !i.allDay)
  if (busy(mine).length === 0 || busy(theirs).length === 0) return []
  const all = [...busy(mine), ...busy(theirs)].sort((a, b) => a.start - b.start)
  const gaps = []
  let end = all[0].end
  for (const i of all) {
    if (i.start - end >= 60) gaps.push({ start: end, end: i.start })
    end = Math.max(end, i.end)
  }
  return gaps
}

// 首页那一行:现在正在做的(有两件就看刚开始的那件),没有就是下一件;今天都结束了 = null
export function nextUp(items, now) {
  const list = items.filter((i) => i.busy && !i.allDay && i.end > now)
  const current = list.filter((i) => i.start <= now).at(-1)
  if (current) return { ...current, now: true }
  return list[0] ? { ...list[0], now: false } : null
}

export function duration(min) {
  const h = Math.floor(min / 60)
  const m = min % 60
  return [h && `${h} 小时`, m && `${m} 分钟`].filter(Boolean).join(' ')
}

// 时间表从几点画到几点:平常 9 点到 18 点,有更早更晚的就拉长
export function hourRange(items) {
  const timed = items.filter((i) => !i.allDay)
  return {
    from: Math.min(9, ...timed.map((i) => Math.floor(i.start / 60))),
    to: Math.max(18, ...timed.map((i) => Math.ceil(i.end / 60))),
  }
}
