// 测试饮食页的整理工具。跑法:npm test
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { groupMeals, sumUp, togetherKeys, weekDays } from '../src/lib/meals.js'

const row = (over) => ({ id: Math.random().toString(36), user_id: 'me', eaten_at: '2026-11-28T04:40:00Z', name: 'x', kcal: 100, protein: 1, carbs: 2, fat: 3, ...over })

test('同一餐的几样合成一张卡,新的在前面', () => {
  const groups = groupMeals([
    row({ name: '椰浆饭', kcal: 540, photo_path: 'me/a.jpg' }),
    row({ name: '炸鸡', kcal: 280, photo_path: 'me/a.jpg' }),
    row({ name: '奶茶', kcal: 296, eaten_at: '2026-11-28T07:10:00Z' }),
  ])
  assert.equal(groups.length, 2)
  assert.equal(groups[0].name, '奶茶')
  assert.equal(groups[1].name, '椰浆饭、炸鸡')
  assert.equal(groups[1].kcal, 820)
  assert.equal(groups[1].ids.length, 2)
  assert.equal(groups[1].photo_path, 'me/a.jpg')
  assert.deepEqual(sumUp([row({}), row({})]), { kcal: 200, protein: 2, carbs: 4, fat: 6 })
})

test('一起吃的:不同的人、45 分钟以内', () => {
  const g = groupMeals([
    row({ user_id: 'me', eaten_at: '2026-11-28T04:40:00Z' }),
    row({ user_id: 'her', eaten_at: '2026-11-28T04:55:00Z' }),
    row({ user_id: 'her', eaten_at: '2026-11-28T00:05:00Z' }),
  ])
  const keys = togetherKeys(g)
  assert.equal(keys.size, 2)
  assert.ok(!keys.has('her|2026-11-28T00:05:00Z'))
})

test('一周:7 天、今天在最后,只算这个人的,占目标几成', () => {
  const today = new Date(2026, 10, 28, 15)
  const rows = [
    row({ eaten_at: new Date(2026, 10, 28, 9).toISOString(), kcal: 1000 }),
    row({ eaten_at: new Date(2026, 10, 28, 13).toISOString(), kcal: 500 }),
    row({ eaten_at: new Date(2026, 10, 26, 13).toISOString(), kcal: 2000 }),
    row({ user_id: 'her', eaten_at: new Date(2026, 10, 28, 13).toISOString(), kcal: 999 }),
    row({ eaten_at: new Date(2026, 10, 10, 13).toISOString(), kcal: 999 }),
  ]
  const days = weekDays(rows, 'me', 2000, today)
  assert.equal(days.length, 7)
  assert.equal(days[6].isToday, true)
  assert.equal(days[6].date, 28)
  assert.equal(days[6].kcal, 1500)
  assert.equal(days[6].pct, 0.75)
  assert.equal(days[4].kcal, 2000)
  assert.equal(days[0].date, 22)
})
