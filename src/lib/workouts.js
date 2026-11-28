// 健身打卡的部位。value 对应数据库 parts 字段(要和 supabase/workouts.sql 里的一致)
export const PARTS = [
  { value: 'chest', label: '胸' },
  { value: 'back', label: '背' },
  { value: 'legs', label: '腿' },
  { value: 'shoulders', label: '肩' },
  { value: 'arms', label: '手臂' },
  { value: 'core', label: '核心' },
  { value: 'cardio', label: '有氧' },
  { value: 'other', label: '其他' },
]

// ['legs', 'cardio'] -> "腿 · 有氧"(按上面的顺序排)
export function partsLabel(parts) {
  return PARTS.filter((p) => parts.includes(p.value))
    .map((p) => p.label)
    .join(' · ')
}

// ---- 健身页的统计(纯函数,方便测试)----

// 某一天所在那一周的礼拜一(礼拜一算一周的开始),"YYYY-MM-DD"
export function mondayOf(dayStr) {
  const d = new Date(`${dayStr}T12:00:00`)
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7))
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function addDaysStr(dayStr, n) {
  const d = new Date(`${dayStr}T12:00:00`)
  d.setDate(d.getDate() + n)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// 连续几周都有练(一周练过一天就算)。这一周还没练不算断:从上一周开始往回数
// days:这个人练过的日子 ["2026-11-28", ...]
export function weekStreak(days, today) {
  const weeks = new Set(days.map(mondayOf))
  let week = mondayOf(today)
  if (!weeks.has(week)) week = addDaysStr(week, -7)
  let n = 0
  while (weeks.has(week)) {
    n++
    week = addDaysStr(week, -7)
  }
  return n
}

// 这一周(礼拜一到礼拜天)每天练了没:[{ day, w: '一', done, isToday, future }]
export function thisWeek(days, today) {
  const set = new Set(days)
  const start = mondayOf(today)
  return '一二三四五六日'.split('').map((w, i) => {
    const day = addDaysStr(start, i)
    return { day, w, done: set.has(day), isToday: day === today, future: day > today }
  })
}

// 每个部位练了几次(多的在前面,没练过的不列)
export function partCounts(rows) {
  const n = {}
  for (const r of rows) for (const p of r.parts ?? []) n[p] = (n[p] ?? 0) + 1
  return PARTS.filter((p) => n[p.value]).map((p) => ({ ...p, n: n[p.value] })).sort((a, b) => b.n - a.n)
}

// 最久没练的主要部位(胸背腿肩手臂核心):超过 7 天没练才提醒。从来没练过的不算(可能本来就不练)
export function stalePart(rows, today, minDays = 7) {
  const MAIN = ['chest', 'back', 'legs', 'shoulders', 'arms', 'core']
  const last = {}
  for (const r of rows) for (const p of r.parts ?? []) if (MAIN.includes(p) && (!last[p] || r.day > last[p])) last[p] = r.day
  let worst = null
  for (const [part, day] of Object.entries(last)) {
    const ago = Math.round((new Date(`${today}T12:00:00`) - new Date(`${day}T12:00:00`)) / 86400000)
    if (ago >= minDays && (!worst || ago > worst.days)) worst = { part, label: PARTS.find((p) => p.value === part).label, days: ago }
  }
  return worst
}
