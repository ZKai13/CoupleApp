// 测试年度回顾怎么排。跑法:npm test
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildSlides, mostCommon } from '../src/lib/recap.js'

const labels = { other: '小美', category: (v) => ({ food: '吃饭' })[v] ?? v, status: (v) => ({ class: '上课中' })[v] ?? v }

test('出现最多的', () => {
  assert.deepEqual(mostCommon(['a', 'b', 'b', null, 'a', 'b']), { value: 'b', count: 3 })
  assert.equal(mostCommon([]), null)
})

test('没有数据的那页不出现,开头结尾一定有', () => {
  const slides = buildSlides(2026, {}, labels)
  assert.deepEqual(
    slides.map((s) => s.key),
    ['intro', 'outro'],
  )
  assert.equal(slides[1].big, '2027')
})

test('有数据就出现,文字对', () => {
  const slides = buildSlides(
    2026,
    {
      daysTogether: 400,
      isCurrentYear: true,
      missMine: 10,
      missTheirs: 5,
      spentCents: 1234500,
      topCategory: { value: 'food', cents: 600000 },
      dates: 3,
      memories: 7,
      statusMine: { value: 'class', count: 9 },
    },
    labels,
  )
  const byKey = Object.fromEntries(slides.map((s) => [s.key, s]))
  assert.equal(byKey.miss.big, 15)
  assert.equal(byKey.miss.line, '你想了小美 10 次 · 小美想了你 5 次')
  assert.equal(byKey.money.big, 'RM12,345')
  assert.equal(byKey.money.line, '最多花在「吃饭」,RM6,000')
  assert.equal(byKey.out.line, '约会 3 次 · 记下 7 个回忆')
  assert.equal(byKey.status.big, '上课中')
  assert.ok(!byKey.notes)
})
