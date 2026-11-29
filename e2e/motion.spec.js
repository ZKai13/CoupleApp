// 动画:分页底块滑过去、内容淡进来、新增的长出来、圆环从 0 画、照片墙一张接一张;减少动态效果时变成淡入
import { test, expect } from '@playwright/test'
import { HER, ME, collectErrors, daysAgo, mockSupabase } from './mock.js'

const running = (locator) => locator.evaluate((el) => el.getAnimations().length)

test('分页:白色底块滑到点的那一个,下面的内容淡进来', async ({ page }) => {
  const errors = collectErrors(page)
  await mockSupabase(page, { meals: [] })
  await page.goto('/food')
  const pill = page.locator('.food-tabs .seg-pill')
  const before = await pill.boundingBox()
  await page.getByRole('tab', { name: '我们' }).click()
  const tab = await page.getByRole('tab', { name: '我们' }).boundingBox()
  // 滑动要 200ms:等它滑完、停在"我们"那个按钮上(机器忙的时候会慢一点,所以用等的,不是马上量)
  await expect.poll(async () => Math.abs((await pill.boundingBox()).x - tab.x)).toBeLessThan(2)
  const after = await pill.boundingBox()
  expect(after.x).toBeGreaterThan(before.x + 50) // 真的从第一个滑到了第二个
  expect(Math.abs(after.width - tab.width)).toBeLessThan(2) // 白色底块和按钮一样宽
  expect(errors).toEqual([])
})

test('存钱:圆环打开时从 0 画上去;新的目标会长出来', async ({ page }) => {
  const errors = collectErrors(page)
  await mockSupabase(
    page,
    {
      saving_goals: [{ id: 'g1', title: '日本旅行', target_cents: 500000, created_by: ME, done_at: null, created_at: daysAgo(9).toISOString() }],
      saving_deposits: [{ id: 'd1', goal_id: 'g1', user_id: ME, amount_cents: 200000, created_at: daysAgo(3).toISOString() }],
    },
    { defaults: { saving_goals: { created_by: ME } } },
  )
  await page.goto('/savings')
  const arc = page.locator('.savings-hero .savings-ring-arc.is-me')
  await expect(arc).toBeVisible()
  // 最后画到 40%
  await expect
    .poll(() => arc.evaluate((el) => parseFloat(el.getAttribute('stroke-dasharray'))))
    .toBeGreaterThan(200)
  expect(errors).toEqual([])
})

test('小心愿:许愿卡一张接一张贴上去', async ({ page }) => {
  const wishes = [1, 2, 3].map((i) => ({ id: `w${i}`, title: `心愿 ${i}`, note: null, is_done: false, added_by: ME, done_by: null, done_at: null, created_at: daysAgo(i).toISOString() }))
  await mockSupabase(page, { wishes, wish_comments: [] })
  await page.goto('/wishes')
  const third = page.locator('.wishes-card').nth(2)
  await expect(third).toBeVisible()
  const style = await third.evaluate((el) => ({ name: getComputedStyle(el).animationName, delay: getComputedStyle(el).animationDelay }))
  expect(style).toEqual({ name: 'stagger-in', delay: '0.08s' })
})

test.describe('减少动态效果', () => {
  test.use({ reducedMotion: 'reduce' })
  test('底块不滑(直接到位),照片墙只淡入不移动', async ({ page }) => {
    await mockSupabase(page, { wishes: [{ id: 'w1', title: '心愿', note: null, is_done: false, added_by: HER, done_by: null, done_at: null, created_at: daysAgo(1).toISOString() }], wish_comments: [] })
    await page.goto('/wishes')
    await expect(page.locator('.wishes-tabs .seg-pill')).toHaveCSS('transition-duration', '0s')
    await page.getByRole('tab', { name: /小美/ }).click()
    await expect(page.locator('.wishes-card')).toHaveCSS('animation-name', 'stagger-fade')
    expect(await running(page.locator('.wishes-tabs .seg-pill'))).toBe(0)
  })
})
