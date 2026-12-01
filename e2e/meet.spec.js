// 下次见面:周末首页倒数到星期一;平日不出现;日历页可以设日子(放假不见面)
import { test, expect } from '@playwright/test'
import { ME, collectErrors, mockSupabase } from './mock.js'

test('星期六:首页写"还有 2 天见面";点一下可以改', async ({ page }) => {
  const errors = collectErrors(page)
  await page.clock.setFixedTime(new Date(2026, 10, 28, 10, 0)) // 星期六
  await mockSupabase(page, { meetups: [] })
  await page.goto('/')
  await expect(page.getByRole('button', { name: /还有 2 天见面/ })).toContainText('11/30 星期一')
  expect(errors).toEqual([])
})

test('星期三:首页不出现;日历页设"下次见面"→ 照那天倒数,可以照平常', async ({ page }) => {
  const errors = collectErrors(page)
  await page.clock.setFixedTime(new Date(2026, 11, 2, 10, 0)) // 星期三
  const tables = { meetups: [] }
  await mockSupabase(page, tables, { defaults: { meetups: { created_by: ME } } })
  await page.goto('/')
  await expect(page.locator('.home-quick')).toBeVisible()
  await expect(page.locator('.meet-home')).toHaveCount(0)

  await page.goto('/calendar')
  await page.getByRole('button', { name: /今天见面/ }).click()
  await page.getByLabel('下次见面是哪天').fill('2026-12-10')
  await page.getByRole('button', { name: '就这天' }).click()
  await expect(page.getByRole('button', { name: /还有 8 天见面/ })).toBeVisible()
  expect(tables.meetups.map((m) => m.meet_on)).toEqual(['2026-12-10'])

  await page.getByRole('button', { name: /还有 8 天见面/ }).click()
  await page.getByRole('button', { name: '照平常(星期一到五)' }).click()
  await expect(page.getByRole('button', { name: /今天见面/ })).toBeVisible()
  expect(errors).toEqual([])
})
