// 设置:主题颜色、导出备份
import { test, expect } from '@playwright/test'
import { HER, ME, collectErrors, dayStr, mockSupabase } from './mock.js'

async function openSettings(page) {
  await page.locator('.tab-bar-item', { hasText: '更多' }).click()
  await page.getByRole('button', { name: '我的资料与设置' }).click()
}

test('主题颜色:选一个整个 app 换色,重新打开还记得', async ({ page }) => {
  const errors = collectErrors(page)
  await mockSupabase(page, {})
  await page.goto('/')
  const primary = () => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--primary').trim())
  expect(await primary()).toBe('#a8434f')
  await openSettings(page)
  await page.getByRole('radio', { name: '雾蓝' }).click()
  await expect(page.getByRole('radio', { name: '雾蓝' })).toHaveAttribute('aria-checked', 'true')
  expect(await primary()).toBe('#46688f')
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-accent', 'blue')
  expect(await primary()).toBe('#46688f')
  expect(errors).toEqual([])
})

test('导出备份:下载一个 CSV,有每一笔和还钱记录', async ({ page }) => {
  const errors = collectErrors(page)
  await mockSupabase(page, {
    expenses: [{ id: 'e1', paid_by: ME, title: '奶茶', amount_cents: 1290, split: 'half', is_private: false, category: 'drink', payment_method: 'tng', spent_on: dayStr(), created_at: new Date().toISOString() }],
    settlements: [{ id: 's1', payer: HER, amount_cents: 500, created_at: new Date().toISOString() }],
  })
  await page.goto('/')
  await openSettings(page)
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: '导出' }).click()])
  expect(download.suggestedFilename()).toMatch(/^expenses-\d{4}-\d{2}-\d{2}\.csv$/)
  const text = await (await download.createReadStream()).toArray().then((c) => Buffer.concat(c).toString('utf8'))
  expect(text).toContain(`${dayStr()},奶茶,饮料零食,12.90,凯,平分,TNG,我们的,`)
  expect(text).toContain('小美,5.00')
  expect(errors).toEqual([])
})
