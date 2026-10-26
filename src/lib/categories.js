// 账单的分类。value 对应数据库 category 字段(要和 supabase/expenses_category.sql 里的一致)
export const CATEGORIES = [
  { value: 'food', icon: '🍜', label: '吃饭' },
  { value: 'transport', icon: '🚗', label: '交通' },
  { value: 'shopping', icon: '🛍️', label: '买东西' },
  { value: 'fun', icon: '🎬', label: '娱乐' },
  { value: 'home', icon: '🏠', label: '日用' },
  { value: 'other', icon: '📦', label: '其他' },
]

export function getCategory(value) {
  return CATEGORIES.find((c) => c.value === value) ?? CATEGORIES[CATEGORIES.length - 1]
}
