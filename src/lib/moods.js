// 今天的状态。value 对应数据库 mood 字段(要和 supabase/daily_status.sql 里的一致)
// phase:画成哪一种月相(components/Graphics.jsx 的 Moon)。心情越好,月亮越圆
export const MOODS = [
  { value: 'happy', phase: 'full', label: '开心' },
  { value: 'miss', phase: 'waxingGibbous', label: '想你' },
  { value: 'driven', phase: 'waningGibbous', label: '有干劲' },
  { value: 'calm', phase: 'firstQuarter', label: '平静' },
  { value: 'tired', phase: 'lastQuarter', label: '累了' },
  { value: 'annoyed', phase: 'waxingCrescent', label: '烦' },
  { value: 'sick', phase: 'waningCrescent', label: '不舒服' },
  { value: 'sad', phase: 'new', label: '难过' },
]

export function getMood(value) {
  return MOODS.find((m) => m.value === value)
}
