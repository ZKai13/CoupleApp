import { test } from 'node:test'
import assert from 'node:assert/strict'
import { boughtRecently, formatRM, itemIcon, linkLabel, normalizeLink, sameName, tripCount } from '../src/lib/shopping.js'

test('小图标按名字猜,猜不到用购物袋', () => {
  assert.notEqual(itemIcon('鸡蛋一盒'), itemIcon('随便什么'))
  assert.equal(itemIcon('Milo 美禄'), itemIcon('咖啡'))
  assert.equal(itemIcon('随便什么'), itemIcon(''))
})

test('链接:没写 https 也行,不是网址就当没写;标签认得 Shopee', () => {
  assert.equal(normalizeLink('shopee.com.my/abc'), 'https://shopee.com.my/abc')
  assert.equal(normalizeLink('  '), null)
  assert.equal(normalizeLink('就是一句话'), null)
  assert.equal(linkLabel('https://s.lazada.com.my/x'), 'Lazada')
  assert.equal(linkLabel('https://www.example.com/x'), 'Example')
})

test('RM 格式:整数加逗号,有仙就两位', () => {
  assert.equal(formatRM(126700), 'RM 1,267')
  assert.equal(formatRM(1250), 'RM 12.50')
})

test('这一趟:最后一次买到往前 12 小时内的;最近买的算到现在', () => {
  const now = Date.parse('2026-12-01T12:00:00Z')
  const at = (h) => new Date(now - h * 3600e3).toISOString()
  const items = [
    { is_bought: true, bought_at: at(1) },
    { is_bought: true, bought_at: at(5) },
    { is_bought: true, bought_at: at(30) },
    { is_bought: false, bought_at: null },
  ]
  assert.equal(tripCount(items), 2)
  assert.equal(boughtRecently(items, now), 2)
  assert.equal(boughtRecently(items, now + 24 * 3600e3), 0)
  assert.ok(sameName(' Milk ', 'milk'))
})
