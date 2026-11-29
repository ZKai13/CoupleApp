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

test('照这个速度几时存满', async () => {
  const { projectFull } = await import('../src/lib/savings.js')
  const now = new Date('2026-11-28T12:00:00Z')
  const at = (days) => new Date(now.getTime() - days * 86400000).toISOString()
  // 30 天存了 RM300 → 一天 RM10,还差 RM700 → 70 天后
  const list = [
    { goal_id: 'g', user_id: 'me', amount_cents: 20000, created_at: at(30) },
    { goal_id: 'g', user_id: 'her', amount_cents: 10000, created_at: at(5) },
  ]
  const d = projectFull(goal, list, now)
  assert.equal(Math.round((d - now) / 86400000), 70)
  // 刚存第一笔:至少按 7 天算
  const one = projectFull(goal, [{ goal_id: 'g', user_id: 'me', amount_cents: 7000, created_at: at(0) }], now)
  assert.equal(Math.round((one - now) / 86400000), 93)
  assert.equal(projectFull(goal, [], now), null)
  assert.equal(projectFull(goal, [{ goal_id: 'g', user_id: 'me', amount_cents: -100, created_at: at(1) }], now), null)
})
