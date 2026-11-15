// 首页"今天发生了什么":把今天两个人做的事排成一条时间线(新的在上面)。
// 这里只负责"怎么说、怎么排",资料由 components/TodayFeed.jsx 拿回来,方便测试

const money = (cents) => (cents / 100).toFixed(2)

// data:{ photos, statuses, expenses, workouts, notes, miss, nudges, answers, letters, deposits }
// labels:{ name(id) → 名字, status(value) → 状态文字, parts(parts) → 健身部位, nudge(kind) → 需要的文字, goal(id) → 存钱目标名字 }
export function buildFeed(data, labels) {
  const items = []
  const add = (key, who, text, at) => items.push({ key, who, text, at })
  const name = labels.name

  for (const p of data.photos ?? []) add(`photo-${p.id}`, p.user_id, '拍了今天的一张', p.created_at)
  for (const s of data.statuses ?? []) add(`status-${s.user_id}`, s.user_id, `在${labels.status(s.mood)}`, s.updated_at)
  for (const e of data.expenses ?? []) add(`expense-${e.id}`, e.paid_by, `记了一笔「${e.title}」RM${money(e.amount_cents)}`, e.created_at)
  for (const w of data.workouts ?? []) add(`workout-${w.id}`, w.user_id, `练了 ${labels.parts(w.parts)}`, w.created_at)
  for (const n of data.nudges ?? []) add(`nudge-${n.id}`, n.from_user, `说「${labels.nudge(n.kind)}」`, n.created_at)
  for (const l of data.letters ?? []) add(`letter-${l.id}`, l.from_user, '写了一封信', l.created_at)
  for (const d of data.deposits ?? []) {
    const verb = d.amount_cents > 0 ? '存了' : '拿出'
    add(`deposit-${d.id}`, d.user_id, `${verb} RM${money(Math.abs(d.amount_cents))} 到「${labels.goal(d.goal_id)}」`, d.created_at)
  }

  // 小纸条、想你:一个人一条("传了 3 张小纸条"),时间用最新的那一次
  const grouped = (rows, whoKey, text) => {
    const by = {}
    for (const r of rows ?? []) {
      const who = r[whoKey]
      by[who] = by[who] ?? { count: 0, at: r.created_at }
      by[who].count++
      if (r.created_at > by[who].at) by[who].at = r.created_at
    }
    return Object.entries(by).map(([who, g]) => ({ who, ...g, text: text(g.count) }))
  }
  for (const g of grouped(data.notes, 'added_by', (n) => `传了 ${n} 张小纸条`)) add(`notes-${g.who}`, g.who, g.text, g.at)
  for (const g of grouped(data.miss, 'from_user', (n) => `按了 ${n} 次想你`)) add(`miss-${g.who}`, g.who, g.text, g.at)

  // 有时间的按时间排(新的在上面),每日一问(不知道几点答的)放最后
  items.sort((a, b) => (b.at ?? '').localeCompare(a.at ?? ''))
  for (const a of data.answers ?? []) add(`answer-${a.user_id}`, a.user_id, '答了今日一问', null)

  return items.map((item) => ({ ...item, name: name(item.who) }))
}
