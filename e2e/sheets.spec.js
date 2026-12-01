// 所有从下面升起的面板:往下拉关掉、按 × / 点背景滑走、从输入框开始拉不算
import { test, expect } from '@playwright/test'
import { collectErrors, mockSupabase } from './mock.js'

test.beforeEach(async ({ page }) => {
  await mockSupabase(page, { expenses: [] })
  await page.goto('/expenses')
})

const sheet = (page) => page.locator('.sheet')

async function openSheet(page) {
  await page.getByRole('button', { name: '记一笔' }).click()
  await expect(sheet(page)).toBeVisible()
  await page.waitForTimeout(350) // 等升起的动画播完
}

async function mouseDrag(page, x, y, dy) {
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x, y + dy, { steps: 8 })
  await page.mouse.up()
}

test('往下拉一点会弹回,拉多了会关', async ({ page }) => {
  const errors = collectErrors(page)
  await openSheet(page)
  const box = await sheet(page).boundingBox()
  await mouseDrag(page, box.x + 150, box.y + 30, 60)
  await page.waitForTimeout(400)
  await expect(sheet(page)).toBeVisible()
  await mouseDrag(page, box.x + 150, box.y + 30, 300)
  await expect(sheet(page)).toHaveCount(0)
  expect(errors).toEqual([])
})

test('按 × 会先滑下去再关', async ({ page }) => {
  await openSheet(page)
  await page.locator('.sheet-close').click()
  await expect(sheet(page)).toHaveCount(1) // 还在播滑下去的动画
  await expect(sheet(page)).toHaveCount(0)
})

test('点灰色背景会关', async ({ page }) => {
  await openSheet(page)
  await page.mouse.click(200, 30)
  await expect(sheet(page)).toHaveCount(0)
})

test('从输入框开始拉不算(要能选字、打字)', async ({ page }) => {
  await openSheet(page)
  const box = await page.getByLabel('金额').boundingBox()
  await mouseDrag(page, box.x + 50, box.y + 20, 300)
  await page.waitForTimeout(400)
  await expect(sheet(page)).toBeVisible()
})

test('手指往下滑也会关(touch)', async ({ page }) => {
  await openSheet(page)
  const box = await sheet(page).boundingBox()
  const cdp = await page.context().newCDPSession(page)
  const touch = (type, y) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: box.x + 150, y }] })
  await touch('touchStart', box.y + 30)
  for (let i = 1; i <= 8; i++) await touch('touchMove', box.y + 30 + i * 35)
  await touch('touchEnd')
  await expect(sheet(page)).toHaveCount(0)
})

test('在"更多"里打开我的资料:盖在更多面板上面,关掉后更多还在', async ({ page }) => {
  await page.locator('.tab-bar-item', { hasText: '更多' }).click()
  await page.getByRole('button', { name: '我的资料与设置' }).click()
  await expect(sheet(page)).toBeVisible()
  // 等面板滑上来的动画播完(不然面板可能还在屏幕下面,量不到)
  await page.waitForFunction(() => document.querySelector('.sheet')?.getAnimations().every((a) => a.playState === 'finished'))
  const onTop = await page.evaluate(() => {
    const r = document.querySelector('.sheet').getBoundingClientRect()
    return Boolean(document.elementFromPoint(r.x + r.width / 2, r.y + 60)?.closest('.sheet'))
  })
  expect(onTop).toBe(true)
  await page.locator('.sheet-close').click()
  await expect(sheet(page)).toHaveCount(0)
  await expect(page.locator('.more-panel')).toBeVisible()
})

test('面板打开时,手机最上面的状态栏跟着变暗;关掉就变回来', async ({ page }) => {
  await mockSupabase(page, {})
  await page.goto('/')
  const theme = () => page.evaluate(() => [...document.querySelectorAll('meta[name="theme-color"]')].map((m) => m.content))
  const before = await theme()
  await page.locator('.tab-bar-item', { hasText: '更多' }).click()
  await expect(page.locator('.more-panel')).toBeVisible()
  await expect.poll(async () => (await theme())[0]).not.toBe(before[0])
  // 0.45 的黑色盖在 #f6f2ec 上
  expect((await theme())[0]).toBe('#878582')
  await page.keyboard.press('Escape')
  await page.locator('.more-panel-scrim').click({ position: { x: 10, y: 10 } }).catch(() => {})
  await expect(page.locator('.more-panel')).toHaveCount(0)
  await expect.poll(theme).toEqual(before)
})
