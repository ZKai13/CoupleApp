// 拍一餐顺便记账:把"这一餐"变成一笔账。
// 放在这里(不放在页面里)是因为它们是纯计算,好写测试

// 拍一餐时常用的几个分类(完整的分类表在 categories.js)
export const MEAL_CATEGORIES = ['food', 'dessert', 'drink', 'date']

// 三种分法。value 是这个面板自己用的;存进数据库时再换成 split / is_private
export const MEAL_SPLITS = [
  { value: 'half', label: '平分' },
  { value: 'self', label: '我请客' },
  { value: 'mine', label: '只有我' },
]

// 账的名字 = 这一餐吃的东西,用"、"连起来;太长就截掉
export function mealTitle(items, max = 30) {
  const names = items.map((i) => String(i.name ?? '').trim()).filter(Boolean)
  const title = names.join('、') || '吃饭'
  return title.length > max ? title.slice(0, max - 1) + '…' : title
}

// "13.50" → 1350;空的、0 → 0(不记账)
export function toCents(amount) {
  const n = Math.round(parseFloat(amount) * 100)
  return Number.isFinite(n) && n > 0 ? n : 0
}

// 组成要存进 expenses 表的一行。只有我 = 私人账(对方看不到),私人账固定记成自己花的
export function buildExpense({ amount, category, split, payment, items, day }) {
  return {
    title: mealTitle(items),
    amount_cents: toCents(amount),
    category,
    payment_method: payment,
    split: split === 'mine' ? 'self' : split,
    is_private: split === 'mine',
    spent_on: day,
  }
}

// 上次选的分法记在这台手机上:大多时候都是同一种
const SPLIT_KEY = 'mealExpenseSplit'

export function loadMealSplit() {
  try {
    const saved = localStorage.getItem(SPLIT_KEY)
    if (MEAL_SPLITS.some((s) => s.value === saved)) return saved
  } catch {
    // 读不到就用平分
  }
  return 'half'
}

export function saveMealSplit(value) {
  try {
    localStorage.setItem(SPLIT_KEY, value)
  } catch {
    // 存不了也不影响
  }
}
