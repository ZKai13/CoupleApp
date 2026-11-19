// 测试 TNG 式金额输入。跑法:npm test
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { typedToAmount } from '../src/lib/money.js'

test('只打数字,最后两位是仙', () => {
  assert.equal(typedToAmount('1348'), '13.48')
  assert.equal(typedToAmount('13480'), '134.80')
  assert.equal(typedToAmount('134'), '1.34')
  assert.equal(typedToAmount('5'), '0.05')
})

test('在现有金额后面再打 / 删一个数字', () => {
  assert.equal(typedToAmount('13.485'), '134.85') // 打了 5
  assert.equal(typedToAmount('13.4'), '1.34') // 删了一个
  assert.equal(typedToAmount('0.0'), '') // 删到没了
  assert.equal(typedToAmount(''), '')
})

test('奇怪的输入:前面的 0、其他字、太长', () => {
  assert.equal(typedToAmount('0012'), '0.12')
  assert.equal(typedToAmount('RM 1,000'), '10.00')
  assert.equal(typedToAmount('1234567890'), '123456.78')
})
