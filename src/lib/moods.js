// 今天的状态。value 对应数据库 mood 字段(要和 supabase/daily_status.sql 里的一致)
// level:心情有多好(4 = 很好 … 1 = 低落)。心情日历用它决定小圆点的颜色深浅(Graphics.jsx 的 MoodDot)
export const MOODS = [
  { value: 'happy', level: 4, label: '开心' },
  { value: 'miss', level: 4, label: '想你' },
  { value: 'driven', level: 3, label: '有干劲' },
  { value: 'calm', level: 3, label: '平静' },
  { value: 'tired', level: 2, label: '累了' },
  { value: 'annoyed', level: 2, label: '烦' },
  { value: 'sick', level: 1, label: '不舒服' },
  { value: 'sad', level: 1, label: '难过' },
]

export function getMood(value) {
  return MOODS.find((m) => m.value === value)
}
