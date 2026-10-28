// 账单的分类。value 对应数据库 category 字段(要和 supabase/expenses_category_more.sql 里的一致)
// slot:分析页环形图用第几号颜色(来自 dataviz skill 的调色板,最多 8 种)。
// 没有 slot 的在环形图里合成一块灰色的"其他",颜色太多就分不清了
export const CATEGORIES = [
  { value: 'food', icon: '🍜', label: '吃饭', slot: 1 },
  { value: 'transport', icon: '🚗', label: '交通', slot: 2 },
  { value: 'shopping', icon: '🛍️', label: '买东西', slot: 3 },
  { value: 'fun', icon: '🎬', label: '娱乐', slot: 4 },
  { value: 'home', icon: '🏠', label: '日用', slot: 5 },
  { value: 'drink', icon: '🧋', label: '饮料零食', slot: 6 },
  { value: 'gift', icon: '🎁', label: '礼物', slot: 7 },
  { value: 'travel', icon: '✈️', label: '旅行', slot: 8 },
  { value: 'study', icon: '📚', label: '学习' },
  { value: 'health', icon: '💊', label: '医疗' },
  { value: 'bills', icon: '📱', label: '话费账单' },
  { value: 'other', icon: '📦', label: '其他' },
]

export function getCategory(value) {
  return CATEGORIES.find((c) => c.value === value) ?? CATEGORIES[CATEGORIES.length - 1]
}

// 记一笔的面板里只摆最常用的几个,其余的点"更多"才出来。
// 用了几次存在这台手机上(和"上次用的付款方式"一样),不用每次去数据库数
const USAGE_KEY = 'categoryUsage'

function loadUsage() {
  try {
    return JSON.parse(localStorage.getItem(USAGE_KEY)) ?? {}
  } catch {
    return {}
  }
}

export function countCategoryUse(value) {
  try {
    const usage = loadUsage()
    usage[value] = (usage[value] ?? 0) + 1
    localStorage.setItem(USAGE_KEY, JSON.stringify(usage))
  } catch {
    // 存不了也不影响记账
  }
}

// 最常用的 count 个分类(一样多就按上面的顺序)。现在选中的那个一定在里面,不然会看不到选了什么
export function topCategories(count, selected) {
  const usage = loadUsage()
  const top = [...CATEGORIES]
    .sort((a, b) => (usage[b.value] ?? 0) - (usage[a.value] ?? 0))
    .slice(0, count)
  if (selected && !top.some((c) => c.value === selected)) top[count - 1] = getCategory(selected)
  return top
}
