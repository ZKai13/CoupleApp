// 行程:两个人并排、都有空的时间;自己加 / 改 / 删;接上 Google、iCloud
import { test, expect } from '@playwright/test'
import { HER, ME, collectErrors, dayStr, daysAgo, inserts, mockSupabase, updates } from './mock.js'

const today = dayStr()
const event = (id, who, title, start, end, more = {}) => ({ id, user_id: who, title, day: today, start_time: `${start}:00`, end_time: `${end}:00`, weekly: false, until: null, skip_days: [], ...more })

test('两个人并排,中间标出都有空;对方的只能看', async ({ page }) => {
  const errors = collectErrors(page)
  await mockSupabase(page, { schedule_events: [event('a', ME, 'Data Structures', '10:00', '12:00'), event('b', HER, 'Marketing', '14:00', '16:00')] })
  await page.goto('/schedule')
  await expect(page.locator('.sch-col.is-me')).toContainText('Data Structures')
  await expect(page.locator('.sch-col.is-her')).toContainText('Marketing')
  await expect(page.locator('.sch-gap')).toHaveText('都有空 2 小时')

  await page.locator('.sch-block', { hasText: 'Marketing' }).click()
  await expect(page.getByRole('dialog')).toContainText('14:00 – 16:00')
  await expect(page.getByRole('button', { name: '保存' })).toHaveCount(0)
  expect(errors).toEqual([])
})

test('加一件每星期的;改时间;只删这一次', async ({ page }) => {
  const errors = collectErrors(page)
  const tables = { schedule_events: [] }
  const log = await mockSupabase(page, tables, { defaults: { schedule_events: { user_id: ME, until: null, skip_days: [] } } })
  await page.goto('/schedule')
  await expect(page.getByText('今天都没有行程')).toBeVisible()
  await page.getByRole('button', { name: '加行程' }).click()
  await page.getByLabel('名字').fill('Tutorial')
  await page.getByLabel('结束').fill('09:00')
  await expect(page.getByText('结束要比开始晚')).toBeVisible()
  await expect(page.getByRole('button', { name: '加进去' })).toBeDisabled()
  await page.getByLabel('结束').fill('12:30')
  await page.getByRole('switch', { name: '每个星期都有' }).click()
  await page.getByRole('button', { name: '加进去' }).click()
  await expect.poll(() => inserts(log, 'schedule_events')[0]).toEqual({ title: 'Tutorial', day: today, start_time: '10:00', end_time: '12:30', weekly: true })

  // 下个星期同一天也有
  const block = page.locator('.sch-block', { hasText: 'Tutorial' })
  await expect(block).toBeVisible()
  await page.getByRole('button', { name: '下个星期' }).click()
  await expect(block).toBeVisible()

  await block.click()
  await page.getByLabel('开始', { exact: true }).fill('11:00')
  await page.getByRole('button', { name: '保存' }).click()
  await expect(block).toContainText('11:00 – 12:30')

  // 只删下个星期这一次:今天的还在
  await block.click()
  await page.getByRole('button', { name: /只删/ }).click()
  await page.getByRole('button', { name: '再点一次,确定删除' }).click()
  await expect(block).toHaveCount(0)
  expect(updates(log, 'schedule_events').at(-1)[2]).toEqual({ skip_days: [dayStr(daysAgo(-7))] })
  await page.getByRole('button', { name: '今天', exact: true }).click()
  await expect(block).toBeVisible()

  // 从今天起都删掉 = 整件删掉
  await block.click()
  await page.getByRole('button', { name: /起都删掉/ }).click()
  await page.getByRole('button', { name: '再点一次,确定删除' }).click()
  await expect(page.getByText('今天都没有行程')).toBeVisible()
  expect(tables.schedule_events).toHaveLength(0)
  expect(errors).toEqual([])
})

test('一次接好几个日历:没接到的留着;可以改对方看得到什么、单独断开', async ({ page }) => {
  const errors = collectErrors(page)
  const tables = { schedule_events: [], linked_calendars: [] }
  const at = (h) => new Date(new Date().setHours(h, 0, 0, 0)).toISOString()
  const log = await mockSupabase(page, tables, {
    functions: {
      'calendar-sync': (body) => {
        if (body.action === 'sync') return { ok: true, updated: false }
        return {
          results: body.urls.map((url) => {
            if (!url.includes('google.com')) return { error: '不是日历网址' }
            const name = url.split('/').at(-1)
            tables.linked_calendars.push({ id: name, user_id: ME, source: 'google', name, show_details: body.show_details, checked_at: at(0), error: null })
            return { ok: true }
          }),
        }
      },
    },
    rpc: { linked_events_between: () => tables.linked_calendars.map((c, i) => ({ id: `${c.id}/1`, user_id: ME, source: c.source, title: `${c.name} 的课`, starts_at: at(12 + i), ends_at: at(13 + i), first_day: null, last_day: null, busy: true })) },
  })
  await page.goto('/schedule')
  await page.getByRole('button', { name: '接上别的日历' }).click()
  await page.getByRole('button', { name: '接 Google Calendar' }).click()
  await page.getByLabel('日历网址').fill('https://calendar.google.com/Classes\nhttps://example.com\n\nhttps://calendar.google.com/Gym\nhttps://calendar.google.com/Gym')
  await page.getByRole('button', { name: '接上 3 个' }).click()
  await expect(page.getByRole('alert')).toContainText('第 2 个:不是日历网址')
  await expect(page.getByLabel('日历网址')).toHaveValue('https://example.com')
  expect(log.filter((l) => l[0] === 'function' && l[2].action === 'connect')).toHaveLength(1)
  await page.getByRole('button', { name: '关闭' }).first().click()
  await expect(page.locator('.sch-col.is-me')).toContainText('Classes 的课')
  await expect(page.locator('.sch-col.is-me')).toContainText('Gym 的课')

  await page.getByRole('button', { name: '接上别的日历' }).click()
  await page.getByRole('button', { name: /Gym/ }).last().click()
  await page.getByRole('radio', { name: '只看忙不忙' }).click()
  await expect.poll(() => tables.linked_calendars.map((c) => c.show_details)).toEqual([true, false])
  await page.getByRole('button', { name: '断开' }).click()
  await page.getByRole('button', { name: '再点一次,确定断开' }).click()
  await expect.poll(() => tables.linked_calendars.map((c) => c.name)).toEqual(['Classes'])
  await expect(page.locator('.sch-block')).toHaveCount(1)
  expect(errors).toEqual([])
})

test('首页:每个人现在在做什么、下一件;下课了自己换;没有行程就不显示', async ({ page }) => {
  const errors = collectErrors(page)
  await page.clock.install({ time: new Date(`${today}T11:58:00`) })
  await mockSupabase(page, {
    schedule_events: [event('a', ME, 'Data Structures', '10:00', '12:00'), event('c', ME, 'Tutorial', '16:00', '18:00'), event('b', HER, 'Marketing', '14:00', '16:00')],
  })
  await page.goto('/')
  const mine = page.locator('.status-next.is-me')
  const hers = page.locator('.status-next:not(.is-me)')
  await expect(mine).toHaveText('到 12:00Data Structures')
  await expect(hers).toHaveText('14:00Marketing')
  await page.clock.runFor(3 * 60_000)
  await expect(mine).toHaveText('16:00Tutorial')
  await page.clock.runFor(4.5 * 3600_000)
  await expect(mine).toHaveText('到 18:00Tutorial')
  await expect(hers).toHaveCount(0)
  await mine.click()
  await expect(page).toHaveURL(/\/schedule$/)
  await page.goBack()
  await page.getByRole('link', { name: '行程', exact: true }).click() // 「今天」右上角
  await expect(page).toHaveURL(/\/schedule$/)
  // 行程内容比较私人,不写进手机
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('Tutorial')
  expect(errors).toEqual([])
})
