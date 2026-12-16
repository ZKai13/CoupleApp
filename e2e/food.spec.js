// 饮食:我(圆环)/ 我们(餐桌照片墙)/ 对方;拍一餐 → 估算 → 点几份 → 记下来(连照片)
import { test, expect } from '@playwright/test'
import { HER, ME, PHOTO, collectErrors, inserts, mockSupabase } from './mock.js'

// 把浏览器的时钟固定在今天中午 12 点:"5 小时前" 才一定还是今天。
// (不然在半夜或清晨跑测试,5 小时前会变成昨天,结果就不一样)
const NOON = new Date()
NOON.setHours(12, 0, 0, 0)
const minutesAgo = (n) => new Date(NOON.getTime() - n * 60000).toISOString()
test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(NOON)
})

const meal = (over) => ({ id: `m${Math.random()}`, user_id: ME, eaten_at: minutesAgo(30), name: '椰浆饭', grams: 300, kcal: 540, protein: 20, carbs: 70, fat: 20, photo_path: null, ...over })

test('我:一周 7 个小圈、还可以吃、同一餐合成一张卡;删一餐全部一起删', async ({ page }) => {
  const errors = collectErrors(page)
  const at = minutesAgo(30)
  const log = await mockSupabase(page, {
    meals: [meal({ id: 'a', eaten_at: at, photo_path: `${ME}/a.jpg` }), meal({ id: 'b', eaten_at: at, name: '炸鸡', kcal: 280, photo_path: `${ME}/a.jpg` })],
    nutrition_goals: [{ user_id: ME, kcal: 2000, protein: 150, carbs: 200, fat: 60, profile: {} }],
  })
  await page.goto('/food')
  await expect(page.locator('.food-day')).toHaveCount(7)
  await expect(page.locator('.food-day.is-today')).toHaveCount(1)
  await expect(page.locator('.food-summary')).toContainText('还可以吃')
  await expect(page.locator('.food-summary .food-big')).toHaveText('1,180')
  await expect(page.locator('.food-meal')).toHaveCount(1)
  await expect(page.locator('.food-meal-name')).toHaveText('椰浆饭、炸鸡')
  await expect(page.locator('.food-meal img')).toBeVisible()
  // 点照片:全屏看整张,点一下关掉
  await page.getByRole('button', { name: '看 椰浆饭、炸鸡 的大图' }).click()
  const big = page.getByRole('dialog', { name: '大图' })
  await expect(big.locator('img')).toBeVisible()
  await big.click()
  await expect(big).toHaveCount(0)
  await page.getByRole('button', { name: '删掉 椰浆饭、炸鸡' }).click()
  await expect(page.locator('.food-meal')).toHaveCount(0)
  const del = log.find((l) => l[0] === 'delete' && l[1] === 'meals')
  expect(del[2]).toContain('in.')
  expect(errors).toEqual([])
})

test('我们:两个人的圆环并排,照片墙两边排,同一时间吃的标"一起吃的";点对方的圆环去看对方', async ({ page }) => {
  const errors = collectErrors(page)
  await mockSupabase(page, {
    meals: [meal({ id: 'a', user_id: ME, eaten_at: minutesAgo(40), name: '椰浆饭' }), meal({ id: 'b', user_id: HER, eaten_at: minutesAgo(30), name: '鸡饭' }), meal({ id: 'c', user_id: HER, eaten_at: minutesAgo(300), name: '燕麦' })],
    nutrition_goals: [{ user_id: HER, kcal: 1600, protein: 90, carbs: 180, fat: 50, profile: {} }],
  })
  await page.goto('/food')
  await page.getByRole('tab', { name: '我们' }).click()
  await expect(page.locator('.food-couple-card')).toHaveCount(2)
  await expect(page.locator('.food-polaroid-row')).toHaveCount(3)
  await expect(page.locator('.food-polaroid-row', { hasText: '鸡饭' })).toContainText('一起吃的')
  await expect(page.locator('.food-polaroid-row', { hasText: '燕麦' })).not.toContainText('一起吃的')
  // 两个人分两边
  const sides = await page.locator('.food-polaroid-row').evaluateAll((els) => els.map((e) => e.classList.contains('is-right')))
  expect(new Set(sides).size).toBe(2)
  await page.locator('.food-couple-card', { hasText: '还可以吃' }).click()
  await expect(page.getByRole('tab', { name: '小美' })).toHaveAttribute('aria-selected', 'true')
  await expect(page.locator('.food-meal-name').first()).toHaveText('鸡饭')
  await expect(page.getByRole('button', { name: '拍一餐' })).toHaveCount(0) // 看对方的不能拍
  expect(errors).toEqual([])
})

test('拍一餐:估算结果显示这一餐多少、吃完还剩多少;点 2 份翻倍;记下来连照片一起存', async ({ page }) => {
  const errors = collectErrors(page)
  const log = await mockSupabase(
    page,
    { meals: [], nutrition_goals: [{ user_id: ME, kcal: 2000, protein: 150, carbs: 200, fat: 60, profile: {} }] },
    {
      defaults: { meals: { user_id: ME } },
      functions: { 'food-estimate': () => ({ items: [{ name: '椰浆饭', grams: 300, kcal: 540, protein: 20, carbs: 70, fat: 20 }], total_kcal: 540 }) },
    },
  )
  await page.goto('/food')
  await page.locator('input[type=file]').setInputFiles(PHOTO)
  await page.getByRole('button', { name: '估算' }).click()
  const sheet = page.getByRole('dialog')
  await expect(sheet.locator('.food-result-total')).toContainText('540')
  await expect(sheet.locator('.food-result-left')).toContainText('1,460')
  await sheet.getByRole('radio', { name: '2 份' }).click()
  await expect(sheet.locator('.food-result-total')).toContainText('1,080')
  await expect(sheet.getByLabel('椰浆饭 的克数')).toHaveValue('600')
  await sheet.getByRole('button', { name: '记下来' }).click()
  await expect.poll(() => inserts(log, 'meals')[0]).toEqual([expect.objectContaining({ name: '椰浆饭', grams: 600, kcal: 1080, photo_path: expect.stringMatching(new RegExp(`^${ME}/`)) })])
  expect(log.some((l) => l[0] === 'storage' && l[2].includes('/meals/'))).toBe(true)
  expect(inserts(log, 'expenses')).toEqual([]) // 没填金额:不记账
  expect(errors).toEqual([])
})

test('拍一餐顺便记账:认出甜品自动选好分类;填金额、选只有我、Maybank → 记成一笔私人账', async ({ page }) => {
  const errors = collectErrors(page)
  const log = await mockSupabase(
    page,
    { meals: [], expenses: [], nutrition_goals: [{ user_id: ME, kcal: 2000, protein: 150, carbs: 200, fat: 60, profile: {} }] },
    {
      defaults: { meals: { user_id: ME }, expenses: { paid_by: ME } },
      functions: { 'food-estimate': () => ({ items: [{ name: '芒果雪糕', grams: 150, kcal: 300, protein: 4, carbs: 40, fat: 12 }], total_kcal: 300 }) },
    },
  )
  await page.goto('/food')
  await page.locator('input[type=file]').setInputFiles(PHOTO)
  await page.getByRole('button', { name: '估算' }).click()
  const sheet = page.getByRole('dialog')
  // 还没填金额:分类那些先收起来
  await expect(sheet.getByRole('radiogroup', { name: '分类' })).toHaveCount(0)
  await sheet.getByLabel('这一餐多少钱').fill('1250')
  await expect(sheet.getByLabel('这一餐多少钱')).toHaveValue('12.50')
  await expect(sheet.getByRole('radio', { name: '甜品' })).toHaveAttribute('aria-checked', 'true')
  await sheet.getByRole('radio', { name: '只有我' }).click()
  await sheet.getByRole('radio', { name: 'Maybank' }).click()
  await sheet.getByRole('button', { name: '记下来 · RM 12.50' }).click()
  await expect.poll(() => inserts(log, 'expenses').length).toBe(1)
  expect(inserts(log, 'expenses')[0]).toEqual(
    expect.objectContaining({ title: '芒果雪糕', amount_cents: 1250, category: 'dessert', payment_method: 'maybank', split: 'self', is_private: true }),
  )
  await expect.poll(() => inserts(log, 'meals').length).toBe(1)
  await expect(sheet).toHaveCount(0)
  expect(errors).toEqual([])
})
