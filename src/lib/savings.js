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
