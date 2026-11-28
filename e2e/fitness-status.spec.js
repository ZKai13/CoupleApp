// 健身(我 / 我们 / 对方)、状态日历(色块 + 这个月的我们)
import { test, expect } from '@playwright/test'
import { HER, ME, collectErrors, dayStr, inserts, mockSupabase } from './mock.js'

// 今天往前 n 天,"YYYY-MM-DD"
const back = (n) => {
  const d = new Date()
  d.setDate(d.getDate() - n)
  return dayStr(d)
}
const w = (user_id, n, parts, over = {}) => ({ id: `${user_id}-${n}`, user_id, day: back(n), parts, note: null, photos: [], workout_cheers: [], created_at: new Date().toISOString(), ...over })

test('健身 · 我:连续几周、这星期练了几天、这个月练了哪里、最近的打卡', async ({ page }) => {
  const errors = collectErrors(page)
  await mockSupabase(page, {
    workouts: [w(ME, 0, ['chest', 'arms'], { note: '卧推 60kg' }), w(ME, 7, ['back']), w(ME, 14, ['legs']), w(HER, 0, ['legs'])],
  })
  await page.goto('/fitness')
  await expect(page.locator('.fit-streak-num')).toContainText('3')
  await expect(page.locator('.fit-day.is-done')).toHaveCount(1)
  await expect(page.locator('.fit-day.is-today')).toHaveClass(/is-done/)
  await expect(page.locator('.fit-recent').first()).toContainText('胸 · 手臂')
  await expect(page.locator('.fit-recent').first()).toContainText('卧推 60kg')
  expect(errors).toEqual([])
})

test('健身 · 看对方:没有打卡按钮,可以按"加油"', async ({ page }) => {
  const errors = collectErrors(page)
  const log = await mockSupabase(page, { workouts: [w(HER, 0, ['legs', 'cardio'])] }, { defaults: { workout_cheers: { from_user: ME } } })
  await page.goto('/fitness')
  await page.getByRole('tab', { name: '小美' }).click()
  await expect(page.locator('.fit-recent')).toContainText('腿 · 有氧')
  await expect(page.getByRole('button', { name: '今天打卡' })).toHaveCount(0)
  await page.getByRole('button', { name: '给小美加油' }).click()
  await expect.poll(() => inserts(log, 'workout_cheers')[0]).toMatchObject({ workout_id: `${HER}-0` })
  expect(errors).toEqual([])
})

test('健身 · 我们:两张卡、月历上下半格、一起练了几天', async ({ page }) => {
  const errors = collectErrors(page)
  await mockSupabase(page, { workouts: [w(ME, 0, ['chest']), w(HER, 0, ['legs'])] })
  await page.goto('/fitness')
  await page.getByRole('tab', { name: '我们' }).click()
  await expect(page.locator('.fit-pair-card')).toHaveCount(2)
  await expect(page.locator('.fit-cell.is-today .status-half[style]')).toHaveCount(2)
  await expect(page.locator('.fit-both')).toContainText('一起练了 1 天')
  expect(errors).toEqual([])
})

test('状态日历:色块月历、这个月的我们(比例条、一起的状态、同一天同一个状态)', async ({ page }) => {
  const errors = collectErrors(page)
  const today = dayStr()
  await mockSupabase(page, {
    daily_status: [
      { user_id: ME, day: today, mood: 'rest', note: '睡到中午', updated_at: new Date().toISOString() },
      { user_id: HER, day: today, mood: 'rest', note: '看电影', updated_at: new Date().toISOString() },
    ],
  })
  await page.goto('/moods')
  await expect(page.locator('.status-cell.is-today .status-half[style]')).toHaveCount(2)
  await expect(page.locator('.status-headline')).toContainText('一起「休息中」了 1 天')
  await expect(page.locator('.status-person')).toHaveCount(2)
  await expect(page.locator('.status-same')).toContainText('「休息中」')
  await expect(page.locator('.mood-detail')).toContainText('睡到中午')
  expect(errors).toEqual([])
})

test('月历格子的上下两半真的有高度(以前变成 0 高,颜色看不到)', async ({ page }) => {
  await mockSupabase(page, { daily_status: [{ user_id: ME, day: dayStr(), mood: 'rest', updated_at: new Date().toISOString() }] })
  await page.goto('/moods')
  const half = page.locator('.status-cell.is-today .status-half[style]').first()
  await expect(half).toBeVisible()
  const box = await half.boundingBox()
  expect(box.height).toBeGreaterThan(15)
})
