import { toDateStr } from './dates.js'

// 约会 → 回忆 用到的小计算(tests/dateMemory.test.js 测)

const HOUR = 3600e3
export const PROMPT_AFTER_H = 3 // 约会开始 3 小时后才问(还在约会的时候不要打扰)
export const PROMPT_WITHIN_D = 7 // 7 天以后就不再问了

// 首页要不要问这个约会:答应了、已经结束一阵子、一个星期内、还没记成回忆、自己没按过"这次不用"
export function needsMemory(invite, now = Date.now(), dismissed = []) {
  if (invite.status !== 'accepted' || invite.memory_id) return false
  if (dismissed.includes(invite.id)) return false
  const since = now - new Date(invite.starts_at).getTime()
  return since >= PROMPT_AFTER_H * HOUR && since <= PROMPT_WITHIN_D * 24 * HOUR
}

// 约会过去了没(约会页上的"记成回忆"按钮:开始时间过了就可以记)
export const isOver = (invite, now = Date.now()) => invite.status === 'accepted' && new Date(invite.starts_at).getTime() <= now

// "今天的约会 / 昨天的约会 / 3 天前的约会"
export function whenLabel(startsAt, now = new Date()) {
  const day = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const diff = Math.round((day(now) - day(new Date(startsAt))) / (24 * HOUR))
  if (diff <= 0) return '今天的约会'
  if (diff === 1) return '昨天的约会'
  return `${diff} 天前的约会`
}

// 回忆的日期:约会那天(照手机的时区)
export const memoryDay = (startsAt) => toDateStr(new Date(startsAt))
