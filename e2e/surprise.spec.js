// 惊喜:我在设置里准备,到了那天 ta 一打开首页就全屏跳出来
import { test, expect } from '@playwright/test'
import { HER, ME, PHOTO, collectErrors, dayStr, inserts, mockSupabase, updates } from './mock.js'

test('准备惊喜:选日子、写话、放照片,封起来;列表里看得到', async ({ page }) => {
  const errors = collectErrors(page)
  const log = await mockSupabase(page, { surprises: [] }, { defaults: { surprises: { from_user: ME } } })
  await page.goto('/')
  await page.locator('.tab-bar-item', { hasText: '更多' }).click()
  await page.getByRole('button', { name: '我的资料与设置' }).click()
  await page.getByRole('button', { name: '打开' }).click()
  const sheet = page.getByRole('dialog', { name: '准备惊喜' })
  await expect(sheet).toBeVisible()
  await sheet.getByLabel('哪一天给小美看').fill('2099-11-26')
  await sheet.getByLabel('想对小美说的话').fill('第一百天快乐')
  await sheet.locator('input[type=file]').setInputFiles(PHOTO)
  await expect(sheet.locator('.surprise-photo-pick img')).toBeVisible()
  await sheet.getByRole('button', { name: '封起来' }).click()
  await expect.poll(() => inserts(log, 'surprises')[0]).toMatchObject({ to_user: HER, show_on: '2099-11-26', message: '第一百天快乐' })
  expect(inserts(log, 'surprises')[0].photo_path).toMatch(new RegExp(`^${ME}/`))
  expect(log.some((l) => l[0] === 'storage' && l[2].includes('/surprises/'))).toBe(true)
  await expect(sheet.locator('.surprise-item')).toContainText('2099 年 11 月 26 日')
  expect(errors).toEqual([])
})

test('ta 那天打开首页:先全屏看到惊喜,按"收到了"才进首页,而且记下看过了', async ({ page }) => {
  const errors = collectErrors(page)
  const log = await mockSupabase(
    page,
    { surprises: [{ id: 's1', from_user: ME, to_user: HER, show_on: dayStr(), message: '第一百天快乐\n以后也要一起', photo_path: `${ME}/a.jpg`, seen_at: null }] },
    { as: HER },
  )
  await page.goto('/')
  const surprise = page.getByRole('dialog', { name: '凯给你的惊喜' })
  await expect(surprise).toBeVisible()
  await expect(surprise.locator('.surprise-message')).toHaveText('第一百天快乐\n以后也要一起')
  await expect(surprise.locator('.surprise-photo img')).toBeVisible()
  await expect(surprise).toContainText('— 凯')
  await surprise.getByRole('button', { name: '收到了' }).click()
  await expect(surprise).toHaveCount(0)
  await expect.poll(() => log.find((l) => l[0] === 'rpc' && l[1] === 'mark_surprise_seen')?.[2]).toEqual({ p_id: 's1' })
  await expect(page.locator('.home-miss')).toBeVisible()
  expect(errors).toEqual([])
})

test('还没运行 surprises.sql:首页照常,没有惊喜', async ({ page }) => {
  const errors = collectErrors(page)
  await mockSupabase(page, {}, { missing: ['surprises'] })
  await page.goto('/')
  await expect(page.locator('.home-miss')).toBeVisible()
  await expect(page.locator('.surprise')).toHaveCount(0)
  expect(errors).toEqual([])
})

test('第 100 天:看完惊喜接着看"前 100 天"回顾,回到首页才盖印章', async ({ page }) => {
  const errors = collectErrors(page)
  const d = new Date()
  d.setDate(d.getDate() - 99)
  const start = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  const firstNoteAt = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 21, 0).toISOString()
  const tables = {
    anniversaries: [{ id: 'a', title: '在一起', date: start, is_main: true }],
    notes: [{ id: 'n1', content: '今天很开心', added_by: ME, created_at: firstNoteAt }],
    surprises: [{ id: 's1', from_user: ME, to_user: HER, show_on: dayStr(), message: '第一百天快乐', photo_path: null, seen_at: null }],
  }
  // 像真的数据库:记"看过了"
  await mockSupabase(page, tables, {
    as: HER,
    rpc: { mark_surprise_seen: ({ p_id }) => tables.surprises.filter((s) => s.id === p_id).forEach((s) => (s.seen_at = new Date().toISOString())) },
  })
  await page.goto('/')
  await page.getByRole('button', { name: '收到了' }).click()
  await expect(page).toHaveURL(/\/recap\?days=100$/)
  await expect(page.locator('.top-nav')).toContainText('前 100 天')
  await expect(page.locator('.recap-slide').first()).toContainText('我们的前 100 天')
  await expect(page.locator('.recap-slide.is-quote')).toContainText('今天很开心')
  await expect(page.locator('.recap-slide').last()).toContainText('以后的每一天')
  await page.locator('.top-nav-back').click()
  await expect(page.locator('.home-celebrate-seal')).toHaveClass(/is-stamping/)
  await expect(page.locator('.home-celebrate-seal')).toContainText('100')
  // 首页还有回顾的入口,这个星期都在
  await expect(page.getByRole('link', { name: /我们的前 100 天/ })).toBeVisible()
  expect(errors).toEqual([])
})

test('回顾像 Wrapped:自动下一页、点右边下一页 / 左边上一页、按住暂停、数字从 0 数上去', async ({ page }) => {
  const errors = collectErrors(page)
  const d = new Date()
  d.setDate(d.getDate() - 99)
  const start = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  const at = (n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, 13).toISOString()
  await mockSupabase(page, {
    anniversaries: [{ id: 'a', title: '在一起', date: start, is_main: true }],
    miss_you: [...Array(300)].map((_, i) => ({ id: `m${i}`, from_user: i % 2 ? ME : HER, created_at: at(i % 90) })),
    notes: [{ id: 'n', content: 'hi', added_by: ME, created_at: at(1) }],
  })
  await page.goto('/recap?days=100')
  const slides = page.locator('.recap-slide')
  const on = page.locator('.recap-progress-fill.is-on')
  await expect(slides.first()).toHaveClass(/is-in/)
  await expect(page.locator('.recap-progress-bar')).toHaveCount(await slides.count())

  // 点右边:下一页(第一张小纸条)
  const box = await page.locator('.recap-track').boundingBox()
  await page.mouse.click(box.x + box.width * 0.8, box.y + 200)
  await expect(slides.nth(1)).toHaveClass(/is-in/)
  // 再下一页:想你。记下数字的每一次变化:要从比 300 小的数开始数,最后停在 300
  await page.evaluate(() => {
    window.__counts = []
    const el = document.querySelectorAll('.recap-slide')[2].querySelector('.recap-big span')
    new MutationObserver(() => window.__counts.push(Number(el.textContent))).observe(el, { childList: true, characterData: true, subtree: true })
  })
  await page.mouse.click(box.x + box.width * 0.8, box.y + 200)
  await expect(slides.nth(2)).toHaveClass(/is-in/)
  const big = slides.nth(2).locator('.recap-big span').first()
  await expect(big).toHaveText('300')
  // 一开始就写着 300(还没开始数),所以要等"真的数完、停在 300"再看记录;不然机器忙的时候会太早去看
  await expect.poll(() => page.evaluate(() => window.__counts.length > 1 && window.__counts.at(-1))).toBe(300)
  const counts = await page.evaluate(() => window.__counts)
  expect(Math.min(...counts)).toBeLessThan(300)
  expect(counts.at(-1)).toBe(300)
  // 只数一次:一路往上,不会数到一半又从 0 重来
  expect(counts).toEqual([...counts].sort((a, b) => a - b))
  // 点左边:回上一页
  await page.mouse.click(box.x + box.width * 0.1, box.y + 200)
  await expect(slides.nth(1)).toHaveClass(/is-in/)

  // 按住:暂停
  await page.mouse.move(box.x + box.width / 2, box.y + 200)
  await page.mouse.down()
  await expect(on).toHaveClass(/is-paused/)
  await page.waitForTimeout(5500)
  await expect(slides.nth(1)).toHaveClass(/is-in/) // 按住 5 秒多也没跳
  await page.mouse.up()
  await expect(on).not.toHaveClass(/is-paused/)
  // 不动它:5 秒后自己跳下一页
  await expect(slides.nth(2)).toHaveClass(/is-in/, { timeout: 7000 })
  expect(errors).toEqual([])
})

test('改已经准备好的惊喜:点进去补一封长信,保存修改', async ({ page }) => {
  const errors = collectErrors(page)
  const log = await mockSupabase(page, {
    surprises: [{ id: 's1', from_user: ME, to_user: HER, show_on: '2099-11-26', message: '第一百天快乐', photo_path: null, letter: null, seen_at: null }],
  })
  await page.goto('/')
  await page.locator('.tab-bar-item', { hasText: '更多' }).click()
  await page.getByRole('button', { name: '我的资料与设置' }).click()
  await page.getByRole('button', { name: '打开' }).click()
  const sheet = page.getByRole('dialog', { name: '准备惊喜' })
  await sheet.locator('.surprise-item').click()
  await expect(sheet.getByLabel('想对小美说的话')).toHaveValue('第一百天快乐')
  await sheet.getByLabel(/长信/).fill('亲爱的:\n这是一封很长的信')
  await sheet.getByRole('button', { name: '保存修改' }).click()
  await expect.poll(() => updates(log, 'surprises')[0]?.[2]).toMatchObject({ show_on: '2099-11-26', message: '第一百天快乐', letter: '亲爱的:\n这是一封很长的信' })
  expect(inserts(log, 'surprises')).toHaveLength(0) // 是改,不是新增
  expect(errors).toEqual([])
})

test('第 100 天:回顾最后一页是长信(∞ 后面),很长也可以在那一页里滑着读', async ({ page }) => {
  const errors = collectErrors(page)
  const d = new Date()
  d.setDate(d.getDate() - 99)
  const start = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  const long = Array.from({ length: 60 }, (_, i) => `第 ${i + 1} 行:谢谢你一直在我身边。`).join('\n')
  await mockSupabase(
    page,
    {
      anniversaries: [{ id: 'a', title: '在一起', date: start, is_main: true }],
      surprises: [{ id: 's1', from_user: ME, to_user: HER, show_on: dayStr(), message: '短短的话', photo_path: null, letter: long, seen_at: 'x' }],
    },
    { as: HER },
  )
  await page.goto('/recap?days=100')
  const last = page.locator('.recap-slide').last()
  await expect(last).toHaveClass(/is-letter/)
  await expect(last.locator('.recap-letter-body')).toContainText('第 60 行')
  await expect(last.locator('.recap-letter-from')).toHaveText('— 凯')
  // 信很长:这一页不会被撑高,信在里面滑
  const [slideH, firstH] = await page.evaluate(() => [...document.querySelectorAll('.recap-slide')].map((s) => s.getBoundingClientRect().height).filter((_, i, a) => i === a.length - 1 || i === 0))
  expect(Math.abs(slideH - firstH)).toBeLessThan(2)
  expect(await last.locator('.recap-letter').evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true)
  expect(errors).toEqual([])
})
