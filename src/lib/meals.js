// 饮食页用的整理工具(纯函数,方便测试)

const add = (t, m) => ({
  kcal: t.kcal + Number(m.kcal),
  protein: t.protein + Number(m.protein),
  carbs: t.carbs + Number(m.carbs),
  fat: t.fat + Number(m.fat),
})

// 加起来:卡路里、蛋白质、碳水、脂肪
export function sumUp(list) {
  return list.reduce(add, { kcal: 0, protein: 0, carbs: 0, fat: 0 })
}

// 同一餐(同一个人、同一个时间存的)的几样合成一张卡:名字、合计、照片、每一行的 id(删的时候一起删)
export function groupMeals(rows) {
  const groups = new Map()
  for (const r of rows) {
    const key = `${r.user_id}|${r.eaten_at}`
    let g = groups.get(key)
    if (!g) {
      g = { key, user_id: r.user_id, eaten_at: r.eaten_at, photo_path: r.photo_path ?? null, names: [], ids: [], rows: [] }
      groups.set(key, g)
    }
    g.names.push(r.name)
    g.ids.push(r.id)
    g.rows.push(r)
    if (!g.photo_path && r.photo_path) g.photo_path = r.photo_path
  }
  return [...groups.values()]
    .map((g) => ({ ...g, name: g.names.join('、'), ...sumUp(g.rows) }))
    .sort((a, b) => b.eaten_at.localeCompare(a.eaten_at))
}

// "一起吃的":另一个人在前后 45 分钟内也记了一餐
export function togetherKeys(groups, minutes = 45) {
  const keys = new Set()
  for (const a of groups) {
    for (const b of groups) {
      if (a.user_id === b.user_id) continue
      if (Math.abs(new Date(a.eaten_at) - new Date(b.eaten_at)) <= minutes * 60000) keys.add(a.key)
    }
  }
  return keys
}

// "YYYY-MM-DD"(手机的本地时间)
export function localDay(date) {
  const d = new Date(date)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// 最近 7 天(今天在最后):每天吃了几 kcal、占目标几成
export function weekDays(rows, userId, goalKcal, today = new Date()) {
  const days = []
  for (let i = 6; i >= 0; i--) {
    const d = new Date(today)
    d.setHours(12, 0, 0, 0)
    d.setDate(d.getDate() - i)
    days.push({ day: localDay(d), weekday: '日一二三四五六'[d.getDay()], date: d.getDate(), kcal: 0, isToday: i === 0 })
  }
  const byDay = Object.fromEntries(days.map((d) => [d.day, d]))
  for (const r of rows) {
    if (r.user_id !== userId) continue
    const d = byDay[localDay(r.eaten_at)]
    if (d) d.kcal += Number(r.kcal)
  }
  return days.map((d) => ({ ...d, pct: goalKcal ? d.kcal / goalKcal : 0 }))
}
