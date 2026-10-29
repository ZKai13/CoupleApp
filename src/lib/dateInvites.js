import { supabase } from './supabase'
import { daysBetween, today } from './dates'

// 约会时间:"11月2日 周六 14:00"
export function inviteWhen(iso) {
  const d = new Date(iso)
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getMonth() + 1}月${d.getDate()}日 周${'日一二三四五六'[d.getDay()]} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

// 离约会还有几天:今天 / 明天 / 还有 N 天(已经过了就不写)
export function inviteCountdown(iso) {
  const d = new Date(iso)
  const left = daysBetween(today(), new Date(d.getFullYear(), d.getMonth(), d.getDate()))
  if (left < 0) return ''
  if (left === 0) return '就是今天'
  if (left === 1) return '明天'
  return `还有 ${left} 天`
}

// 对方回应:answer 是 'accepted'(答应)或 'change'(想改一下,message 写想改什么)。
// 走数据库里的 respond_date_invite,只能改"回应"那两格,改不到时间地点
export async function respondInvite(id, answer, message = null) {
  const { error } = await supabase.rpc('respond_date_invite', { invite_id: id, answer, message })
  if (error) throw error
}

// 首页弹窗按了"等下再看"的邀请。放在这里(不是 state)是为了切换页面再回首页也不会又跳出来;
// 关掉 app 重开就清空,所以下次打开还会再提醒
export const laterInvites = new Set()
