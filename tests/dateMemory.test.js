import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isOver, needsMemory, whenLabel } from '../src/lib/dateMemory.js'

const now = new Date(2026, 11, 16, 21, 0).getTime()
const at = (h) => new Date(now - h * 3600e3).toISOString()

test('首页什么时候问:答应了、结束 3 小时后、7 天内、还没记、没按过这次不用', () => {
  assert.equal(needsMemory({ id: 'a', status: 'accepted', starts_at: at(5) }, now), true)
  assert.equal(needsMemory({ id: 'a', status: 'accepted', starts_at: at(1) }, now), false) // 还在约会
  assert.equal(needsMemory({ id: 'a', status: 'accepted', starts_at: at(24 * 8) }, now), false) // 太久了
  assert.equal(needsMemory({ id: 'a', status: 'pending', starts_at: at(5) }, now), false)
  assert.equal(needsMemory({ id: 'a', status: 'accepted', starts_at: at(5), memory_id: 'm' }, now), false)
  assert.equal(needsMemory({ id: 'a', status: 'accepted', starts_at: at(5) }, now, ['a']), false)
})

test('约会页:开始时间过了就可以记', () => {
  assert.equal(isOver({ status: 'accepted', starts_at: at(0.5) }, now), true)
  assert.equal(isOver({ status: 'accepted', starts_at: at(-2) }, now), false)
})

test('今天 / 昨天 / N 天前', () => {
  assert.equal(whenLabel(new Date(2026, 11, 16, 14).toISOString(), new Date(now)), '今天的约会')
  assert.equal(whenLabel(new Date(2026, 11, 15, 19).toISOString(), new Date(now)), '昨天的约会')
  assert.equal(whenLabel(new Date(2026, 11, 13, 19).toISOString(), new Date(now)), '3 天前的约会')
})
