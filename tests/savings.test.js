// 测试一起存钱的进度。跑法:npm test
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { goalProgress } from '../src/lib/savings.js'

const goal = { id: 'g', target_cents: 100000 }
const deposits = [
  { goal_id: 'g', user_id: 'me', amount_cents: 30000 },
  { goal_id: 'g', user_id: 'her', amount_cents: 20000 },
  { goal_id: 'g', user_id: 'me', amount_cents: -5000 },
  { goal_id: 'other', user_id: 'me', amount_cents: 99999 },
]

test('加起来、各存多少、还差多少', () => {
  const p = goalProgress(goal, deposits, 'me')
  assert.equal(p.total, 45000)
  assert.equal(p.byMe, 25000)
  assert.equal(p.byThem, 20000)
  assert.equal(p.left, 55000)
  assert.equal(p.full, false)
  assert.equal(p.mePct, 25)
  assert.equal(p.themPct, 20)
})

test('存超过目标:进度条不超过 100%', () => {
  const p = goalProgress(goal, [{ goal_id: 'g', user_id: 'me', amount_cents: 150000 }], 'me')
  assert.equal(p.full, true)
  assert.equal(p.left, 0)
  assert.equal(p.mePct, 100)
})
