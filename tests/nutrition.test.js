// 测试"每天该吃多少"的计算。跑法:npm test
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { bmr, calculateTargets } from '../src/lib/nutrition.js'

// 21 岁男生、175 cm、65 kg、每周运动 3~5 天
const me = { sex: 'male', age: 21, heightCm: 175, weightKg: 65, activity: 'moderate' }

test('基础代谢:和 Mifflin-St Jeor 公式手算的一样', () => {
  // 男:10×65 + 6.25×175 − 5×21 + 5 = 1643.75
  assert.equal(bmr(me), 1643.75)
  // 女:同样的数字,最后是 −161
  assert.equal(bmr({ ...me, sex: 'female' }), 1477.75)
})

test('增肌到 70 kg,慢慢来', () => {
  const t = calculateTargets({ ...me, targetKg: 70, pace: 'slow' })
  assert.equal(t.goal, 'gain')
  assert.equal(t.tdee, 2548) // 1643.75 × 1.55
  assert.equal(t.kcal, 2750) // 每周 0.16 kg 只要多 179 kcal,至少多 200 → 2747.8 → 取整 2750
  assert.equal(t.protein, 130) // 65 × 2.0
  assert.equal(t.fat, 76) // 2750 × 25% ÷ 9
  assert.equal(t.carbs, 387) // 剩下的:(2750 − 130×4 − 76×9) ÷ 4
  assert.equal(t.weeks, 31) // 5 kg ÷ 每周 0.1625 kg
})

test('三大营养素加起来约等于总卡路里', () => {
  for (const targetKg of [55, 65, 75]) {
    const t = calculateTargets({ ...me, targetKg })
    const sum = t.protein * 4 + t.carbs * 4 + t.fat * 9
    assert.ok(Math.abs(sum - t.kcal) <= 4, `${targetKg} kg:${sum} vs ${t.kcal}`)
  }
})

test('增肌每天最多只多吃 500 kcal(吃太多会胖太多)', () => {
  const t = calculateTargets({ ...me, weightKg: 120, targetKg: 130, pace: 'normal' })
  assert.equal(t.kcal - t.tdee <= 502, true)
})

test('减脂:蛋白质多一点(保住肌肉),每天少吃不超过 750 kcal', () => {
  const t = calculateTargets({ ...me, weightKg: 80, targetKg: 70, pace: 'normal' })
  assert.equal(t.goal, 'lose')
  assert.equal(t.protein, 176) // 80 × 2.2
  assert.ok(t.tdee - t.kcal <= 755)
})

test('减脂也不会低于基础代谢', () => {
  const t = calculateTargets({ ...me, sex: 'female', heightCm: 150, weightKg: 45, targetKg: 40, activity: 'sedentary', pace: 'normal' })
  assert.ok(t.kcal >= t.bmr)
})

test('差不到 1 kg 就是维持', () => {
  const t = calculateTargets({ ...me, targetKg: 65.5 })
  assert.equal(t.goal, 'maintain')
  assert.equal(t.weeks, 0)
  assert.equal(t.kcal, 2550) // 就是 TDEE
})

test('不合理的资料:报清楚的错', () => {
  assert.throws(() => calculateTargets({ ...me, targetKg: 70, age: 8 }), /年龄/)
  assert.throws(() => calculateTargets({ ...me, targetKg: 70, activity: 'x' }), /活动量/)
})
