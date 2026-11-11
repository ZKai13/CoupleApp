// 测试分类自动猜。跑法:npm test
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { guessCategory } from '../src/lib/categories.js'

test('以前记过一样的名字:用以前选的', () => {
  const history = [
    { title: '海底捞', category: 'fun' },
    { title: '海底捞', category: 'fun' },
    { title: '海底捞', category: 'food' },
  ]
  assert.equal(guessCategory(' 海底捞 ', history), 'fun')
})

test('名字差不多(互相包含)也算', () => {
  assert.equal(guessCategory('Haidilao Pavilion', [{ title: 'haidilao', category: 'gift' }]), 'gift')
})

test('没记过:看关键字', () => {
  assert.equal(guessCategory('Grab 去学校'), 'transport')
  assert.equal(guessCategory('GrabFood 晚餐'), 'food')
  assert.equal(guessCategory('ZUS Coffee'), 'drink')
  assert.equal(guessCategory('火锅'), 'food')
  assert.equal(guessCategory('Netflix'), 'bills')
  assert.equal(guessCategory('99 Speedmart'), 'home')
  assert.equal(guessCategory('Shopee 耳机'), 'shopping')
  assert.equal(guessCategory('GSC 电影'), 'fun')
  assert.equal(guessCategory('Watsons'), 'health')
})

test('猜不到就不猜', () => {
  assert.equal(guessCategory('abc'), null)
  assert.equal(guessCategory(''), null)
  assert.equal(guessCategory('a', [{ title: 'ab', category: 'fun' }]), null)
})
