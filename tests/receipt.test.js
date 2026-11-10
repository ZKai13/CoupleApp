// 测试"整理收据回答"的部分:不用 API 钥匙,也不用联网。跑法:npm test
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { RECEIPT_CATEGORIES, RECEIPT_PROMPT, parseReceiptResponse } from '../src/lib/receipt.js'
import { CATEGORIES } from '../src/lib/categories.js'

test('收据的分类和记账的分类一模一样', () => {
  assert.deepEqual(Object.keys(RECEIPT_CATEGORIES).sort(), CATEGORIES.map((c) => c.value).sort())
  for (const value of Object.keys(RECEIPT_CATEGORIES)) assert.ok(RECEIPT_PROMPT.includes(`  ${value} = `))
})

test('正常的收据', () => {
  const r = parseReceiptResponse(
    '```json\n{"merchant":"Haidilao Pavilion","total":245.6,"date":"2026-11-08","category":"food","items":[{"name":"Beef","price":58},{"name":"Tea","price":12.5}]}\n```',
  )
  assert.equal(r.merchant, 'Haidilao Pavilion')
  assert.equal(r.total, 245.6)
  assert.equal(r.date, '2026-11-08')
  assert.equal(r.category, 'food')
  assert.equal(r.items.length, 2)
})

test('金额写成字符串、带 RM、逗号小数', () => {
  const r = parseReceiptResponse('{"merchant":"x","total":"RM 1,234.50","items":[{"name":"a","price":"12,50"}]}')
  assert.equal(r.total, 1234.5)
  assert.equal(r.items[0].price, 12.5)
})

test('没有总额:用每一样加起来', () => {
  const r = parseReceiptResponse('{"merchant":"","total":0,"items":[{"name":"a","price":0.1},{"name":"b","price":0.2}]}')
  assert.equal(r.total, 0.3)
})

test('不认识的分类、坏掉的日期、空的项目都被整理掉', () => {
  const r = parseReceiptResponse(
    '{"merchant":"A very very very long shop name that keeps going","total":10,"date":"2026-02-30","category":"groceries","items":[{"name":"","price":3},{"name":"x","price":-1},null]}',
  )
  assert.equal(r.category, 'other')
  assert.equal(r.date, '')
  assert.equal(r.items.length, 0)
  assert.equal(r.merchant.length, 30)
})

test('不是收据', () => {
  const r = parseReceiptResponse('{"merchant":"","total":0,"date":"","category":"other","items":[]}')
  assert.equal(r.total, 0)
})

test('回答里没有 JSON 会报错', () => {
  assert.throws(() => parseReceiptResponse('sorry'))
})
