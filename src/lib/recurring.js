// 固定支出(房租、Netflix…):每个月的第几号到了,就出现在记账页的"待确认"里,点一下就记好。
// 不用服务器每天去检查:打开 app 的时候算一下"这个月到了没、记过没"就好

const pad = (n) => String(n).padStart(2, '0')

// '2026-11'
export function monthStr(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}`
}

// 每月 31 号的,在只有 30 天(或 2 月)的月份就当最后一天
export function dueDay(day, date) {
  const last = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate()
  return Math.min(day, last)
}

// 这个月的哪一天到期:'2026-11-08'
export function dueDate(item, now = new Date()) {
  return `${monthStr(now)}-${pad(dueDay(item.day_of_month, now))}`
}

// 到期了、这个月还没记(也没跳过)的
// done_month 是"最后处理过的月份",比这个月早就是还没处理
export function dueRecurring(list, now = new Date()) {
  const month = monthStr(now)
  return (list ?? []).filter((item) => (item.done_month ?? '') < month && dueDay(item.day_of_month, now) <= now.getDate())
}
