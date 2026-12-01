// 首页快捷入口 + 存钱 / 纪念日 / 想吃想看 / 回忆 改版
import { test, expect } from '@playwright/test'
import { HER, ME, collectErrors, dayStr, daysAgo, mockSupabase } from './mock.js'

const back = (n) => dayStr(daysAgo(n))

test('首页快捷入口:记一笔、健身打卡、存一笔都直接打开面板', async ({ page }) => {
  const errors = collectErrors(page)
  await mockSupabase(page, {
    saving_goals: [{ id: 'g1', title: '日本旅行', target_cents: 500000, created_by: ME, done_at: null, created_at: daysAgo(30).toISOString() }],
    saving_deposits: [],
  })
  await page.goto('/')
  const quick = page.getByRole('navigation', { name: '快捷入口' })
  await expect(quick.getByRole('button', { name: '拍一餐' })).toBeVisible()

  await quick.getByRole('link', { name: '记一笔' }).click()
  await expect(page).toHaveURL(/\/expenses$/) // ?do=add 用完就拿掉
  await expect(page.getByRole('dialog')).toBeVisible()

  await page.goto('/')
  await quick.getByRole('link', { name: '健身打卡' }).click()
  await expect(page).toHaveURL(/\/fitness$/)
  await expect(page.getByRole('dialog')).toBeVisible()

  await page.goto('/')
  await quick.getByRole('link', { name: '存一笔' }).click()
  await expect(page).toHaveURL(/\/savings$/)
  await expect(page.getByRole('dialog', { name: '日本旅行' })).toBeVisible()
  await expect(page.getByLabel('金额')).toBeVisible()
  expect(errors).toEqual([])
})

test('一起存钱:最上面大圆环、两个人各存多少、照这个速度几时存满;其他目标一行一个', async ({ page }) => {
  const errors = collectErrors(page)
  await mockSupabase(page, {
    saving_goals: [
      { id: 'g1', title: '日本旅行', target_cents: 500000, created_by: ME, done_at: null, created_at: daysAgo(60).toISOString() },
      { id: 'g2', title: '买相机', target_cents: 250000, created_by: HER, done_at: null, created_at: daysAgo(90).toISOString() },
    ],
    saving_deposits: [
      { id: 'd1', goal_id: 'g1', user_id: ME, amount_cents: 195000, created_at: daysAgo(60).toISOString() },
      { id: 'd2', goal_id: 'g1', user_id: HER, amount_cents: 115000, created_at: daysAgo(2).toISOString() },
      { id: 'd3', goal_id: 'g2', user_id: HER, amount_cents: 40000, created_at: daysAgo(80).toISOString() },
    ],
  })
  await page.goto('/savings')
  const hero = page.locator('.savings-hero')
  await expect(hero).toContainText('日本旅行')
  await expect(hero.getByRole('img', { name: '存了 62%' })).toBeVisible()
  await expect(hero).toContainText('RM3,100')
  await expect(hero).toContainText('我 RM1,950')
  await expect(hero.locator('.savings-eta')).toContainText('就能存满')
  await expect(page.locator('.savings-row-card')).toContainText('买相机')
  await expect(page.locator('.savings-row-card')).toContainText('16%')
  expect(errors).toEqual([])
})

test('纪念日:倒数卡是最近的那一个;故事线有走过的、今天、以后的', async ({ page }) => {
  const errors = collectErrors(page)
  const soon = new Date(daysAgo(-10))
  await mockSupabase(page, {
    anniversaries: [
      { id: 'a', title: '在一起', date: back(101), is_main: true },
      { id: 'b', title: '小美生日', date: `2004-${dayStr(soon).slice(5)}`, is_main: false },
      { id: 'c', title: '第一次旅行', date: back(30), is_main: false },
    ],
  })
  await page.goto('/anniversary')
  await expect(page.locator('.anniv-next')).toContainText('小美生日')
  await expect(page.locator('.anniv-next-number')).toHaveText('10')
  await expect(page.locator('.anniv-section-head')).toContainText('在一起 102 天')
  await expect(page.locator('.anniv-story-item.is-done')).toHaveText([/在一起/, /第一次旅行/, /第 100 天/])
  await expect(page.locator('.anniv-story-item.is-now')).toContainText('第 102 天')
  // 点时间线上的纪念日可以改
  await page.getByRole('button', { name: '修改 小美生日' }).click()
  await expect(page.getByLabel('名字')).toHaveValue('小美生日')
  expect(errors).toEqual([])
})

test('想吃想看:两列瀑布流,一起吃过几家,抽一家', async ({ page }) => {
  const errors = collectErrors(page)
  const item = (id, name, over = {}) => ({ id, name, category: 'food', is_done: false, added_by: ME, created_at: daysAgo(5).toISOString(), ...over })
  await mockSupabase(page, {
    wishlist_items: [item('1', '海底捞', { price_range: '60-80' }), item('2', '肉骨茶'), item('3', '榴莲千层', { is_done: true }), item('4', '炸鸡')],
  })
  await page.goto('/wishlist')
  await expect(page.locator('.wish-summary')).toContainText('一起吃过 1 家')
  await expect(page.locator('.wish-masonry').first().locator('.wish-list')).toHaveCount(2)
  await page.getByRole('button', { name: '抽一家' }).click()
  await expect(page.getByRole('dialog', { name: '今天吃什么' })).toBeVisible()
  expect(errors).toEqual([])
})

test('回忆:按月份的相册;地图看去过的地方,点了去恋爱地图', async ({ page }) => {
  const errors = collectErrors(page)
  const mem = (id, title, day) => ({ id, title, happened_on: day, photos: [], tag: null, description: null, created_at: new Date().toISOString() })
  await mockSupabase(page, {
    memories: [mem('m1', '看电影', '2026-11-08'), mem('m2', '夜市', '2026-11-14'), mem('m3', '海边', '2026-10-01')],
    places: [{ id: 'p1', name: '槟城', lat: 5.41, lng: 100.33, status: 'been', tips: [], created_at: new Date().toISOString() }],
  })
  await page.goto('/memories')
  await expect(page.locator('.mem-month-title')).toHaveText(['2026 年 11 月', '2026 年 10 月'])
  await expect(page.locator('.mem-month').first()).toContainText('2 个回忆')
  await page.getByRole('button', { name: /夜市/ }).click()
  await expect(page.locator('.mem-view-title')).toHaveText('夜市')
  await page.locator('.sheet-close').click()

  await page.getByRole('tab', { name: '地图' }).click()
  await expect(page.locator('.mem-map-count')).toHaveText('一起去过 1 个地方')
  expect(errors).toEqual([])
})

test('首页快捷入口可以自己排:按最后的小按钮,选的顺序就是排出来的顺序,存进自己的资料', async ({ page }) => {
  const errors = collectErrors(page)
  const tables = {}
  await mockSupabase(page, tables)
  await page.goto('/')
  const quick = page.getByRole('navigation', { name: '快捷入口' })
  await expect(quick.getByRole('link', { name: '记一笔' })).toBeVisible()

  await quick.getByRole('button', { name: '排快捷入口' }).click()
  const sheet = page.getByRole('dialog', { name: '快捷入口' })
  // 全部取消,再选回忆、记一笔
  for (const name of ['记一笔', '拍一餐', '健身打卡', '存一笔', '写纸条']) await sheet.getByRole('button', { name, exact: true }).click()
  await sheet.getByRole('button', { name: '回忆' }).click()
  await sheet.getByRole('button', { name: '记一笔' }).click()
  await sheet.getByRole('button', { name: '好了' }).click()
  await expect(sheet).toBeHidden()

  await expect(quick.getByRole('link')).toHaveText(['回忆', '记一笔'])
  expect(tables.profiles.find((p) => p.id === ME).home_shortcuts).toEqual(['/memories', 'expense'])

  // 重新打开 app 还是这样
  await page.reload()
  await expect(quick.getByRole('link')).toHaveText(['回忆', '记一笔'])
  await quick.getByRole('link', { name: '回忆' }).click()
  await expect(page).toHaveURL(/\/memories$/)
  expect(errors).toEqual([])
})

test('「更多」:右上角意见单、头像;长按大卡片换成别的,下面那一排就不重复', async ({ page }) => {
  const errors = collectErrors(page)
  const tables = {}
  await mockSupabase(page, tables)
  await page.goto('/')
  await page.getByRole('button', { name: '更多' }).last().click()
  const panel = page.getByRole('dialog', { name: '更多' })
  await expect(panel.getByRole('button', { name: '意见单' })).toBeVisible()
  await expect(panel.getByRole('button', { name: '我的资料与设置' })).toBeVisible()
  await expect(panel.locator('.more-panel-item', { hasText: '每日一问' })).toHaveCount(0)

  // 长按「经期」:打开排大卡片的面板
  const card = panel.locator('.more-featured-card', { hasText: '经期' })
  await page.waitForTimeout(500) // 等面板滑上来停好
  const box = await card.boundingBox()
  await page.mouse.move(box.x + 30, box.y + 30)
  await page.mouse.down()
  await page.waitForTimeout(700)
  await page.mouse.up()
  const sheet = page.getByRole('dialog', { name: '上面四张大卡片' })
  await expect(sheet).toBeVisible()
  await expect(page).not.toHaveURL(/period/) // 长按不是点一下

  // 满了:要先拿掉一个才能选别的
  await expect(sheet.getByRole('button', { name: '回忆' })).toBeDisabled()
  await sheet.getByRole('button', { name: /^经期/ }).click()
  await sheet.getByRole('button', { name: '回忆' }).click()
  await sheet.getByRole('button', { name: '好了' }).click()
  await expect(sheet).toBeHidden()

  await expect(panel.locator('.more-featured-title')).toHaveText(['每日一问', '纪念日', '时光胶囊', '回忆'])
  await expect(panel.locator('.more-panel-item', { hasText: '回忆' })).toHaveCount(0)
  await expect(panel.locator('.more-panel-item', { hasText: '经期' })).toHaveCount(1)
  expect(tables.profiles.find((p) => p.id === ME).more_featured).toEqual(['/question', '/anniversary', '/letters', '/memories'])

  await panel.getByRole('button', { name: '意见单' }).click()
  await expect(page).toHaveURL(/\/feedback$/)
  expect(errors).toEqual([])
})
