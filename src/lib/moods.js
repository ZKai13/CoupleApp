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
