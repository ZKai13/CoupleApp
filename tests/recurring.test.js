// 测试固定支出什么时候出现。跑法:npm test
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { dueDate, dueRecurring } from '../src/lib/recurring.js'

const rent = { id: 'r', day_of_month: 8, done_month: '2026-10' }

test('还没到那一天:不出现', () => {
  assert.equal(dueRecurring([rent], new Date(2026, 10, 7)).length, 0)
})

test('到了那一天、这个月还没记:出现', () => {
  assert.equal(dueRecurring([rent], new Date(2026, 10, 8)).length, 1)
  assert.equal(dueRecurring([rent], new Date(2026, 10, 30)).length, 1)
})

test('这个月记过或跳过了:不出现', () => {
  assert.equal(dueRecurring([{ ...rent, done_month: '2026-11' }], new Date(2026, 10, 20)).length, 0)
})

test('31 号的在 2 月、11 月当成最后一天', () => {
  const end = { day_of_month: 31, done_month: '2026-01' }
  assert.equal(dueRecurring([end], new Date(2026, 1, 27)).length, 0)
  assert.equal(dueRecurring([end], new Date(2026, 1, 28)).length, 1)
  assert.equal(dueDate(end, new Date(2026, 10, 30)), '2026-11-30')
})

test('从来没记过(done_month 是空的)也算', () => {
  assert.equal(dueRecurring([{ day_of_month: 1, done_month: null }], new Date(2026, 10, 1)).length, 1)
})
