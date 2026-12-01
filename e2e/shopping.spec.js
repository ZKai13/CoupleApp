// 购物清单:一起(格子、买齐盖章、最近买过点回来)、我想买(卡片、加一样)、ta 想买(我也喜欢)
import { test, expect } from '@playwright/test'
import { HER, ME, collectErrors, daysAgo, mockSupabase } from './mock.js'

const now = () => new Date().toISOString()

test('一起:点一下买到了,掉到最近买过;最后一样买到盖"买齐了";点最近买过的放回来', async ({ page }) => {
  const errors = collectErrors(page)
  const tables = {
    shopping_items: [
      { id: 'a', name: '鸡蛋', kind: 'together', is_bought: false, added_by: ME, created_at: daysAgo(1).toISOString() },
      { id: 'b', name: '牛奶', kind: 'together', is_bought: true, bought_at: daysAgo(3).toISOString(), added_by: HER, created_at: daysAgo(4).toISOString() },
    ],
  }
  await mockSupabase(page, tables, { defaults: { shopping_items: { added_by: ME, kind: 'together', is_bought: false, created_at: now() } } })
  await page.goto('/shopping')
  await expect(page.getByRole('button', { name: '买到了 鸡蛋' })).toBeVisible()
  await expect(page.getByText('还差')).toContainText('1')

  await page.getByRole('button', { name: '买到了 鸡蛋' }).click()
  await expect(page.locator('.shopping-seal')).toBeVisible()
  await expect(page.getByRole('button', { name: '再买 鸡蛋' })).toBeVisible()
  expect(tables.shopping_items.find((i) => i.id === 'a').is_bought).toBe(true)

  await page.getByRole('button', { name: '再买 牛奶' }).click()
  await expect(page.getByRole('button', { name: '买到了 牛奶' })).toBeVisible()
  await expect(page.locator('.shopping-seal')).toHaveCount(0)

  // 打一样以前买过的:放回来,不会多一格
  await page.getByLabel('加一样').fill('鸡蛋')
  await page.getByLabel('加一样').press('Enter')
  await expect(page.getByRole('button', { name: '买到了 鸡蛋' })).toBeVisible()
  expect(tables.shopping_items.filter((i) => i.name === '鸡蛋')).toHaveLength(1)

  // 新的一样
  await page.getByLabel('加一样').fill('纸巾')
  await page.getByLabel('加一样').press('Enter')
  await expect(page.getByRole('button', { name: '买到了 纸巾' })).toBeVisible()
  expect(errors).toEqual([])
})

test('我想买:加一样(价钱、链接),加起来多少;入手了盖章;变成心愿', async ({ page }) => {
  const errors = collectErrors(page)
  const tables = { shopping_items: [], wishes: [] }
  await mockSupabase(page, tables, { defaults: { shopping_items: { added_by: ME, is_bought: false, liked: false, created_at: now() } } })
  await page.goto('/shopping')
  await page.getByRole('tab', { name: '我想买' }).click()
  await page.getByRole('button', { name: '加一样想买的' }).click()
  const sheet = page.getByRole('dialog', { name: '想买什么' })
  await sheet.getByLabel('名字').fill('跑步鞋')
  await sheet.getByLabel('大概多少').fill('45900')
  await sheet.getByLabel('链接').fill('shopee.com.my/shoe')
  await sheet.getByRole('button', { name: '记下来' }).click()
  await expect(sheet).toBeHidden()

  const row = tables.shopping_items[0]
  expect(row).toMatchObject({ name: '跑步鞋', kind: 'want', price_cents: 45900, link: 'https://shopee.com.my/shoe' })
  await expect(page.getByText('RM 459').first()).toBeVisible()
  await expect(page.getByRole('link', { name: 'Shopee' })).toBeVisible()

  await page.getByRole('button', { name: '变成心愿' }).click()
  await expect(page.getByRole('button', { name: '已经是心愿了' })).toBeDisabled()
  expect(tables.wishes[0].title).toBe('跑步鞋')

  await page.getByRole('button', { name: '改 跑步鞋' }).click()
  await page.getByRole('button', { name: '入手了' }).click()
  await expect(page.locator('.shopping-got-seal')).toBeVisible()
  expect(tables.shopping_items[0].is_bought).toBe(true)
  expect(errors).toEqual([])
})

test('ta 想买:只能看,可以按"我也喜欢";没有 +', async ({ page }) => {
  const errors = collectErrors(page)
  const tables = {
    shopping_items: [{ id: 'w', name: '口红', kind: 'want', price_cents: 12900, note: '豆沙色', is_bought: false, liked: false, added_by: HER, created_at: now() }],
  }
  await mockSupabase(page, tables)
  await page.goto('/shopping')
  await page.getByRole('tab', { name: '小美想买' }).click()
  await expect(page.getByText('口红')).toBeVisible()
  await expect(page.getByRole('button', { name: '加一样想买的' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: '改 口红' })).toHaveCount(0)
  await page.getByRole('button', { name: '我也喜欢' }).click()
  await expect(page.getByRole('button', { name: '我也喜欢' })).toHaveAttribute('aria-pressed', 'true')
  expect(tables.shopping_items[0].liked).toBe(true)
  expect(errors).toEqual([])
})
