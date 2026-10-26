// 今天的状态。value 对应数据库 mood 字段(要和 supabase/daily_status.sql 里的一致)
export const MOODS = [
  { value: 'happy', icon: '😊', label: '开心' },
  { value: 'miss', icon: '🥰', label: '想你' },
  { value: 'calm', icon: '😌', label: '平静' },
  { value: 'driven', icon: '💪', label: '有干劲' },
  { value: 'tired', icon: '😴', label: '累了' },
  { value: 'annoyed', icon: '😤', label: '烦' },
  { value: 'sad', icon: '😢', label: '难过' },
  { value: 'sick', icon: '🤒', label: '不舒服' },
]

export function getMood(value) {
  return MOODS.find((m) => m.value === value)
}
