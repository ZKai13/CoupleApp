// 「月亮」:打开先模糊;记一个(时段、保护、几个月亮);容易怀孕的日子没做保护会提醒;删除
import { test, expect } from '@playwright/test'
import { ME, collectErrors, dayStr, daysAgo, mockSupabase } from './mock.js'

test('先模糊,点一下打开;记一个月亮;改、删', async ({ page }) => {
  const errors = collectErrors(page)
  const tables = { moons: [], periods: [] }
  await mockSupabase(page, tables, { defaults: { moons: { created_by: ME, created_at: new Date().toISOString() } } })
  await page.goto('/moon')
  await expect(page.getByRole('button', { name: '打开' })).toBeVisible()
  await expect(page.getByRole('button', { name: '记一个月亮' })).toHaveCount(0)

  await page.getByRole('button', { name: '打开' }).click()
  await page.getByRole('button', { name: '记一个月亮' }).click()
  const sheet = page.getByRole('dialog', { name: '记一个月亮' })
  await sheet.getByRole('radio', { name: '安全套' }).click()
  await sheet.getByRole('radio', { name: '4 个' }).click()
  await sheet.getByRole('button', { name: '记下来' }).click()
  await expect(sheet).toBeHidden()
  expect(tables.moons[0]).toMatchObject({ day: dayStr(), protection: 'condom', rating: 4 })
  await expect(page.locator('.moon-stat.is-main .moon-stat-number')).toHaveText('1')

  await page.locator('.moon-row').first().click()
  await page.getByRole('button', { name: '删除' }).click()
  await page.getByRole('button', { name: '再点一次,确定删除' }).click()
  await expect(page.locator('.moon-row')).toHaveCount(0)
  expect(tables.moons).toHaveLength(0)
  expect(errors).toEqual([])
})

test('容易怀孕的日子、没有保护:记的时候提醒', async ({ page }) => {
  // 12 天前来的 → 今天是第 12 天(从 0 算 12),28 天周期的第 9~15 天里
  await mockSupabase(page, { moons: [], periods: [{ id: 'p', user_id: ME, start_on: dayStr(daysAgo(12)), end_on: dayStr(daysAgo(8)) }] })
  await page.goto('/moon')
  await page.getByRole('button', { name: '打开' }).click()
  await expect(page.getByText('容易怀孕的日子(大约)')).toBeVisible()
  await page.getByRole('button', { name: '记一个月亮' }).click()
  await page.getByRole('radio', { name: '没有' }).click()
  await expect(page.getByRole('status')).toContainText('容易怀孕')
  await page.getByRole('radio', { name: '安全套' }).click()
  await expect(page.getByRole('status')).toHaveCount(0)
})
