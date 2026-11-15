// 测试首页"今天发生了什么"怎么排。跑法:npm test
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildFeed } from '../src/lib/todayFeed.js'

const labels = {
  name: (id) => ({ me: '凯', her: '小美' })[id],
  status: (v) => ({ study: '复习中' })[v] ?? v,
  parts: (p) => p.join(' · '),
  nudge: (k) => ({ hug: '想抱抱' })[k],
  goal: () => '去日本',
}

test('按时间排,新的在上面;纸条和想你一个人一条;每日一问放最后', () => {
  const feed = buildFeed(
    {
      photos: [{ id: 'p', user_id: 'her', created_at: '2026-11-14T03:00:00Z' }],
      statuses: [{ user_id: 'me', mood: 'study', updated_at: '2026-11-14T01:00:00Z' }],
      expenses: [{ id: 'e', paid_by: 'me', title: '奶茶', amount_cents: 1290, created_at: '2026-11-14T05:00:00Z' }],
      notes: [
        { added_by: 'her', created_at: '2026-11-14T02:00:00Z' },
        { added_by: 'her', created_at: '2026-11-14T04:00:00Z' },
      ],
      miss: [{ from_user: 'me', created_at: '2026-11-14T00:30:00Z' }],
      nudges: [{ id: 'n', from_user: 'her', kind: 'hug', created_at: '2026-11-14T02:30:00Z' }],
      deposits: [{ id: 'd', user_id: 'me', goal_id: 'g', amount_cents: 5000, created_at: '2026-11-14T00:10:00Z' }],
      answers: [{ user_id: 'her' }],
    },
    labels,
  )
  assert.deepEqual(
    feed.map((f) => `${f.name} ${f.text}`),
    [
      '凯 记了一笔「奶茶」RM12.90',
      '小美 传了 2 张小纸条',
      '小美 拍了今天的一张',
      '小美 说「想抱抱」',
      '凯 在复习中',
      '凯 按了 1 次想你',
      '凯 存了 RM50.00 到「去日本」',
      '小美 答了今日一问',
    ],
  )
  assert.equal(feed[1].at, '2026-11-14T04:00:00Z') // 纸条用最新的那一次的时间
})

test('什么都没有:空的', () => {
  assert.deepEqual(buildFeed({}, labels), [])
})
