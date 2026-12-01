import { toDateStr } from './dates.js'

// 一周小结(首页的卡片):什么时候出现、看哪一周、要说哪几句。纯计算,tests/weekRecap.test.js 测

// 星期天傍晚 6 点以后到星期一结束,看"刚过完的这一周"(星期一到星期天);其他时候不出现 = null
export function recapWeek(now = new Date()) {
  const dow = now.getDay() // 0 = 星期天
  if (!(dow === 0 && now.getHours() >= 18) && dow !== 1) return null
  const sunday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (dow === 1 ? 1 : 0))
  const monday = new Date(sunday.getFullYear(), sunday.getMonth(), sunday.getDate() - 6)
  return { start: toDateStr(monday), end: toDateStr(sunday) }
}

const money = (cents) => (cents / 100).toLocaleString('en-US', { maximumFractionDigits: 0 })

// data:{ photoDays, missMine, missTheirs, spentCents, gymMine, gymTheirs, memories };是 0 的那句不说
export function weekLines(data, other = 'ta') {
  const lines = []
  if (data.photoDays > 0) lines.push({ key: 'photo', big: data.photoDays, unit: '天', text: '两个人都拍了每天一张' })
  const miss = (data.missMine ?? 0) + (data.missTheirs ?? 0)
  if (miss > 0) lines.push({ key: 'miss', big: miss, unit: '次', text: `想了对方(你 ${data.missMine ?? 0} · ${other} ${data.missTheirs ?? 0})` })
  if (data.spentCents > 0) lines.push({ key: 'spent', big: `RM ${money(data.spentCents)}`, unit: '', text: '一起花了' })
  const gym = (data.gymMine ?? 0) + (data.gymTheirs ?? 0)
  if (gym > 0) lines.push({ key: 'gym', big: gym, unit: '次', text: `去健身(你 ${data.gymMine ?? 0} · ${other} ${data.gymTheirs ?? 0})` })
  if (data.memories > 0) lines.push({ key: 'mem', big: data.memories, unit: '个', text: '新的回忆' })
  return lines
}

// 两个人同一天都拍了的天数
export function bothDays(rows) {
  const byDay = new Map()
  for (const r of rows) byDay.set(r.day, (byDay.get(r.day) ?? new Set()).add(r.user_id))
  return [...byDay.values()].filter((s) => s.size >= 2).length
}
