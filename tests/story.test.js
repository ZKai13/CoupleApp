// 纪念日的时间线。跑法:npm test
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { storyTimeline } from '../src/lib/story.js'

const t = new Date(2026, 10, 28) // 2026-11-28
const main = { id: 'm', title: '在一起', date: '2026-08-19', is_main: true }

test('走过的、今天、以后的,按时间排', () => {
  const others = [
    { id: 'b', title: '小美生日', date: '2004-12-21' },
    { id: 'trip', title: '第一次旅行', date: '2026-10-27' },
  ]
  const { days, next, items } = storyTimeline(main, others, t)
  assert.equal(days, 102)
  assert.equal(next.title, '小美生日')
  assert.equal(next.left, 23)
  assert.deepEqual(
    items.map((x) => [x.kind, x.title]),
    [
      ['done', '在一起'],
      ['done', '第一次旅行'],
      ['done', '第 100 天'],
      ['now', '第 102 天'],
      ['next', '小美生日'],
      ['next', '第 200 天'],
      ['next', '一周年'],
      ['next', '第一次旅行'],
    ],
  )
  assert.equal(items.find((x) => x.title === '第 100 天').dateStr, '2026-11-26')
  assert.equal(items.find((x) => x.title === '第一次旅行').sub, '第 70 天')
  assert.equal(items[3].sub, '下一个:小美生日 · 23 天')
})

test('今天就是纪念日', () => {
  const { next, items } = storyTimeline(main, [{ id: 'x', title: '小美生日', date: '2004-11-28' }], t)
  assert.equal(next.left, 0)
  assert.equal(items.find((x) => x.kind === 'now').sub, '今天是小美生日')
})

test('没有在一起的日子:只排以后的', () => {
  const { days, items } = storyTimeline(null, [{ id: 'x', title: '生日', date: '2004-01-02' }], t)
  assert.equal(days, null)
  assert.deepEqual(items.map((x) => x.kind), ['next'])
})
