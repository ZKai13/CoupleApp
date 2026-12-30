import { test } from 'node:test'
import assert from 'node:assert/strict'
import { duration, happensOn, hourRange, itemsOn, sharedGaps, weekOf, withLanes, nextUp } from '../src/lib/schedule.js'

const ev = (o) => ({ id: 'x', user_id: 'me', title: '课', day: '2027-01-06', start_time: '10:00:00', end_time: '12:00:00', weekly: false, until: null, skip_days: [], ...o })
const t = (start, end, o) => ({ start: start * 60, end: end * 60, busy: true, ...o })

test('一个星期:星期日到星期六,跨年也对', () => {
  assert.deepEqual(weekOf('2027-01-01'), ['2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02'])
})

test('每星期的:开始前没有、同一个星期几才有、删掉的那天和结束以后没有', () => {
  const e = ev({ weekly: true, skip_days: ['2027-01-20'], until: '2027-01-27' })
  const days = ['2026-12-30', '2027-01-06', '2027-01-07', '2027-01-13', '2027-01-20', '2027-01-27', '2027-02-03']
  assert.deepEqual(days.filter((d) => happensOn(e, d)), ['2027-01-06', '2027-01-13', '2027-01-27'])
  assert.equal(happensOn(ev(), '2027-01-13'), false)
})

test('接上的:跨午夜的切成两天、整天的、只看得到"忙"的', () => {
  const at = (d, h) => new Date(2027, 0, d, h).toISOString()
  const linked = [
    { id: 'n', source: 'google', user_id: 'her', title: null, starts_at: at(6, 22), ends_at: at(7, 2), busy: true },
    { id: 'a', source: 'icloud', user_id: 'her', title: '槟城', first_day: '2027-01-07', last_day: '2027-01-08', busy: true },
  ]
  assert.deepEqual(itemsOn('2027-01-06', [ev()], linked).map((i) => [i.title, i.start, i.end]), [['课', 600, 720], ['忙', 1320, 1440]])
  assert.deepEqual(itemsOn('2027-01-07', [], linked).map((i) => [i.title, i.end, Boolean(i.allDay)]), [['忙', 120, false], ['槟城', 1440, true]])
  assert.equal(itemsOn('2027-01-09', [], linked).length, 0)
})

test('同时有两件就分格;不重叠的各占一整格', () => {
  const out = withLanes([t(9, 12), t(10, 11), t(11, 13), t(14, 15)])
  assert.deepEqual(out.map((i) => [i.lane, i.lanes]), [[0, 2], [1, 2], [1, 2], [0, 1]])
})

test('都有空:两件事中间、至少 1 小时;有一个人没放就不猜;标"有空"和整天的不算忙', () => {
  assert.deepEqual(sharedGaps([t(10, 12), t(16, 18)], [t(9, 11), t(14, 16)]), [{ start: 720, end: 840 }])
  assert.deepEqual(sharedGaps([t(10, 12)], [t(12.5, 14)]), [])
  assert.deepEqual(sharedGaps([t(10, 12), t(16, 18)], []), [])
  assert.deepEqual(sharedGaps([t(9, 10)], [t(10, 12, { busy: false }), t(12, 13), t(0, 24, { allDay: true })]), [{ start: 600, end: 720 }])
  assert.equal(duration(90), '1 小时 30 分钟')
})

test('时间表平常 9 到 18 点,有更早更晚的就拉长', () => {
  assert.deepEqual(hourRange([]), { from: 9, to: 18 })
  assert.deepEqual(hourRange([t(7.5, 8), t(20, 21.5)]), { from: 7, to: 22 })
})

test('首页那一行:正在做的 → 下一件 → 没有了;整天的、标"有空"的不算', () => {
  const item = (title, start, end, more = {}) => ({ title, start, end, busy: true, ...more })
  const items = [item('生日', 0, 1440, { allDay: true }), item('可去可不去', 500, 1400, { busy: false }), item('课', 600, 720), item('讨论', 660, 700), item('实验', 840, 960)]
  const at = (now) => {
    const n = nextUp(items, now)
    return n && [n.title, n.now]
  }
  assert.deepEqual(at(540), ['课', false])
  assert.deepEqual(at(600), ['课', true])
  assert.deepEqual(at(670), ['讨论', true])
  assert.deepEqual(at(700), ['课', true])
  assert.deepEqual(at(720), ['实验', false])
  assert.equal(at(960), null)
})
