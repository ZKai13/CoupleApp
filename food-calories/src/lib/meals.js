import { supabase } from './supabase'

// 今天 0 点(手机的本地时间)。"今天吃了什么"就是这个时间以后的
function startOfToday() {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  return d.toISOString()
}

export async function loadTodayMeals() {
  const { data, error } = await supabase
    .from('meals')
    .select('*')
    .gte('eaten_at', startOfToday())
    .order('eaten_at', { ascending: false })
  if (error) throw error
  return data
}

// 存一餐:每一样一行,同一餐用同一个时间
export async function saveMeal(items) {
  const eaten_at = new Date().toISOString()
  const rows = items.map(({ name, grams, kcal, protein, carbs, fat }) => ({ eaten_at, name, grams, kcal, protein, carbs, fat }))
  const { error } = await supabase.from('meals').insert(rows)
  if (error) throw error
}

export async function deleteMeal(id) {
  const { error } = await supabase.from('meals').delete().eq('id', id)
  if (error) throw error
}

// 照片 → 云端小程序 food-estimate → 整理好的结果 { items, total_kcal }
export async function estimatePhoto({ base64, mimeType }) {
  const { data, error } = await supabase.functions.invoke('food-estimate', { body: { image: base64, mimeType } })
  if (error) {
    // 云端小程序回的错误原因放在 error.context 里,拿出来给人看
    const detail = await error.context?.json?.().catch(() => null)
    throw new Error(detail?.error ?? '估算失败,等一下再试')
  }
  return data
}

// 把一堆东西的卡路里、蛋白质…加起来
export function sumUp(list) {
  return list.reduce(
    (t, m) => ({
      kcal: t.kcal + Number(m.kcal),
      protein: t.protein + Number(m.protein),
      carbs: t.carbs + Number(m.carbs),
      fat: t.fat + Number(m.fat),
    }),
    { kcal: 0, protein: 0, carbs: 0, fat: 0 },
  )
}
