// 付款方式。value 对应数据库 payment_method 字段(要和 supabase/expenses_payment.sql 里的一致)
// 只放文字不放图标:四个选项排一排,"Maybank"加上图标会放不下
export const PAYMENTS = [
  { value: 'cash', label: '现金' },
  { value: 'tng', label: 'TNG' },
  { value: 'maybank', label: 'Maybank' },
  { value: 'ryt', label: 'Ryt' },
]

// 以前的账没记过付款方式,所以可能找不到,返回 undefined
export function getPayment(value) {
  return PAYMENTS.find((p) => p.value === value)
}

// 记一笔时,默认选上次用的那个(大多数人一阵子都用同一种),省得每次都点
const LAST_KEY = 'lastPaymentMethod'

export function loadLastPayment() {
  try {
    const saved = localStorage.getItem(LAST_KEY)
    if (PAYMENTS.some((p) => p.value === saved)) return saved
  } catch {
    // 无痕模式等情况下读不到,用默认的就行
  }
  return PAYMENTS[1].value
}

export function saveLastPayment(value) {
  try {
    localStorage.setItem(LAST_KEY, value)
  } catch {
    // 存不了也不影响记账
  }
}
