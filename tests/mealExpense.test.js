// 测试拍一餐顺便记账。跑法:npm test
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildExpense, mealTitle, toCents } from '../src/lib/mealExpense.js'

test('账的名字 = 吃的东西连起来', () => {
  assert.equal(mealTitle([{ name: '鸡饭' }, { name: ' 奶茶 ' }]), '鸡饭、奶茶')
  assert.equal(mealTitle([{ name: '' }]), '吃饭')
  assert.equal(mealTitle([{ name: 'a'.repeat(40) }]).length, 30)
})

test('金额:空的或 0 就不记', () => {
  assert.equal(toCents(''), 0)
  assert.equal(toCents('0.00'), 0)
  assert.equal(toCents('18.50'), 1850)
})

test('只有我 = 私人账,记成自己花的', () => {
  const base = { amount: '12.00', category: 'dessert', payment: 'tng', items: [{ name: '雪糕' }], day: '2026-12-16' }
  assert.deepEqual(buildExpense({ ...base, split: 'mine' }), {
    title: '雪糕',
    amount_cents: 1200,
    category: 'dessert',
    payment_method: 'tng',
    split: 'self',
    is_private: true,
    spent_on: '2026-12-16',
  })
  const shared = buildExpense({ ...base, split: 'half' })
  assert.equal(shared.split, 'half')
  assert.equal(shared.is_private, false)
})
