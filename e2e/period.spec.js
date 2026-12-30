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

test('自己没有记录、对方有分享:看到「小美的经期」,只能看;今天的感觉和小提醒', async ({ page }) => {
  const errors = collectErrors(page)
  await mockSupabase(
    page,
    { periods: [], period_logs: [], period_sharing: [] },
    {
      rpc: {
        partner_period_sharing: () => [{ user_id: HER, share_status: true, share_calendar: true, share_logs: true }],
        partner_periods: () => [{ id: 'x', start_on: day(1), end_on: null }],
        partner_period_logs: () => [{ day: day(0), flow: 'heavy', symptoms: ['肚子痛'] }],
      },
    },
  )
  await page.goto('/period')
  await expect(page.getByRole('heading', { name: '小美的经期' })).toBeVisible()
  await expect(page.locator('.period-big-number')).toHaveText('2')
  await expect(page.getByText('量:多')).toBeVisible()
  await expect(page.getByText('热水袋')).toBeVisible()
  await expect(page.getByRole('button', { name: '今天来了' })).toHaveCount(0)
  expect(errors).toEqual([])
})

test('对方设置了但全部关掉:写"还没打开分享"', async ({ page }) => {
  await mockSupabase(page, { periods: [], period_logs: [], period_sharing: [] }, {
    rpc: { partner_period_sharing: () => [{ user_id: HER, share_status: false, share_calendar: false, share_logs: false, is_set: true }], partner_periods: () => [], partner_period_logs: () => [] },
  })
  await page.goto('/period')
  await expect(page.getByText('小美还没打开分享')).toBeVisible()
})

test('自己的经期页:默认全开,第一次提示对方看得到;"知道了"以后不再提示;可以关掉一个', async ({ page }) => {
  const tables = { periods: [{ id: 'p', user_id: ME, start_on: day(40), end_on: day(35) }], period_logs: [], period_sharing: [] }
  await mockSupabase(page, tables)
  await page.goto('/period')
  await expect(page.getByRole('status')).toContainText('小美现在看得到你的经期')
  await page.getByRole('button', { name: '知道了' }).click()
  await expect(page.getByText('小美现在看得到你的经期')).toHaveCount(0)
  expect(tables.period_sharing[0]).toMatchObject({ user_id: ME, share_status: true, share_calendar: true, share_logs: true })

  await page.getByRole('button', { name: '小美看得到 ›' }).click()
  await expect(page.getByRole('switch', { name: '月历' })).toHaveAttribute('aria-checked', 'true')
  await page.getByRole('switch', { name: '月历' }).click()
  await expect(page.getByRole('switch', { name: '月历' })).toHaveAttribute('aria-checked', 'false')
  expect(tables.period_sharing[0]).toMatchObject({ share_calendar: false, share_status: true })
})

test('对方没有经期记录:不会出现「凯的经期」切换', async ({ page }) => {
  await mockSupabase(page, { periods: [{ id: 'p', user_id: ME, start_on: day(40), end_on: day(35) }], period_logs: [], period_sharing: [] }, {
    rpc: { partner_period_sharing: () => [{ user_id: HER, share_status: true, share_calendar: true, share_logs: true, is_set: false }], partner_periods: () => [], partner_period_logs: () => [] },
  })
  await page.goto('/period')
  await expect(page.getByRole('button', { name: '今天来了' })).toBeVisible()
  await expect(page.getByRole('tab', { name: '小美的' })).toHaveCount(0)
})

// 假的"对方那边的资料库":帮忙记的都进 rows / days
function herSide(rows, days = [], share = {}) {
  return {
    rpc: {
      partner_period_sharing: () => [{ user_id: HER, share_status: true, share_calendar: true, share_logs: true, can_help: true, is_set: true, ...share }],
      partner_periods: () => rows,
      partner_period_logs: () => days,
      partner_save_period: ({ p_id, p_start, p_end }) => {
        const old = rows.find((r) => r.id === p_id)
        if (old) Object.assign(old, { start_on: p_start, end_on: p_end })
        else rows.push({ id: `new${rows.length}`, start_on: p_start, end_on: p_end })
        return null
      },
      partner_save_period_log: ({ p_day, p_flow, p_symptoms }) => {
        days.push({ day: p_day, flow: p_flow, symptoms: p_symptoms })
        return null
      },
      partner_delete_period: ({ p_id }) => {
        rows.splice(rows.findIndex((r) => r.id === p_id), 1)
        return null
      },
    },
  }
}

test('帮对方记:今天来了 → 量和感觉 → 结束了 → 删除;都算在对方名下,不会记到自己那边', async ({ page }) => {
  const errors = collectErrors(page)
  const rows = [{ id: 'old', start_on: day(30), end_on: day(26) }]
  const days = []
  const log = await mockSupabase(page, { periods: [], period_logs: [], period_sharing: [] }, herSide(rows, days))
  await page.goto('/period')
  await expect(page.getByRole('heading', { name: '小美的经期' })).toBeVisible()
  await page.getByRole('button', { name: '今天来了' }).click()

  const sheet = page.getByRole('dialog')
  await expect(sheet.getByRole('switch')).toHaveCount(0) // "让 ta 也知道"只有自己记才有
  await sheet.getByRole('radio', { name: /中/ }).click()
  await sheet.getByRole('button', { name: '肚子痛' }).click()
  await sheet.getByRole('button', { name: '记好了' }).click()
  await expect(page.getByText('量:中')).toBeVisible()
  expect(rows[1]).toMatchObject({ start_on: day(0), end_on: null })
  expect(days).toEqual([{ day: day(0), flow: 'medium', symptoms: ['肚子痛'] }])

  await page.getByRole('button', { name: '结束了' }).click()
  await expect.poll(() => rows[1].end_on).toBe(day(0))

  // 以前的那一次也可以改、可以删
  await page.locator('.period-history-row').last().click()
  await page.getByRole('button', { name: '删除这一次' }).click()
  await page.getByRole('button', { name: '再点一次,确定删除' }).click()
  await expect.poll(() => rows.map((r) => r.id)).toEqual(['new1'])

  expect(inserts(log, 'periods')).toEqual([])
  expect(inserts(log, 'period_logs')).toEqual([])
  expect(errors).toEqual([])
})

test('对方关掉"可以帮我记":只能看', async ({ page }) => {
  await mockSupabase(page, { periods: [], period_logs: [], period_sharing: [] }, herSide([{ id: 'x', start_on: day(1), end_on: null }], [], { can_help: false }))
  await page.goto('/period')
  await expect(page.locator('.period-big-number')).toHaveText('2')
  await expect(page.getByRole('button', { name: '结束了' })).toHaveCount(0)
  await expect(page.locator('button.period-day')).toHaveCount(0)
})

test('两个人都还没记过:可以切到对方那边,帮 ta 记第一次', async ({ page }) => {
  const rows = []
  await mockSupabase(page, { periods: [], period_logs: [], period_sharing: [] }, herSide(rows, [], { is_set: false }))
  await page.goto('/period')
  await page.getByRole('tab', { name: '小美的' }).click()
  await page.getByRole('button', { name: '今天来了' }).click()
  await expect.poll(() => rows.length).toBe(1)
  await page.getByRole('button', { name: '记好了' }).click()
  await expect(page.getByRole('heading', { name: '小美的经期' })).toBeVisible()
})

test('自己可以关掉「可以帮我记」', async ({ page }) => {
  const tables = { periods: [{ id: 'p', user_id: ME, start_on: day(40), end_on: day(35) }], period_logs: [], period_sharing: [] }
  await mockSupabase(page, tables)
  await page.goto('/period')
  await expect(page.getByRole('status')).toContainText('也可以帮你记')
  await page.getByRole('button', { name: '改一下' }).click()
  await page.getByRole('switch', { name: '可以帮我记' }).click()
  await expect.poll(() => tables.period_sharing[0]).toMatchObject({ can_help: false, share_status: true })
})
