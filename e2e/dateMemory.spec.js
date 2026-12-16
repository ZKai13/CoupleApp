// 约会 → 回忆:约会过后首页出现卡片;放照片、写一句话,存成回忆(标签「约会」),约会连到这条回忆
import { test, expect } from '@playwright/test'
import { HER, ME, PHOTO, collectErrors, mockSupabase } from './mock.js'

const hoursAgo = (h) => new Date(Date.now() - h * 3600e3).toISOString()
const invite = (over = {}) => ({ id: 'd1', created_by: HER, title: '看电影', place: 'Pavilion', starts_at: hoursAgo(20), plan: [], status: 'accepted', memory_id: null, created_at: hoursAgo(48), ...over })

test('首页:约会过后出现卡片;放照片、写一句话,存成回忆;卡片消失', async ({ page }) => {
  const errors = collectErrors(page)
  const tables = { date_invites: [invite()], memories: [] }
  const log = await mockSupabase(page, tables, { defaults: { memories: { id: 'm1', added_by: ME, created_at: new Date().toISOString() } } })
  await page.goto('/')
  const card = page.getByRole('region', { name: '约会记成回忆' })
  await expect(card).toContainText('看电影 · Pavilion')
  await card.getByRole('button', { name: '记成回忆' }).click()

  const sheet = page.getByRole('dialog', { name: '记成回忆' })
  await sheet.locator('input[type=file]').setInputFiles(PHOTO)
  await expect(sheet.locator('.dm-photo img')).toHaveCount(1)
  await sheet.getByLabel('一句话').fill('爆米花吃太多了')
  await sheet.getByRole('button', { name: '存进回忆' }).click()
  await expect(sheet).toBeHidden()
  await expect(card).toHaveCount(0)

  const memory = tables.memories[0]
  expect(memory).toMatchObject({ title: '看电影', description: '爆米花吃太多了', tag: '约会' })
  expect(memory.photos).toHaveLength(1)
  expect(log.find((l) => l[0] === 'rpc' && l[1] === 'link_date_memory')[2]).toEqual({ p_date: 'd1', p_memory: 'm1' })
  expect(errors).toEqual([])
})

test('首页:还在约会(1 小时前开始)不出现;按"这次不用"收起来,重新打开也不出现', async ({ page }) => {
  await mockSupabase(page, { date_invites: [invite({ id: 'now', starts_at: hoursAgo(1) }), invite()] })
  await page.goto('/')
  const card = page.getByRole('region', { name: '约会记成回忆' })
  await expect(card).toContainText('昨天的约会')
  await card.getByRole('button', { name: '这次不用' }).click()
  await expect(card).toHaveCount(0)
  await page.reload()
  await expect(page.locator('.home-quick')).toBeVisible()
  await expect(page.getByRole('region', { name: '约会记成回忆' })).toHaveCount(0)
})

test('约会页:过去的约会有「记成回忆」,记过的是「看回忆 ›」', async ({ page }) => {
  await mockSupabase(page, {
    date_invites: [invite(), invite({ id: 'd2', title: '去海边', starts_at: hoursAgo(24 * 10), memory_id: 'mm' }), invite({ id: 'd3', title: '圣诞市集', starts_at: new Date(Date.now() + 4 * 24 * 3600e3).toISOString() })],
    memories: [{ id: 'mm', title: '去海边', happened_on: '2026-12-06', photos: [], tag: '约会', created_at: hoursAgo(200), added_by: ME }],
  })
  await page.goto('/dates')
  await expect(page.getByRole('button', { name: '记成回忆' })).toHaveCount(1)
  await page.getByRole('link', { name: '看回忆 ›' }).click()
  await expect(page).toHaveURL(/\/memories\?open=mm/)
})
