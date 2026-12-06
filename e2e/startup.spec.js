// 打开 app 的速度:登入凭证过期了也先把首页画出来,不用等网络换新凭证
import { test, expect } from '@playwright/test'
import { ME, collectErrors, mockSupabase } from './mock.js'

// 把手机上存的登入凭证改成"已经过期"(隔了一个多小时才打开 app)
async function expireToken(page) {
  await page.addInitScript(() => {
    const key = 'sb-localhost-auth-token'
    const saved = JSON.parse(localStorage.getItem(key))
    localStorage.setItem(key, JSON.stringify({ ...saved, expires_at: Math.floor(Date.now() / 1000) - 60 }))
  })
}

test('凭证过期:换新凭证要 3 秒,首页还是马上出来', async ({ page }) => {
  const errors = collectErrors(page)
  await mockSupabase(page, {})
  await expireToken(page)
  await page.route('http://localhost:54321/auth/v1/token**', async (route) => {
    await new Promise((r) => setTimeout(r, 3000))
    await route.fulfill({
      status: 200,
      headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' },
      body: JSON.stringify({
        access_token: 'fresh',
        token_type: 'bearer',
        expires_in: 3600,
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        refresh_token: 'r2',
        user: { id: ME, aud: 'authenticated', role: 'authenticated', email: 'e2e@example.com' },
      }),
    })
  })
  const start = Date.now()
  await page.goto('/')
  // 首页的样子(快捷入口、今天卡片)马上出来,不是一颗心在转
  await expect(page.getByRole('navigation', { name: '快捷入口' })).toBeVisible({ timeout: 2000 })
  expect(Date.now() - start).toBeLessThan(2500)
  await expect(page.locator('.app-loading')).toHaveCount(0)
  // 新凭证换好以后,要等资料的部分(想你按钮要先知道对方是谁)接着出来
  await expect(page.locator('.home-miss')).toBeVisible({ timeout: 6000 })
  expect(errors).toEqual([])
})

test('凭证过期又没网络:不会被踢回登入页', async ({ page }) => {
  await mockSupabase(page, {})
  await expireToken(page)
  await page.route('http://localhost:54321/auth/v1/token**', (route) => route.abort('internetdisconnected'))
  await page.goto('/')
  await expect(page.getByRole('navigation', { name: '快捷入口' })).toBeVisible()
  await page.waitForTimeout(1500)
  await expect(page.getByRole('navigation', { name: '快捷入口' })).toBeVisible()
  await expect(page.locator('.login-page, form input[type=password]')).toHaveCount(0)
})

test('没登入过:还是登入页', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('button', { name: /登入|登录/ })).toBeVisible()
})

// 第二次打开首页:先显示上次看到的(手机上存着),不用等网络;网络回来再换成新的
test('第二次打开首页:天数马上出来,不是灰块', async ({ page }) => {
  const errors = collectErrors(page)
  await mockSupabase(page, { anniversaries: [{ id: 'a', title: '在一起', date: '2025-06-01', is_main: true }] })
  await page.goto('/')
  const days = page.locator('.home-days-number:not(.skeleton)')
  await expect(days).toBeVisible()
  const shown = await days.textContent()

  // 这次网络很慢:纪念日要 3 秒才回来
  await page.route('http://localhost:54321/rest/v1/anniversaries**', async (route) => {
    await new Promise((r) => setTimeout(r, 3000))
    await route.fallback()
  })
  await page.reload()
  await expect(days).toHaveText(shown, { timeout: 1000 })
  await expect(page.locator('.home-days-skeleton')).toHaveCount(0)

  // 在 app 里换页再回来:也是马上就有
  await page.getByRole('link', { name: '记账' }).first().click()
  await page.getByRole('link', { name: '首页' }).first().click()
  await expect(days).toHaveText(shown, { timeout: 500 })
  expect(errors).toEqual([])
})

test('退出登录:存着的首页资料清掉', async ({ page }) => {
  await mockSupabase(page, { anniversaries: [{ id: 'a', title: '在一起', date: '2025-06-01', is_main: true }] })
  await page.goto('/')
  await expect(page.locator('.home-days-number:not(.skeleton)')).toBeVisible()
  const cached = () => page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('cache:')).length)
  expect(await cached()).toBeGreaterThan(0)
  await page.locator('.tab-bar-item', { hasText: '更多' }).click()
  await page.getByRole('button', { name: '我的资料与设置' }).click()
  await page.getByRole('button', { name: '退出登录' }).click()
  await expect.poll(cached).toBe(0)
})
