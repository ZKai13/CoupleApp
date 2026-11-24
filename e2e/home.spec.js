// 首页:想你、我现在需要…(两个人)、更多面板
import { test, expect } from '@playwright/test'
import { HER, ME, collectErrors, inserts, minutesAgo, mockSupabase, updates } from './mock.js'

test('想你:按一下次数 +1,送出一笔', async ({ page }) => {
  const errors = collectErrors(page)
  const log = await mockSupabase(page, { miss_you: [] }, { defaults: { miss_you: { from_user: ME } } })
  await page.goto('/')
  await expect(page.locator('.home-miss-mine-number')).toHaveText('0')
  await page.locator('.home-miss').click()
  await expect(page.locator('.home-miss-mine-number')).toHaveText('1')
  await expect.poll(() => inserts(log, 'miss_you').length).toBe(1)
  expect(errors).toEqual([])
})

test('需要:ta 连按了好几个,一次"收到"全部回掉,重新整理也不会再出现', async ({ page }) => {
  const errors = collectErrors(page)
  const tables = {
    nudges: [
      { id: 'n3', from_user: ME, kind: 'hug', acked_at: null, created_at: minutesAgo(2) },
      { id: 'n2', from_user: ME, kind: 'call', acked_at: null, created_at: minutesAgo(10) },
      { id: 'n1', from_user: ME, kind: 'comfort', acked_at: null, created_at: minutesAgo(30) },
      { id: 'old', from_user: ME, kind: 'food', acked_at: null, created_at: minutesAgo(60 * 13) }, // 超过 12 小时:不显示
    ],
  }
  const log = await mockSupabase(page, tables, { as: HER })
  await page.goto('/')
  const banner = page.locator('.nudge-incoming')
  await expect(banner).toContainText('凯 想抱抱、想打电话、需要安慰')
  await expect(banner).not.toContainText('想吃好吃的')
  await page.locator('.nudge-ack').click()
  await expect(banner).toHaveCount(0)
  // 一次请求回掉三个(这个以前是 bug:没有 await 就不会送出去)
  await expect.poll(() => updates(log, 'nudges').length).toBe(1)
  expect(updates(log, 'nudges')[0][3]).toContain('in.')
  await page.reload()
  await expect(page.locator('.home-miss')).toBeVisible()
  await expect(banner).toHaveCount(0)
  expect(errors).toEqual([])
})

test('需要:选一个告诉对方;没网络时不假装"已告诉"', async ({ page }) => {
  const errors = collectErrors(page)
  const log = await mockSupabase(page, { nudges: [] }, { defaults: { nudges: { from_user: ME } } })
  await page.goto('/')
  await page.locator('.nudge-open').click()
  await page.locator('.nudge-chip', { hasText: '想抱抱' }).click()
  await expect(page.locator('.nudge-chip.is-sent')).toHaveText('已告诉小美')
  await expect.poll(() => inserts(log, 'nudges')).toEqual([{ kind: 'hug' }])
  await expect(page.locator('.nudge-grid')).toHaveCount(0) // 自己收起来

  // 断网:送不出去
  await page.route('http://localhost:54321/rest/v1/nudges*', (r) =>
    r.request().method() === 'POST' ? r.abort('internetdisconnected') : r.fallback(),
  )
  await page.locator('.nudge-open').click()
  await page.locator('.nudge-chip', { hasText: '想被夸' }).click()
  await expect(page.locator('.nudge-sheet .sheet-error')).toContainText('没送出去')
  await expect(page.locator('.nudge-chip.is-sent')).toHaveCount(0)
  expect(errors).toEqual([])
})

test('更多:从下面拉出面板;往下拉一点会弹回、拉多了会关;点功能会过去,返回回到首页', async ({ page }) => {
  const errors = collectErrors(page)
  await mockSupabase(page, {})
  await page.goto('/')
  await page.locator('.tab-bar-item', { hasText: '更多' }).click()
  const panel = page.locator('.more-panel')
  await expect(panel).toBeVisible()
  await page.waitForTimeout(450) // 等打开的动画播完

  const box = await panel.boundingBox()
  const drag = async (dy) => {
    await page.mouse.move(box.x + 200, box.y + 20)
    await page.mouse.down()
    await page.mouse.move(box.x + 200, box.y + 20 + dy, { steps: 8 })
    await page.mouse.up()
  }
  await drag(60)
  await page.waitForTimeout(400)
  await expect(panel).toBeVisible()
  await drag(300)
  await expect(panel).toHaveCount(0)

  await page.locator('.tab-bar-item', { hasText: '更多' }).click()
  await page.locator('.more-panel-item', { hasText: '一起存钱' }).click()
  await expect(page).toHaveURL(/\/savings$/)
  await expect(panel).toHaveCount(0)
  await page.locator('.top-nav-back').click()
  await expect(page).toHaveURL(/\/$/)
  expect(errors).toEqual([])
})

test('以前的 /more 网址回到首页', async ({ page }) => {
  await mockSupabase(page, {})
  await page.goto('/more')
  await expect(page).toHaveURL(/\/$/)
})

test('今天发生了:两个人今天做的事排成时间线,太多就收起来', async ({ page }) => {
  const errors = collectErrors(page)
  const now = (m) => minutesAgo(m)
  const today = new Date()
  const day = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
  await mockSupabase(page, {
    daily_photos: [{ id: 'p', user_id: HER, day, path: `${HER}/a.jpg`, created_at: now(5) }],
    expenses: [{ id: 'e', paid_by: ME, title: '奶茶', amount_cents: 1290, is_private: false, created_at: now(1), spent_on: day, category: 'drink', split: 'half' }],
    notes: [
      { id: 'n1', added_by: HER, content: 'a', created_at: now(20) },
      { id: 'n2', added_by: HER, content: 'b', created_at: now(10) },
    ],
    miss_you: [...Array(3)].map((_, i) => ({ id: `m${i}`, from_user: ME, created_at: now(30 + i) })),
    nudges: [{ id: 'nu', from_user: HER, kind: 'hug', created_at: now(40), acked_at: now(39) }],
    workouts: [{ id: 'w', user_id: ME, day, parts: ['chest'], created_at: now(50), workout_cheers: [] }],
  })
  await page.goto('/')
  const feed = page.locator('.today-feed-item')
  await expect(feed.first()).toContainText('凯 记了一笔「奶茶」RM12.90')
  await expect(feed).toHaveCount(5)
  await expect(page.locator('.today-feed')).toContainText('小美 传了 2 张小纸条')
  await page.getByRole('button', { name: '全部 6 条' }).click()
  await expect(feed).toHaveCount(6)
  await expect(feed.last()).toContainText('练了')
  expect(errors).toEqual([])
})

test('想你连按:数字只会往上加、不会忽大忽小,最后刚好等于按的次数', async ({ page }) => {
  const errors = collectErrors(page)
  const log = await mockSupabase(page, { miss_you: [] }, { defaults: { miss_you: { from_user: ME } } })
  // 网络慢:每一下要 700ms 才存好,中间又去问了数据库好几次(那时候还没存好)
  await page.route('http://localhost:54321/rest/v1/miss_you*', async (route) => {
    if (route.request().method() === 'POST') await new Promise((r) => setTimeout(r, 700))
    return route.fallback()
  })
  await page.goto('/')
  const number = page.locator('.home-miss-mine-number')
  await expect(number).toHaveText('0')
  // 记下数字每一次的变化
  await page.evaluate(() => {
    window.__seen = []
    const el = document.querySelector('.home-miss-mine-number')
    new MutationObserver(() => window.__seen.push(Number(el.textContent))).observe(el, { childList: true, characterData: true, subtree: true })
  })
  for (let i = 0; i < 6; i++) {
    await page.locator('.home-miss').click()
    await page.waitForTimeout(120)
    // 切到别的 app 又回来:会重新问数据库
    if (i % 2) await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  }
  await expect(number).toHaveText('6')
  await expect.poll(() => inserts(log, 'miss_you').length).toBe(6)
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await page.waitForTimeout(500)
  await expect(number).toHaveText('6')
  const seen = await page.evaluate(() => window.__seen)
  expect(seen).toEqual([...seen].sort((a, b) => a - b))
  expect(errors).toEqual([])
})

test('大日子:周年那天天数旁边盖印章,数字从 0 跳到真的天数;平常日子没有', async ({ page }) => {
  const errors = collectErrors(page)
  const t = new Date()
  const pad = (n) => String(n).padStart(2, '0')
  const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
  const twoYearsAgo = `${t.getFullYear() - 2}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`
  await mockSupabase(page, { anniversaries: [{ id: 'a', title: '在一起', date: twoYearsAgo, is_main: true }] })
  await page.goto('/')
  const seal = page.locator('.home-celebrate-seal')
  await expect(seal).toContainText('2')
  await expect(seal).toContainText('周年')
  await expect(seal).toHaveClass(/is-stamping/)
  // 跳完是真的天数
  const days = Math.round((new Date(ymd(t)) - new Date(twoYearsAgo)) / 86400000) + 1
  await expect(page.locator('.home-days-number')).toHaveText(days.toLocaleString('en-US'))
  // 同一天再打开:印章还在,但不再播动画
  await page.waitForTimeout(1500)
  await page.reload()
  await expect(seal).toBeVisible()
  await expect(seal).not.toHaveClass(/is-stamping/)
  expect(errors).toEqual([])
})

test('第 100 天也盖印章;第 99 天没有', async ({ page }) => {
  const back = (n) => {
    const d = new Date()
    d.setDate(d.getDate() - n)
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  }
  const tables = { anniversaries: [{ id: 'a', title: '在一起', date: back(99), is_main: true }] }
  await mockSupabase(page, tables)
  await page.goto('/')
  await expect(page.locator('.home-celebrate-seal')).toContainText('100')
  tables.anniversaries[0].date = back(98)
  await page.reload()
  await expect(page.locator('.home-days-number')).toHaveText('99')
  await expect(page.locator('.home-celebrate-seal')).toHaveCount(0)
})
