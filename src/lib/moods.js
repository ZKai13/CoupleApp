// 今天的状态:在做什么。value 存进数据库 daily_status.mood 字段。
// 选「自己写」的时候,存的就是自己写的那几个字(最多 12 个字,见 supabase/daily_status_custom.sql)
export const STATUSES = [
  { value: 'class', label: '上课中' },
  { value: 'study', label: '复习中' },
  { value: 'work', label: '打工中' },
  { value: 'eating', label: '在吃饭' },
  { value: 'commute', label: '在路上' },
  { value: 'gym', label: '运动中' },
  { value: 'rest', label: '休息中' },
]

// 自己写的最多几个字(要和数据库里的限制一样)
export const CUSTOM_MAX = 12

// 改版以前存的是心情,日历里翻到以前的日子还要认得
const OLD_MOODS = {
  happy: '开心',
  miss: '想你',
  calm: '平静',
  driven: '有干劲',
  tired: '累了',
  annoyed: '烦',
  sad: '难过',
  sick: '不舒服',
}

// 是不是那几个现成的选项(不是的话就是自己写的)
export function isPreset(value) {
  return STATUSES.some((s) => s.value === value)
}

// 数据库里存的值 → 给人看的字。自己写的直接显示原文;没有就是 null
export function statusLabel(value) {
  if (!value) return null
  return STATUSES.find((s) => s.value === value)?.label ?? OLD_MOODS[value] ?? value
}

// 每个状态的颜色(CSS 变量,深色模式会换)。自己写的、以前的心情:灰色
const STATUS_COLORS = {
  class: 'var(--status-class)',
  study: 'var(--status-study)',
  work: 'var(--status-work)',
  eating: 'var(--status-eating)',
  commute: 'var(--status-commute)',
  gym: 'var(--status-gym)',
  rest: 'var(--status-rest)',
}
export function statusColor(value) {
  return STATUS_COLORS[value] ?? 'var(--status-other)'
}

// 这个月的总结:每个人每个状态几天(多的在前)、两个人同一天同一个状态的日子
// rows:[{ user_id, day, mood }];ids:两个人的 id(顺序就是画面上的顺序)
export function monthSummary(rows, ids) {
  const perPerson = {}
  for (const id of ids) {
    const n = {}
    for (const r of rows) if (r.user_id === id && r.mood) n[r.mood] = (n[r.mood] ?? 0) + 1
    perPerson[id] = Object.entries(n)
      .map(([value, count]) => ({ value, label: statusLabel(value), count, color: statusColor(value) }))
      .sort((a, b) => b.count - a.count)
  }
  const sameDays = []
  if (ids.length === 2) {
    const byDay = {}
    for (const r of rows) (byDay[r.day] ??= {})[r.user_id] = r.mood
    for (const [day, m] of Object.entries(byDay)) {
      if (m[ids[0]] && m[ids[0]] === m[ids[1]]) sameDays.push({ day, value: m[ids[0]], label: statusLabel(m[ids[0]]) })
    }
    sameDays.sort((a, b) => a.day.localeCompare(b.day))
  }
  // 一起最常的那个状态
  const together = {}
  for (const s of sameDays) together[s.value] = (together[s.value] ?? 0) + 1
  const top = Object.entries(together).sort((a, b) => b[1] - a[1])[0]
  return { perPerson, sameDays, together: top ? { value: top[0], label: statusLabel(top[0]), count: top[1] } : null }
}
