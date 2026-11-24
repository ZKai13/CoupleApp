// 惊喜:我在设置里准备,到了那天 ta 一打开首页就全屏跳出来
import { test, expect } from '@playwright/test'
import { HER, ME, PHOTO, collectErrors, dayStr, inserts, mockSupabase } from './mock.js'

test('准备惊喜:选日子、写话、放照片,封起来;列表里看得到', async ({ page }) => {
  const errors = collectErrors(page)
  const log = await mockSupabase(page, { surprises: [] }, { defaults: { surprises: { from_user: ME } } })
  await page.goto('/')
  await page.locator('.tab-bar-item', { hasText: '更多' }).click()
  await page.locator('.user-menu-row').click()
  await page.getByRole('button', { name: '打开' }).click()
  const sheet = page.getByRole('dialog', { name: '准备惊喜' })
  await expect(sheet).toBeVisible()
  await sheet.getByLabel('哪一天给小美看').fill('2099-11-26')
  await sheet.getByLabel('想对小美说的话').fill('第一百天快乐')
  await sheet.locator('input[type=file]').setInputFiles(PHOTO)
  await expect(sheet.locator('.surprise-photo-pick img')).toBeVisible()
  await sheet.getByRole('button', { name: '封起来' }).click()
  await expect.poll(() => inserts(log, 'surprises')[0]).toMatchObject({ to_user: HER, show_on: '2099-11-26', message: '第一百天快乐' })
  expect(inserts(log, 'surprises')[0].photo_path).toMatch(new RegExp(`^${ME}/`))
  expect(log.some((l) => l[0] === 'storage' && l[2].includes('/surprises/'))).toBe(true)
  await expect(sheet.locator('.surprise-item')).toContainText('2099 年 11 月 26 日')
  expect(errors).toEqual([])
})

test('ta 那天打开首页:先全屏看到惊喜,按"收到了"才进首页,而且记下看过了', async ({ page }) => {
  const errors = collectErrors(page)
  const log = await mockSupabase(
    page,
    { surprises: [{ id: 's1', from_user: ME, to_user: HER, show_on: dayStr(), message: '第一百天快乐\n以后也要一起', photo_path: `${ME}/a.jpg`, seen_at: null }] },
    { as: HER },
  )
  await page.goto('/')
  const surprise = page.getByRole('dialog', { name: '凯给你的惊喜' })
  await expect(surprise).toBeVisible()
  await expect(surprise.locator('.surprise-message')).toHaveText('第一百天快乐\n以后也要一起')
  await expect(surprise.locator('.surprise-photo img')).toBeVisible()
  await expect(surprise).toContainText('— 凯')
  await surprise.getByRole('button', { name: '收到了' }).click()
  await expect(surprise).toHaveCount(0)
  await expect.poll(() => log.find((l) => l[0] === 'rpc' && l[1] === 'mark_surprise_seen')?.[2]).toEqual({ p_id: 's1' })
  await expect(page.locator('.home-miss')).toBeVisible()
  expect(errors).toEqual([])
})

test('还没运行 surprises.sql:首页照常,没有惊喜', async ({ page }) => {
  const errors = collectErrors(page)
  await mockSupabase(page, {}, { missing: ['surprises'] })
  await page.goto('/')
  await expect(page.locator('.home-miss')).toBeVisible()
  await expect(page.locator('.surprise')).toHaveCount(0)
  expect(errors).toEqual([])
})

test('第 100 天:看完惊喜接着看"前 100 天"回顾,回到首页才盖印章', async ({ page }) => {
  const errors = collectErrors(page)
  const d = new Date()
  d.setDate(d.getDate() - 99)
  const start = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  const firstNoteAt = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 21, 0).toISOString()
  const tables = {
    anniversaries: [{ id: 'a', title: '在一起', date: start, is_main: true }],
    notes: [{ id: 'n1', content: '今天很开心', added_by: ME, created_at: firstNoteAt }],
    surprises: [{ id: 's1', from_user: ME, to_user: HER, show_on: dayStr(), message: '第一百天快乐', photo_path: null, seen_at: null }],
  }
  // 像真的数据库:记"看过了"
  await mockSupabase(page, tables, {
    as: HER,
    rpc: { mark_surprise_seen: ({ p_id }) => tables.surprises.filter((s) => s.id === p_id).forEach((s) => (s.seen_at = new Date().toISOString())) },
  })
  await page.goto('/')
  await page.getByRole('button', { name: '收到了' }).click()
  await expect(page).toHaveURL(/\/recap\?days=100$/)
  await expect(page.locator('.top-nav')).toContainText('前 100 天')
  await expect(page.locator('.recap-slide').first()).toContainText('我们的前 100 天')
  await expect(page.locator('.recap-slide.is-quote')).toContainText('今天很开心')
  await expect(page.locator('.recap-slide').last()).toContainText('第 101 天')
  await page.locator('.top-nav-back').click()
  await expect(page.locator('.home-celebrate-seal')).toHaveClass(/is-stamping/)
  await expect(page.locator('.home-celebrate-seal')).toContainText('100')
  // 首页还有回顾的入口,这个星期都在
  await expect(page.getByRole('link', { name: /我们的前 100 天/ })).toBeVisible()
  expect(errors).toEqual([])
})
