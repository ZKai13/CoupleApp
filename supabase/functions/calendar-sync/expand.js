// 把 Google Calendar、iCloud 日历的 .ics 文字变成一件一件的行程。
// "每星期三上课"在 .ics 里只有一条规则,这里照规则排出 from ~ to 之间的每一次(时区、停课、改时间都算进去)。
// ICAL(npm 的 ical.js)由外面传进来:云端小程序(Deno)和测试(Node)都可以用这一份。

const MAX_STEPS = 20_000 // 一条规则最多数几次(每天一次的话 = 50 多年),免得怪规则数不完
const MAX_EVENTS = 3000

// 只收这两种网址,不然别人可以叫我们的小程序去打开任何网页
const ALLOWED = {
  google: /^https:\/\/calendar\.google\.com\/calendar\/ical\/[^/\s]+\/(private-[\w-]+|public)\/(basic|full)\.ics$/,
  icloud: /^https:\/\/p\d+-caldav\.icloud\.com\/published\/2\/[\w-]+$/,
}

// 整理贴进来的网址(iCloud 复制出来是 webcal:// 开头),认出是哪一家 → { source, url };都不是就回 null
export function readUrl(input) {
  const url = String(input ?? '').trim().replace(/^webcal:/i, 'https:').split(/[?#]/)[0]
  const source = Object.keys(ALLOWED).find((s) => ALLOWED[s].test(url))
  return source ? { source, url } : null
}

// 日历自己的名字(Classes、Gym…)。Google 主要的那个日历,名字就是 email,不拿来用
export function calendarName(text) {
  const line = text.replace(/\r?\n[ \t]/g, '').match(/^X-WR-CALNAME(?:;[^:\r\n]*)?:(.*)$/m)
  const name = (line?.[1] ?? '').replace(/\\([,;\\])/g, '$1').trim().slice(0, 60)
  return name.includes('@') ? '' : name
}

// ical.js 的时间 → 毫秒。没写时区的当作马来西亚时间(+8)
function toMs(time) {
  const ms = time.toUnixTime() * 1000
  return time.zone?.tzid === 'floating' ? ms - 8 * 3600_000 : ms
}

const dayStr = (t) => `${t.year}-${String(t.month).padStart(2, '0')}-${String(t.day).padStart(2, '0')}`

export function expandCalendar(ICAL, text, from, to) {
  const root = new ICAL.Component(ICAL.parse(text))
  if (root.name !== 'vcalendar') throw new Error('不是日历')
  for (const tz of root.getAllSubcomponents('vtimezone')) ICAL.TimezoneService.register(tz)
  const owner = String(root.getFirstPropertyValue('x-wr-calname') ?? '').toLowerCase()

  // 同一个 uid:一条"主要的" + 被单独改过的那几次
  const groups = new Map()
  for (const comp of root.getAllSubcomponents('vevent')) {
    if (!comp.getFirstPropertyValue('dtstart')) continue
    const uid = String(comp.getFirstPropertyValue('uid') ?? groups.size)
    if (!groups.has(uid)) groups.set(uid, { main: null, changed: [] })
    const group = groups.get(uid)
    if (comp.hasProperty('recurrence-id')) group.changed.push(comp)
    else group.main = comp
  }

  const out = []
  function put(uid, comp, start, end) {
    if (out.length >= MAX_EVENTS) return
    const value = (name) => String(comp.getFirstPropertyValue(name) ?? '').toUpperCase()
    if (value('status') === 'CANCELLED') return
    // 自己按了"不去"的邀请不放
    const declined = comp
      .getAllProperties('attendee')
      .some((a) => String(a.getFirstValue()).toLowerCase() === `mailto:${owner}` && a.getParameter('partstat') === 'DECLINED')
    if (declined) return
    const base = {
      title: String(comp.getFirstPropertyValue('summary') ?? '').trim().slice(0, 100),
      busy: value('transp') !== 'TRANSPARENT',
      is_private: ['PRIVATE', 'CONFIDENTIAL'].includes(value('class')),
    }
    if (start.isDate) {
      // 整天的:.ics 的结束日是"不包含"的那一天,要减一天
      const last = end.clone()
      if (end.compareDateOnlyTz(start, ICAL.Timezone.utcTimezone) > 0) last.adjust(-1, 0, 0, 0)
      const first = dayStr(start)
      const lastDay = dayStr(last)
      if (Date.parse(lastDay) + 86400_000 < from || Date.parse(first) > to) return
      out.push({ ...base, id: `${uid}/${first}`, first_day: first, last_day: lastDay })
    } else {
      const a = toMs(start)
      const b = toMs(end)
      if (b <= a || b <= from || a >= to) return
      out.push({ ...base, id: `${uid}/${a}`, starts_at: new Date(a).toISOString(), ends_at: new Date(b).toISOString() })
    }
  }

  for (const [uid, { main, changed }] of groups) {
    // 只被邀请去其中一次:没有主要的那条,直接放
    if (!main) {
      for (const comp of changed) {
        const e = new ICAL.Event(comp)
        put(uid, comp, e.startDate, e.endDate)
      }
      continue
    }
    const event = new ICAL.Event(main, { exceptions: changed, strictExceptions: true })
    if (!event.isRecurring()) {
      put(uid, main, event.startDate, event.endDate)
      continue
    }
    const each = event.iterator()
    for (let i = 0; i < MAX_STEPS; i++) {
      const next = each.next()
      if (!next || toMs(next) >= to) break
      const one = event.getOccurrenceDetails(next)
      put(uid, one.item.component, one.startDate, one.endDate)
    }
  }
  return out
}
