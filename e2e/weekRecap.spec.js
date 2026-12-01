// 首页的一周小结:星期天傍晚才出现;按 × 收起来,这一周不再出现
import { test, expect } from '@playwright/test'
import { HER, ME, collectErrors, mockSupabase } from './mock.js'

test('星期天傍晚:这一周的小结;× 收起来', async ({ page }) => {
  const errors = collectErrors(page)
  await page.clock.setFixedTime(new Date(2026, 10, 29, 19, 0)) // 星期天晚上 7 点
  await mockSupabase(page, {
    daily_photos: [
      { user_id: ME, day: '2026-11-24' },
      { user_id: HER, day: '2026-11-24' },
      { user_id: ME, day: '2026-11-25' },
    ],
    expenses: [{ id: 'e', amount_cents: 4500, is_private: false, spent_on: '2026-11-26', paid_by: ME, split: 'half', category: 'food', created_at: '2026-11-26T10:00:00Z' }],
  })
  await page.goto('/')
  const card = page.getByRole('region', { name: '这一周' })
  await expect(card).toBeVisible()
  await expect(card).toContainText('11.23 – 11.29')
  await expect(card).toContainText('两个人都拍了每天一张')
  await expect(card).toContainText('RM 45')
  await card.getByRole('button', { name: '收起这一周' }).click()
  await expect(card).toHaveCount(0)
  await page.reload()
  await expect(page.getByRole('region', { name: '这一周' })).toHaveCount(0)
  expect(errors).toEqual([])
})

test('星期二:不出现', async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 11, 1, 19, 0))
  await mockSupabase(page, { daily_photos: [{ user_id: ME, day: '2026-11-24' }, { user_id: HER, day: '2026-11-24' }] })
  await page.goto('/')
  await expect(page.locator('.home-quick')).toBeVisible()
  await expect(page.getByRole('region', { name: '这一周' })).toHaveCount(0)
})
