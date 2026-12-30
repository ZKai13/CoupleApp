// 搜小纸条:打字找、跳回那一天、再接回最新的、照片
import { test, expect } from '@playwright/test'
import { HER, ME, collectErrors, minutesAgo, mockSupabase } from './mock.js'

const note = (id, added_by, content, minutes, more = {}) => ({ id, added_by, content, created_at: minutesAgo(minutes), ...more })
const chat = (n, special = {}) => Array.from({ length: n }, (_, i) => note(`m${i}`, i % 2 ? ME : HER, special[i] ?? `纸条${i}号`, 10 + i))
const bubble = (page, text) => page.locator('.notes-list .note-bubble', { hasText: text })
const bubbles = (page) => page.locator('.notes-list .note-bubble')
const atBottom = (page) => page.evaluate(() => window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2)

test('打字找到,跳回很久以前那一张;回到最新;返回时结果还在', async ({ page }) => {
  const errors = collectErrors(page)
  const log = await mockSupabase(page, { notes: chat(600, { 400: '上次那家火锅很好喝', 20: '想吃火锅' }) })
  await page.goto('/notes')
  await expect(bubble(page, '纸条0号')).toBeInViewport()
  await page.getByRole('link', { name: '搜小纸条' }).click()
  const box = page.getByRole('textbox', { name: '搜小纸条' })
  await expect(box).toBeFocused()

  await box.fill('火锅')
  const rows = page.locator('.nsearch-row')
  await expect(rows).toHaveCount(2)
  await expect(rows.nth(1).locator('mark')).toHaveText('火锅')
  await box.fill('火锅 上次')
  await expect(rows).toHaveCount(1) // 两个词都要有
  await box.fill('冰淇淋')
  await expect(page.getByText('没有找到「冰淇淋」')).toBeVisible()
  await box.fill('火锅')
  await rows.nth(1).click()

  const old = bubble(page, '上次那家火锅很好喝')
  await expect(old).toBeInViewport()
  await expect(bubbles(page)).toHaveCount(200) // 只载那附近的
  await expect(bubble(page, '纸条399号')).toBeInViewport()
  const seen = log.filter((l) => l[1] === 'mark_seen').length

  // 往上、往下都接得下去,看的地方不会跳
  await page.evaluate(() => window.scrollTo(0, 300))
  await expect(bubbles(page)).toHaveCount(299)
  await page.waitForTimeout(200)
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(1000)
  expect(log.filter((l) => l[1] === 'mark_seen').length).toBe(seen) // 在看以前的,不算看过新的

  await page.getByRole('button', { name: '回到最新' }).click()
  await expect(bubble(page, '纸条0号')).toBeInViewport()
  await expect.poll(() => atBottom(page)).toBe(true)
  await expect(page.getByRole('button', { name: '回到最新' })).toHaveCount(0)

  await page.goBack()
  await expect(rows).toHaveCount(2)
  await expect(box).toHaveValue('火锅')
  await page.getByRole('button', { name: '取消' }).click()
  await expect(bubble(page, '纸条0号')).toBeInViewport()
  expect(errors).toEqual([])
})

test('一直往下滑会接回最新的;在看以前的时候也写得出新的', async ({ page }) => {
  const errors = collectErrors(page)
  await mockSupabase(page, { notes: chat(400) }, { defaults: { notes: { added_by: ME } } })
  await page.goto('/notes?note=m250')
  await expect(bubble(page, '纸条250号')).toBeInViewport()
  const pill = page.getByRole('button', { name: '回到最新' })
  await expect(pill).toBeVisible()
  await expect(async () => {
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
    await expect(pill).toHaveCount(0, { timeout: 200 })
  }).toPass()
  // 每一张都在、没有重复,顺序也对
  await expect(bubbles(page)).toHaveCount(350)
  const texts = await bubbles(page).allInnerTexts()
  expect(texts.map((t) => t.trim())).toEqual(Array.from({ length: 350 }, (_, i) => `纸条${349 - i}号`))

  await page.goto('/notes?note=m300')
  await expect(bubble(page, '纸条300号')).toBeInViewport()
  await page.getByLabel('小纸条内容').fill('新写的')
  await page.getByRole('button', { name: '发送' }).click()
  await expect(bubble(page, '新写的')).toBeInViewport()
  await expect(pill).toHaveCount(0)
  expect(errors).toEqual([])
})

test('最近的、不在了的;还没打字先放照片', async ({ page }) => {
  const errors = collectErrors(page)
  const notes = chat(30)
  notes[25] = { ...notes[25], content: '', photo: `${HER}/a_800x600.jpg` }
  await mockSupabase(page, { notes })
  await page.goto('/notes/search')
  const photos = page.locator('.nsearch-photos a')
  await expect(photos).toHaveCount(1)
  await photos.click()
  await expect(page.locator('#note-m25')).toBeInViewport()
  await expect(bubbles(page)).toHaveCount(30)
  await expect(page.getByRole('button', { name: '回到最新' })).toHaveCount(0) // 本来就接着最新的

  await page.goto('/notes?note=gone')
  await expect(page.getByText('这张纸条已经不在了')).toBeVisible()
  await expect(bubble(page, '纸条0号')).toBeInViewport()
  expect(errors).toEqual([])
})
