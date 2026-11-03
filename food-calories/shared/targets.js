// 每天该吃多少:根据身体资料和目标,算出卡路里、蛋白质、碳水、脂肪。
// 纯计算,不用 AI(营养学有固定公式,算出来每次都一样,而且免费)。
// 只用最基本的 JavaScript,测试脚本和第 2 阶段的 app 都能直接用。
//
// 这些都是"起点"的估算:照着吃 2~3 周,看体重变化再微调(每次加减 100~200 kcal)。

// 活动量 → 系数(乘在基础代谢上,得到一天的总消耗)
export const ACTIVITY_LEVELS = [
  { value: 'sedentary', factor: 1.2, label: '几乎不动(坐着上课、不运动)' },
  { value: 'light', factor: 1.375, label: '轻度(每周运动 1~3 天)' },
  { value: 'moderate', factor: 1.55, label: '中度(每周运动 3~5 天)' },
  { value: 'active', factor: 1.725, label: '高度(每周运动 6~7 天)' },
  { value: 'very_active', factor: 1.9, label: '非常高(体力工作 + 天天练)' },
]

const KCAL_PER_KG = 7700 // 体重变化 1 公斤,大约等于 7700 kcal(常用的估算值)

// 基础代谢 BMR(Mifflin-St Jeor 公式):躺着不动一天会烧多少 kcal
export function bmr({ sex, age, heightCm, weightKg }) {
  const base = 10 * weightKg + 6.25 * heightCm - 5 * age
  return sex === 'female' ? base - 161 : base + 5
}

function check(profile) {
  const { sex, age, heightCm, weightKg, targetKg, activity } = profile
  if (sex !== 'male' && sex !== 'female') throw new Error('性别要是 male 或 female')
  if (!(age >= 15 && age <= 80)) throw new Error('年龄要在 15~80 之间(公式适用的范围)')
  if (!(heightCm >= 130 && heightCm <= 220)) throw new Error('身高要在 130~220 cm 之间')
  if (!(weightKg >= 35 && weightKg <= 200)) throw new Error('体重要在 35~200 kg 之间')
  if (!(targetKg >= 35 && targetKg <= 200)) throw new Error('目标体重要在 35~200 kg 之间')
  if (!ACTIVITY_LEVELS.some((a) => a.value === activity)) throw new Error('活动量不认得')
}

// 主计算:profile = { sex, age, heightCm, weightKg, targetKg, activity, pace }
//   pace:'slow' 慢慢来(增肌每周 0.25%、减脂 0.5%)或 'normal'(增肌 0.5%、减脂 0.75%)
export function calculateTargets(profile) {
  check(profile)
  const { weightKg, targetKg, activity, pace = 'slow' } = profile

  const bmrKcal = bmr(profile)
  const factor = ACTIVITY_LEVELS.find((a) => a.value === activity).factor
  const tdee = bmrKcal * factor

  // 目标:差 1 公斤以内就当作维持
  const diff = targetKg - weightKg
  const goal = Math.abs(diff) < 1 ? 'maintain' : diff > 0 ? 'gain' : 'lose'

  // 每周要变化几公斤(按体重的百分比:身体越重,每周能变的越多)
  const weeklyPercent = { gain: pace === 'normal' ? 0.005 : 0.0025, lose: pace === 'normal' ? 0.0075 : 0.005, maintain: 0 }[goal]
  const weeklyKg = weightKg * weeklyPercent

  // 每天多吃 / 少吃多少,再限制在合理范围(多吃太多会胖太多,少吃太多会掉肌肉)
  let adjust = (weeklyKg * KCAL_PER_KG) / 7
  if (goal === 'gain') adjust = Math.min(Math.max(adjust, 200), 500)
  if (goal === 'lose') adjust = -Math.min(Math.max(adjust, 300), 750)

  // 取到 10 的倍数,方便记;但最少也要吃到基础代谢(减脂时也不能低于它,取整后再检查一次)
  const kcal = Math.max(Math.round((tdee + adjust) / 10) * 10, Math.ceil(bmrKcal / 10) * 10)

  // 三大营养素:蛋白质按体重、脂肪 25%(至少每公斤 0.6g)、剩下给碳水
  const proteinPerKg = goal === 'lose' ? 2.2 : 2.0
  const protein = Math.round(weightKg * proteinPerKg)
  const fat = Math.round(Math.max((kcal * 0.25) / 9, weightKg * 0.6))
  const carbs = Math.max(0, Math.round((kcal - protein * 4 - fat * 9) / 4))

  // 大约几周到目标(维持就没有)
  const weeks = goal === 'maintain' ? 0 : Math.ceil(Math.abs(diff) / weeklyKg)

  return {
    goal, // 'gain' 增肌 / 'lose' 减脂 / 'maintain' 维持
    bmr: Math.round(bmrKcal),
    tdee: Math.round(tdee),
    kcal,
    protein,
    carbs,
    fat,
    weeklyKg: Math.round(weeklyKg * 100) / 100,
    weeks,
  }
}
