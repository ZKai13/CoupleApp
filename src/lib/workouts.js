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
