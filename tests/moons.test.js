import { test } from 'node:test'
import assert from 'node:assert/strict'
import { moonStats, slotNow } from '../src/lib/moons.js'
import { isFertile, periodSummary, careTip } from '../src/lib/periods.js'

test('月亮的三个数字', () => {
  const s = moonStats([{ day: '2026-12-01' }, { day: '2026-11-28' }, { day: '2026-10-01' }], '2026-12-03')
  assert.equal(s.thisMonth, 1)
  assert.equal(s.sinceLast, 2)
  assert.equal(s.perWeek, 0.3) // 最近 8 周有 2 次
  assert.equal(moonStats([], '2026-12-03').sinceLast, null)
})

test('时段:照现在几点', () => {
  assert.equal(slotNow(new Date(2026, 0, 1, 8)), 'morning')
  assert.equal(slotNow(new Date(2026, 0, 1, 21)), 'night')
  assert.equal(slotNow(new Date(2026, 0, 1, 1)), 'late')
})

test('容易怀孕的日子:28 天周期 → 第 9~15 天(从 0 算)', () => {
  const periods = [{ start_on: '2026-11-01', end_on: '2026-11-05' }]
  const summary = periodSummary(periods, '2026-11-20')
  assert.equal(summary.avgCycle, 28)
  assert.equal(isFertile('2026-11-10', periods, summary), true) // 第 9 天
  assert.equal(isFertile('2026-11-16', periods, summary), true) // 第 15 天
  assert.equal(isFertile('2026-11-03', periods, summary), false)
  assert.equal(isFertile('2026-11-25', periods, summary), false)
  assert.equal(isFertile('2026-10-20', periods, summary), false) // 第一次记录之前不知道
})

test('给对方的小提醒:先看感觉,再看第几天', () => {
  assert.match(careTip(['肚子痛'], 3), /热水袋/)
  assert.match(careTip([], 1), /头两天/)
  assert.equal(careTip([], null), null)
})
