// 一起存钱:算一个目标存了多少、两个人各存了多少、到了几成
export function goalProgress(goal, deposits, myId) {
  const mine = deposits.filter((d) => d.goal_id === goal.id)
  const total = mine.reduce((sum, d) => sum + d.amount_cents, 0)
  const byMe = mine.filter((d) => d.user_id === myId).reduce((sum, d) => sum + d.amount_cents, 0)
  const byThem = total - byMe
  // 进度条:每个人各占几成(拿出来比存进去多的人算 0,总共不超过 100%)
  const scale = Math.max(total, goal.target_cents)
  return {
    total,
    byMe,
    byThem,
    left: Math.max(0, goal.target_cents - total),
    full: total >= goal.target_cents,
    mePct: (Math.max(0, byMe) / scale) * 100,
    themPct: (Math.max(0, byThem) / scale) * 100,
  }
}

// 照这个速度,大概哪一天存满?
// 用第一笔到今天的平均速度(至少算 7 天,刚开始存的那几天才不会算得太夸张)。
// 回传 Date;还没开始存、速度是 0 或负、已经满了 → null
const DAY = 24 * 60 * 60 * 1000
export function projectFull(goal, deposits, now = new Date()) {
  const mine = deposits.filter((d) => d.goal_id === goal.id)
  if (mine.length === 0) return null
  const total = mine.reduce((sum, d) => sum + d.amount_cents, 0)
  if (total <= 0 || total >= goal.target_cents) return null
  const first = Math.min(...mine.map((d) => new Date(d.created_at).getTime()))
  const days = Math.max(7, (now.getTime() - first) / DAY)
  const perDay = total / days
  const left = goal.target_cents - total
  return new Date(now.getTime() + Math.ceil(left / perDay) * DAY)
}
