// 问几个问题,算出每天该吃多少卡路里、蛋白质、碳水、脂肪。不用 API 钥匙。
// 用法(在 food-calories 文件夹里):npm run targets

import { createInterface } from 'node:readline/promises'
import { stdin, stdout } from 'node:process'
import { ACTIVITY_LEVELS, calculateTargets } from '../shared/targets.js'

const rl = createInterface({ input: stdin })
// 一行一行读你打的答案(用"排队拿下一行"的方式,打字和一次贴上很多行都能用)
const lines = rl[Symbol.asyncIterator]()

// 问一题,答案不对就再问一次(check 回 null 代表不接受)
async function ask(question, check) {
  for (;;) {
    stdout.write(question)
    const { value: line, done } = await lines.next()
    if (done) {
      console.log('\n没有答完,下次再来')
      process.exit(1)
    }
    const value = check(line.trim())
    if (value !== null) return value
    console.log('  ✗ 看不懂,再输入一次')
  }
}

// 数字题:在范围内才接受
const numberIn = (min, max) => (answer) => {
  const n = parseFloat(answer)
  return Number.isFinite(n) && n >= min && n <= max ? n : null
}

console.log('\n回答几个问题,帮你算每天该吃多少。\n')

const sex = await ask('性别(男 / 女):', (a) => (/^(男|m|male)$/i.test(a) ? 'male' : /^(女|f|female)$/i.test(a) ? 'female' : null))
const age = await ask('年龄:', numberIn(15, 80))
const heightCm = await ask('身高(cm):', numberIn(130, 220))
const weightKg = await ask('现在体重(kg):', numberIn(35, 200))
const targetKg = await ask('目标体重(kg,想维持就填一样的):', numberIn(35, 200))

console.log('\n活动量:')
ACTIVITY_LEVELS.forEach((a, i) => console.log(`  ${i + 1}. ${a.label}`))
const activity = await ask('选一个(1~5):', (a) => ACTIVITY_LEVELS[Number(a) - 1]?.value ?? null)

let pace = 'slow'
if (Math.abs(targetKg - weightKg) >= 1) {
  console.log('\n速度:')
  console.log('  1. 慢慢来(增肌长得比较多是肌肉、减脂比较不会饿)')
  console.log('  2. 正常')
  pace = await ask('选一个(1~2):', (a) => (a === '1' ? 'slow' : a === '2' ? 'normal' : null))
}
rl.close()

const t = calculateTargets({ sex, age, heightCm, weightKg, targetKg, activity, pace })

const GOALS = { gain: '增肌', lose: '减脂', maintain: '维持' }
console.log(`\n——— 结果:${GOALS[t.goal]} ———\n`)
console.log(`基础代谢(躺着不动也会烧的):${t.bmr} kcal`)
console.log(`一天总消耗(加上活动):       ${t.tdee} kcal\n`)
console.log(`每天吃:${t.kcal} kcal`)
console.log(`  蛋白质 ${t.protein} g`)
console.log(`  碳水   ${t.carbs} g`)
console.log(`  脂肪   ${t.fat} g\n`)
if (t.goal !== 'maintain') {
  console.log(`每周大约${t.goal === 'gain' ? '增加' : '减少'} ${t.weeklyKg} kg,大约 ${t.weeks} 周到 ${targetKg} kg`)
}
console.log('这是起点的估算:照着吃 2~3 周,看体重变化再加减 100~200 kcal。\n')
