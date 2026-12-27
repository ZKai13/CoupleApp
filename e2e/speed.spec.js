// 变快:换页马上有上次的内容、列表用小图、看过的照片存在手机上
import { readFileSync } from 'node:fs'
import { test, expect } from '@playwright/test'
import { HER, ME, PHOTO, collectErrors, dayStr, mockSupabase } from './mock.js'

const API = 'http://localhost:54321'
const today = dayStr()

// 之后的资料请求都要等很久才回来
const slowDown = (page) =>
  page.route(`${API}/rest/v1/**`, async (route) => {
    await new Promise((r) => setTimeout(r, 8000))
    await route.fallback().catch(() => {})
  })

// 不重新打开 app,只在里面换页(像点了连结)
const goInside = (page, path) =>
  page.evaluate((to) => {
    window.history.pushState({}, '', to)
    window.dispatchEvent(new PopStateEvent('popstate', { state: {} }))
  }, path)

const TABLES = () => ({
  wishes: [{ id: 'w', title: '看海', added_by: ME, is_done: false, created_at: `${today}T01:00:00Z` }],
  feedback: [{ id: 'f', content: '字大一点', user_id: ME, is_done: false, created_at: `${today}T01:00:00Z` }],
  shopping_items: [{ id: 's', name: '牛奶', kind: 'together', is_bought: false, created_at: `${today}T01:00:00Z` }],
  saving_goals: [{ id: 'g', title: '去日本', target_cents: 500000, created_at: `${today}T01:00:00Z` }],
  saving_deposits: [],
  anniversaries: [{ id: 'a', title: '在一起', date: '2025-06-01', is_main: true, created_at: `${today}T01:00:00Z` }],
  memories: [{ id: 'm', title: '第一次约会', happened_on: today, photos: ['m/1.jpg', 'm/2.jpg'], created_at: `${today}T01:00:00Z` }],
})

test('换页再回来:马上有上次的内容,不用等网络', async ({ page }) => {
  const errors = collectErrors(page)
  await mockSupabase(page, TABLES())
  await page.goto('/')
  const pages = [
    ['/wishes', '看海'],
    ['/feedback', '字大一点'],
    ['/shopping', '牛奶'],
    ['/savings', '去日本'],
    ['/memories', '第一次约会'],
  ]
  for (const [path, text] of pages) {
    await goInside(page, path)
    await expect(page.getByText(text).first()).toBeVisible()
  }
  await slowDown(page)
  for (const [path, text] of pages) {
    await goInside(page, path)
    await expect(page.getByText(text).first()).toBeVisible({ timeout: 1000 })
    await expect(page.locator('.skeleton')).toHaveCount(0)
  }
  expect(errors).toEqual([])
})

test('重新打开 app:其他页面还是先有骨架', async ({ page }) => {
  await mockSupabase(page, TABLES())
  await page.goto('/wishes')
  await expect(page.getByText('看海')).toBeVisible()
  await slowDown(page)
  await page.reload()
  await expect(page.locator('.skeleton').first()).toBeVisible()
})

test('比较私人的(经期、月亮、信)不写进手机', async ({ page }) => {
  await mockSupabase(page, {
    periods: [{ id: 'p', user_id: ME, start_on: today, end_on: null }],
    moons: [{ id: 'mo', day: today, created_at: `${today}T01:00:00Z` }],
    letters: [{ id: 'l', from_user: ME, to_user: HER, body: '秘密内容', open_on: today, created_at: `${today}T01:00:00Z` }],
  })
  await page.goto('/wishes')
  for (const path of ['/period', '/moon', '/letters']) {
    await goInside(page, path)
    await page.waitForTimeout(500)
  }
  const saved = await page.evaluate(() => JSON.stringify(localStorage))
  expect(saved).not.toContain('秘密内容')
  for (const key of ['page:periods', 'page:moons', 'page:letters', 'page:sealed']) expect(saved).not.toContain(key)
})

test('回忆:格子用小图,点开全屏用原图', async ({ page }) => {
  await mockSupabase(page, TABLES())
  await page.goto('/memories')
  const cover = page.locator('.mem-grid img').first()
  await expect(cover).toHaveAttribute('src', /m\/1\.thumb\.jpg/)
  await cover.click()
  await page.getByRole('button', { name: '查看大图' }).first().click()
  await expect(page.locator('.mem-viewer img').first()).toHaveAttribute('src', /m\/1\.jpg/)
})

test('以前的照片没有小图:先用原图,背景补做一张', async ({ page }) => {
  const log = await mockSupabase(page, TABLES())
  await page.route(`${API}/storage/v1/object/sign/memories`, async (route) => {
    if (route.request().method() !== 'POST') return route.fallback()
    const { paths } = JSON.parse(route.request().postData())
    await route.fulfill({
      headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' },
      body: JSON.stringify(
        paths.map((path) =>
          path.includes('.thumb.')
            ? { path, signedURL: null, error: 'Either the object does not exist or you do not have access to it' }
            : { path, signedURL: `/object/sign/x/${path}?token=t`, error: null },
        ),
      ),
    })
  })
  await page.goto('/memories')
  await expect(page.locator('.mem-grid img').first()).toHaveAttribute('src', /m\/1\.jpg/)
  await expect
    .poll(() => log.filter((l) => l[0] === 'storage' && l[1] === 'POST').map((l) => l[2]), { timeout: 10000 })
    .toEqual(['/storage/v1/object/memories/m/1.thumb.jpg', '/storage/v1/object/memories/m/2.thumb.jpg'])
})

test.describe('照片存在手机上', () => {
  test.use({ serviceWorkers: 'allow' })
  test('同一张照片换了门票也不用再下载;退出登录就清掉', async ({ page, context }) => {
    let downloads = 0
    await context.route(`${API}/storage/v1/object/sign/**`, async (route) => {
      if (route.request().method() !== 'GET') return route.fallback()
      downloads += 1
      await route.fulfill({ headers: { 'content-type': 'image/jpeg', 'access-control-allow-origin': '*' }, body: readFileSync(PHOTO) })
    })
    await mockSupabase(page, TABLES())
    await page.goto('/')
    await page.evaluate(() => navigator.serviceWorker.ready)
    await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true)

    // 门票(token)不一样,但是同一张照片
    const load = (path) =>
      page.evaluate(async (src) => {
        const img = new Image()
        img.src = src
        await img.decode()
        return img.naturalWidth
      }, `${API}/storage/v1/object/sign/x/${path}`)
    const cached = () => page.evaluate(async () => (await (await caches.open('photos-v1')).keys()).map((r) => r.url))
    expect(await load('a.jpg?token=1')).toBeGreaterThan(0)
    await expect.poll(cached).toEqual([`${API}/storage/v1/object/sign/x/a.jpg`])
    expect(await load('a.jpg?token=2')).toBeGreaterThan(0)
    expect(downloads).toBe(1)
    // 换了照片(版本不同):要重新下载
    await load('a.jpg?token=3&v=9')
    expect(downloads).toBe(2)

    await page.locator('.tab-bar-item', { hasText: '更多' }).click()
    await page.getByRole('button', { name: '我的资料与设置' }).click()
    await page.getByRole('button', { name: '退出登录' }).click()
    await expect.poll(cached).toEqual([])
  })
})
