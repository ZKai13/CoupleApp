// 测试日历把什么排在哪一天。跑法:npm test
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildMonth, monthDays } from '../src/lib/calendar.js'

test('一个月有几天', () => {
  assert.equal(monthDays('2026-02').length, 28)
  assert.equal(monthDays('2028-02').length, 29)
  assert.equal(monthDays('2026-11')[29], '2026-11-30')
})

test('纪念日、周年、固定支出、信、跨天的事', () => {
  const m = buildMonth('2026-11', {
    anniversaries: [
      { id: 'a', date: '2025-11-03', is_main: true },
      { id: 'b', title: '小美生日', date: '2003-11-20', is_main: false },
      { id: 'c', title: '以后的', date: '2027-11-01', is_main: false },
    ],
    bills: [{ id: 'r', title: 'Netflix', amount_cents: 5500, day_of_month: 31 }],
    letters: [{ id: 'l', open_on: '2026-11-15', title: '小美的信可以打开' }],
    events: [{ id: 'e', title: '考试周', kind: 'exam', start_day: '2026-10-28', end_day: '2026-11-02' }],
  })
  assert.equal(m['2026-11-03'][0].title, '在一起 1 周年')
  assert.equal(m['2026-11-20'][0].title, '小美生日')
  assert.equal(m['2026-11-01'].some((i) => i.title === '以后的'), false)
  assert.equal(m['2026-11-30'][0].title, 'Netflix') // 31 号 → 30 号
  assert.equal(m['2026-11-15'][0].kind, 'letter')
  assert.equal(m['2026-11-02'][0].title, '考试周')
  assert.equal(m['2026-11-03'].some((i) => i.title === '考试周'), false)
})

test('2 月 29 日的纪念日在不是闰年的那年跳过', () => {
  const m = buildMonth('2026-02', { anniversaries: [{ id: 'x', title: '闰年', date: '2024-02-29' }] })
  assert.equal(Object.values(m).flat().length, 0)
})
