// 首页:想你、更多面板、精简的最上面、早晚换顺序
import { test, expect } from '@playwright/test'
import { HER, ME, collectErrors, inserts, minutesAgo, mockSupabase } from './mock.js'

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

test('首页最上面精简:天数一行 + 下一个日子;大日子才变回大数字和印章;没有「需要」', async ({ page }) => {
  const errors = collectErrors(page)
  const back = (n) => {
    const d = new Date()
    d.setDate(d.getDate() - n)
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  }
  const tables = { anniversaries: [{ id: 'a', title: '在一起', date: back(101), is_main: true }, { id: 'b', title: '小美生日', date: '2004-12-21', is_main: false }] }
  await mockSupabase(page, tables)
  await page.goto('/')
  await expect(page.locator('.home-hero')).toHaveClass(/is-compact/)
  await expect(page.locator('.home-days-number')).toHaveText('102')
  await expect(page.locator('.home-hero .home-next')).toBeVisible()
  await expect(page.locator('.home-celebrate-seal')).toHaveCount(0)
  await expect(page.getByRole('button', { name: '需要' })).toHaveCount(0)
  // 想你:数字写在手绘的心里
  await expect(page.locator('.home-miss-mine .home-miss-heart-outline')).toBeVisible()

  tables.anniversaries[0].date = back(99) // 今天是第 100 天
  await page.reload()
  await expect(page.locator('.home-hero')).not.toHaveClass(/is-compact/)
  await expect(page.locator('.home-celebrate-seal')).toBeVisible()
  expect(errors).toEqual([])
})

for (const [hour, first] of [
  [9, '今日一问'],
  [21, '今天发生了'],
]) {
  test(`首页 ${hour} 点:${first}排在比较前面`, async ({ page }) => {
    const at = new Date()
    at.setHours(hour, 0, 0, 0)
    await page.clock.setFixedTime(at)
    await mockSupabase(
      page,
      { miss_you: [{ id: 'x', from_user: HER, created_at: at.toISOString() }] },
      { rpc: { pick_daily_question: () => ({ text: '最想去哪里旅行?' }), answer_status: () => [] } },
    )
    await page.goto('/')
    await expect(page.locator('.home-question')).toBeVisible()
    await expect(page.locator('.today-feed, .home-card', { hasText: '今天发生了' }).first()).toBeVisible()
    const titles = await page.locator('.home-card-title').allTextContents()
    const order = titles.map((t) => t.trim()).filter((t) => t === '今日一问' || t === '今天发生了')
    expect(order[0]).toBe(first)
  })
}

test('更多:最上面四张大卡片写着现在的状态,有事要做的变粉色;下面三组一排排', async ({ page }) => {
  const errors = collectErrors(page)
  const day = (n) => {
    const d = new Date()
    d.setDate(d.getDate() - n)
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  }
  await mockSupabase(
    page,
    {
      anniversaries: [{ id: 'a', title: '在一起', date: day(101), is_main: true }, { id: 'b', title: '小美生日', date: `2004-${day(-3).slice(5)}`, is_main: false }],
      letters: [{ id: 'L', from_user: HER, to_user: ME, body: '…', open_on: day(0), opened_at: null, created_at: new Date().toISOString() }],
      periods: [{ id: 'p', user_id: ME, start_on: day(1), end_on: null }],
    },
    { rpc: { pick_daily_question: () => ({ text: '题目' }), answer_status: () => [{ user_id: HER }] } },
  )
  await page.goto('/')
  await page.locator('.tab-bar-item', { hasText: '更多' }).click()
  const card = (name) => page.locator('.more-featured-card', { hasText: name })
  await expect(card('每日一问')).toContainText('小美答好了,等你')
  await expect(card('每日一问')).toHaveClass(/is-hot/)
  await expect(card('纪念日')).toContainText('小美生日 · 3 天')
  await expect(card('时光胶囊')).toContainText('1 封可以打开了')
  await expect(card('经期')).toContainText('经期第 2 天')
  await expect(page.locator('.more-panel-title')).toHaveText(['我们俩', '生活', '看看'])
  await expect(page.locator('.more-shelf').first().locator('.more-panel-item')).toHaveCount(6)
  await card('时光胶囊').click()
  await expect(page).toHaveURL(/\/letters$/)
  expect(errors).toEqual([])
})

test('换页回到最上面:在小纸条滑到最下面,回首页是从顶端开始', async ({ page }) => {
  const notes = Array.from({ length: 40 }, (_, i) => ({ id: 'n' + i, content: '纸条 ' + i, added_by: i % 2 ? ME : HER, created_at: new Date(Date.now() - i * 60000).toISOString() }))
  await mockSupabase(page, { notes })
  await page.goto('/notes')
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(200)
  await page.locator('.tab-bar').getByText('首页', { exact: true }).click()
  await expect(page).toHaveURL(/\/$/)
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0)
  await expect(page.locator('.tab-bar')).toBeVisible()
})
