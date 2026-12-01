// 经期:今天来了 → 记量和感觉 → 结束了;圆环、月历、以前的周期;对方首页的小卡片(只有分享的那天)
import { test, expect } from '@playwright/test'
import { HER, ME, collectErrors, dayStr, daysAgo, inserts, mockSupabase, updates } from './mock.js'

const day = (n) => dayStr(daysAgo(n))

test('还没有记录:今天来了 → 记量和感觉(让对方知道)→ 结束了', async ({ page }) => {
  const errors = collectErrors(page)
  const tables = { periods: [], period_logs: [] }
  const log = await mockSupabase(page, tables, { defaults: { periods: { user_id: ME }, period_logs: { user_id: ME } } })
  await page.goto('/period')
  await expect(page.locator('.period-ring-label')).toHaveText('还没有记录')
  await page.getByRole('button', { name: '今天来了' }).click()
  await expect.poll(() => inserts(log, 'periods')[0]).toEqual({ start_on: day(0) })

  // 自动打开今天的记录
  const sheet = page.getByRole('dialog')
  await sheet.getByRole('radio', { name: /中/ }).click()
  await sheet.getByRole('button', { name: '肚子痛' }).click()
  await sheet.getByRole('button', { name: '想吃甜的' }).click()
  await expect(sheet.getByRole('switch')).toBeChecked() // 默认让对方知道
  await sheet.getByRole('button', { name: '记好了' }).click()
  await expect
    .poll(() => inserts(log, 'period_logs')[0])
    .toMatchObject({ day: day(0), flow: 'medium', symptoms: ['肚子痛', '想吃甜的'], share: true })

  // 经期第 1 天,可以按结束了
  await expect(page.locator('.period-ring-label')).toHaveText('经期')
  await expect(page.locator('.period-big-number')).toHaveText('1')
  await page.getByRole('button', { name: '结束了' }).click()
  await expect.poll(() => updates(log, 'periods')[0]?.[2]).toEqual({ end_on: day(0) })
  expect(errors).toEqual([])
})

test('有以前的记录:距离下次几天、月历上画出来、以前的周期', async ({ page }) => {
  const errors = collectErrors(page)
  await mockSupabase(page, {
    periods: [
      { id: 'p1', user_id: ME, start_on: day(66), end_on: day(62) },
      { id: 'p2', user_id: ME, start_on: day(38), end_on: day(34) },
      { id: 'p3', user_id: ME, start_on: day(10), end_on: day(6) },
    ],
    period_logs: [{ user_id: ME, day: day(9), flow: 'heavy', symptoms: ['腰酸'], share: false }],
  })
  await page.goto('/period')
  await expect(page.locator('.period-ring-label')).toHaveText('距离下次')
  await expect(page.locator('.period-big-number')).toHaveText('18') // 平均 28 天,上次是 10 天前
  await expect(page.locator('.period-stat-value').first()).toHaveText('28 天')
  await expect(page.locator('.period-history-row')).toHaveCount(3)
  await expect(page.locator('.period-history-row').first()).toContainText('5 天')
  // 月历:上次的 5 天是实心的(上次在上个月的话,先翻到上个月)
  if (day(8).slice(0, 7) !== day(0).slice(0, 7)) await page.getByRole('button', { name: '上个月' }).click()
  await expect(page.locator('.period-day.is-period')).not.toHaveCount(0)
  expect(errors).toEqual([])
})

test('对方首页:只有对方今天分享了才出现「经期第 N 天」', async ({ page }) => {
  const errors = collectErrors(page)
  await mockSupabase(page, {}, { rpc: { partner_period_today: () => [{ user_id: HER, start_on: day(1), flow: 'medium', symptoms: ['肚子痛'] }] } })
  await page.goto('/')
  await expect(page.locator('.home-period')).toContainText('小美 经期第 2 天')
  await expect(page.locator('.home-period')).toContainText('肚子痛')
  expect(errors).toEqual([])
})

test('对方没分享:首页没有这张卡片', async ({ page }) => {
  await mockSupabase(page, {}, { rpc: { partner_period_today: () => [] } })
  await page.goto('/')
  await expect(page.locator('.home-miss')).toBeVisible()
  await expect(page.locator('.home-period')).toHaveCount(0)
})

test('按错了「今天来了」:按"按错了?"→ 删除这一次,今天的记录也一起删掉', async ({ page }) => {
  const errors = collectErrors(page)
  const tables = { periods: [], period_logs: [] }
  await mockSupabase(page, tables, { defaults: { periods: { id: 'p1', user_id: ME } } })
  await page.goto('/period')
  await page.getByRole('button', { name: '今天来了' }).click()
  await page.getByRole('button', { name: '记好了' }).click()
  await expect(page.getByRole('button', { name: '按错了?' })).toBeVisible()

  await page.getByRole('button', { name: '按错了?' }).click()
  await page.getByRole('button', { name: '删除这一次' }).click()
  await page.getByRole('button', { name: '再点一次,确定删除' }).click()
  await expect(page.getByRole('button', { name: '今天来了' })).toBeVisible()
  expect(tables.periods).toHaveLength(0)
  expect(tables.period_logs).toHaveLength(0)
  expect(errors).toEqual([])
})
