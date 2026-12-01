import { test } from 'node:test'
import assert from 'node:assert/strict'
import { bothDays, recapWeek, weekLines } from '../src/lib/weekRecap.js'

test('什么时候出现:星期天 6 点以后、星期一一整天;看刚过完的星期一到星期天', () => {
  // 2026-11-29 是星期天
  assert.equal(recapWeek(new Date(2026, 10, 29, 17)), null)
  assert.deepEqual(recapWeek(new Date(2026, 10, 29, 19)), { start: '2026-11-23', end: '2026-11-29' })
  assert.deepEqual(recapWeek(new Date(2026, 10, 30, 9)), { start: '2026-11-23', end: '2026-11-29' })
  assert.equal(recapWeek(new Date(2026, 11, 1, 9)), null) // 星期二
})

test('要说的几句:0 的不说', () => {
  const lines = weekLines({ photoDays: 3, missMine: 5, missTheirs: 7, spentCents: 12345, gymMine: 0, gymTheirs: 0, memories: 0 }, '小美')
  assert.deepEqual(lines.map((l) => l.key), ['photo', 'miss', 'spent'])
  assert.equal(lines[1].big, 12)
  assert.equal(lines[2].big, 'RM 123')
})

test('两个人都拍了的天数', () => {
  assert.equal(bothDays([{ day: 'a', user_id: 1 }, { day: 'a', user_id: 2 }, { day: 'b', user_id: 1 }]), 1)
})
