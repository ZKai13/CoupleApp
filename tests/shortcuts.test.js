import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_FEATURED, HOME_MAX, cleanList } from '../src/lib/shortcutList.js'

test('首页快捷入口:不认得的、重复的拿掉;一个都不剩就当没排过(用默认的)', () => {
  assert.deepEqual(cleanList('home', ['meal', 'gone', 'meal', '/memories']), ['meal', '/memories'])
  assert.equal(cleanList('home', ['gone']), null)
  assert.equal(cleanList('home', null), null)
  assert.equal(cleanList('home', Array(20).fill(0).map((_, i) => ['expense', 'meal', 'fitness', 'saving', 'note', '/quiz', '/memories', '/dates', '/map', '/food'][i % 10])).length, HOME_MAX)
})

test('四张大卡片:一定刚好四个,不够用默认的补(跳过已经有的)', () => {
  assert.deepEqual(cleanList('featured', ['/memories', '/question']), ['/memories', '/question', '/anniversary', '/letters'])
  assert.deepEqual(cleanList('featured', ['/memories', '/quiz', '/dates', '/map', '/food']), ['/memories', '/quiz', '/dates', '/map'])
  assert.deepEqual(cleanList('featured', ['expense']), DEFAULT_FEATURED) // 动作不能当大卡片
})
