// 经期的计算。跑法:npm test
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cycleHistory, dayKind, periodSummary } from '../src/lib/periods.js'

const periods = [
  { start_on: '2026-08-07', end_on: '2026-08-11' }, // 5 天
  { start_on: '2026-09-04', end_on: '2026-09-09' }, // 6 天,周期 28
  { start_on: '2026-10-03', end_on: '2026-10-07' }, // 5 天,周期 29
  { start_on: '2026-10-31', end_on: '2026-11-04' }, // 5 天,周期 28
]

test('平均周期、平均天数、下次大约哪天', () => {
  const s = periodSummary(periods, '2026-11-20')
  assert.equal(s.avgCycle, 28) // (28 + 29 + 28) / 3 = 28.3 → 28
  assert.equal(s.avgLength, 5) // (5 + 6 + 5 + 5) / 4 = 5.25 → 5
  assert.equal(s.nextStart, '2026-11-28')
  assert.equal(s.daysToNext, 8)
  assert.equal(s.current, null)
  assert.equal(s.late, 0)
  assert.equal(s.cycleDay, 21)
})

test('经期中:第几天、还剩几天;没按结束最多算 10 天', () => {
  const now = [...periods, { start_on: '2026-11-28', end_on: null }]
  const s = periodSummary(now, '2026-11-29')
  assert.equal(s.current.day, 2)
  assert.equal(s.current.left, 3)
  // 忘了按结束:第 11 天就不算在经期里了
  assert.equal(periodSummary(now, '2026-12-08').current, null)
})

test('过了预测的日子还没来:推迟了几天', () => {
  const s = periodSummary(periods, '2026-12-01')
  assert.equal(s.late, 3)
})

test('还没有记录:用 28 / 5 天,没有下次', () => {
  const s = periodSummary([], '2026-11-29')
  assert.equal(s.avgCycle, 28)
  assert.equal(s.avgLength, 5)
  assert.equal(s.nextStart, null)
  assert.equal(s.hasHistory, false)
})

test('太长的间隔(可能是忘了记)不算进平均', () => {
  const s = periodSummary([{ start_on: '2026-01-01', end_on: '2026-01-05' }, { start_on: '2026-05-01', end_on: '2026-05-05' }, { start_on: '2026-05-31', end_on: '2026-06-04' }], '2026-06-10')
  assert.equal(s.avgCycle, 30)
})

test('月历:来了的日子、预测的日子', () => {
  const s = periodSummary(periods, '2026-11-20')
  assert.equal(dayKind('2026-11-02', periods, s, '2026-11-20'), 'period')
  assert.equal(dayKind('2026-11-05', periods, s, '2026-11-20'), null)
  assert.equal(dayKind('2026-11-28', periods, s, '2026-11-20'), 'predicted')
  assert.equal(dayKind('2026-12-02', periods, s, '2026-11-20'), 'predicted')
  assert.equal(dayKind('2026-12-03', periods, s, '2026-11-20'), null)
})

test('以前的周期:新的在前,每次几天、隔几天', () => {
  const s = periodSummary(periods, '2026-11-20')
  const h = cycleHistory(periods, s)
  assert.deepEqual(
    h.map((c) => [c.period.start_on, c.length, c.cycle, c.ongoing]),
    [
      ['2026-10-31', 5, 28, true],
      ['2026-10-03', 5, 28, false],
      ['2026-09-04', 6, 29, false],
      ['2026-08-07', 5, 28, false],
    ],
  )
})
