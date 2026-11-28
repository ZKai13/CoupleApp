// 测试健身、状态日历的统计。跑法:npm test
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mondayOf, partCounts, stalePart, thisWeek, weekStreak } from '../src/lib/workouts.js'
import { monthSummary, statusColor } from '../src/lib/moods.js'

test('礼拜一 / 这一周', () => {
  assert.equal(mondayOf('2026-11-28'), '2026-11-23') // 礼拜六
  assert.equal(mondayOf('2026-11-29'), '2026-11-23') // 礼拜天
  assert.equal(mondayOf('2026-11-30'), '2026-11-30') // 礼拜一
  const w = thisWeek(['2026-11-24', '2026-11-28'], '2026-11-28')
  assert.deepEqual(w.map((d) => d.done), [false, true, false, false, false, true, false])
  assert.equal(w[5].isToday, true)
  assert.equal(w[6].future, true)
})

test('连续几周:这周还没练不算断,中间空一周就断', () => {
  const days = ['2026-11-24', '2026-11-17', '2026-11-10', '2026-10-27']
  assert.equal(weekStreak(days, '2026-11-28'), 3)
  assert.equal(weekStreak(days, '2026-12-02'), 3) // 下一周的礼拜三,这周还没练
  assert.equal(weekStreak(days, '2026-12-09'), 0) // 整整一周没练
  assert.equal(weekStreak([], '2026-11-28'), 0)
})

test('部位次数、最久没练的部位', () => {
  const rows = [
    { day: '2026-11-28', parts: ['chest', 'arms'] },
    { day: '2026-11-26', parts: ['chest', 'cardio'] },
    { day: '2026-11-15', parts: ['legs'] },
  ]
  assert.deepEqual(partCounts(rows).map((p) => [p.value, p.n]), [['chest', 2], ['legs', 1], ['arms', 1], ['cardio', 1]])
  assert.deepEqual(stalePart(rows, '2026-11-28'), { part: 'legs', label: '腿', days: 13 })
  assert.equal(stalePart(rows.slice(0, 2), '2026-11-28'), null)
})

test('状态颜色、这个月的总结', () => {
  assert.equal(statusColor('class'), 'var(--status-class)')
  assert.equal(statusColor('自己写的'), 'var(--status-other)')
  const rows = [
    { user_id: 'a', day: '2026-11-01', mood: 'rest' },
    { user_id: 'b', day: '2026-11-01', mood: 'rest' },
    { user_id: 'a', day: '2026-11-02', mood: 'class' },
    { user_id: 'b', day: '2026-11-02', mood: 'study' },
    { user_id: 'a', day: '2026-11-03', mood: 'class' },
    { user_id: 'b', day: '2026-11-03', mood: 'class' },
    { user_id: 'a', day: '2026-11-04', mood: 'rest' },
    { user_id: 'b', day: '2026-11-04', mood: 'rest' },
  ]
  const s = monthSummary(rows, ['a', 'b'])
  assert.deepEqual(s.perPerson.a.map((x) => [x.label, x.count]), [['休息中', 2], ['上课中', 2]])
  assert.deepEqual(s.sameDays.map((d) => d.day), ['2026-11-01', '2026-11-03', '2026-11-04'])
  assert.deepEqual(s.together, { value: 'rest', label: '休息中', count: 2 })
})
