// 小纸条:已读、"正在写…"、长按菜单(回应、回复、收藏、加进清单、复制、删除)、照片、链接、往上滑载旧的
import { test, expect } from '@playwright/test'
import { HER, ME, PHOTO, collectErrors, dayStr, inserts, minutesAgo, mockSupabase } from './mock.js'

const API = 'http://localhost:54321'
const note = (id, added_by, content, minutes, more = {}) => ({ id, added_by, content, created_at: minutesAgo(minutes), ...more })
const bubble = (page, text) => page.locator('.notes-list .note-bubble', { hasText: text })
const atBottom = (page) => page.evaluate(() => window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2)

// 手指按住 0.6 秒
async function hold(page, target) {
  await target.scrollIntoViewIfNeeded()
  const box = await target.boundingBox()
  await page.mouse.move(box.x + 10, box.y + 10)
  await page.mouse.down()
  await page.waitForTimeout(600)
  await page.mouse.up()
  await expect(page.getByRole('menu')).toBeVisible()
}
const choose = (page, name) => page.getByRole('menuitem', { name, exact: true }).click()

test('已读只在对方看过的最后一张;长按送回应、换一种、收回;打字会告诉对方', async ({ page }) => {
  const errors = collectErrors(page)
  const tables = {
    notes: [note('n3', ME, '还没看到这张', 1), note('n2', ME, '晚上吃什么', 10), note('n1', HER, '想你', 20)],
    note_hearts: [],
  }
  const log = await mockSupabase(page, tables, { rpc: { partner_seen_at: () => minutesAgo(5) } })
  await page.goto('/notes')

  const read = page.locator('.note-read')
  await expect(read).toHaveCount(1)
  await expect(page.locator('.note-row', { has: read })).toContainText('晚上吃什么')

  const hers = bubble(page, '想你')
  await hold(page, hers)
  await page.getByRole('button', { name: '爱心' }).click()
  await expect(hers.getByRole('img', { name: '爱心' })).toBeVisible()
  await expect.poll(() => inserts(log, 'note_hearts')).toEqual([{ note_id: 'n1', user_id: ME, kind: 'heart' }])
  await expect(page.locator('.note-menu')).toHaveCount(0)

  await hold(page, hers)
  await page.getByRole('button', { name: '抱抱' }).click()
  await expect(hers.getByRole('img', { name: '抱抱' })).toBeVisible()
  expect(tables.note_hearts).toHaveLength(1) // 换一种,不是多一个

  await hold(page, hers)
  await page.getByRole('button', { name: '抱抱' }).click()
  await expect(hers.locator('.note-reaction')).toHaveCount(0)
  expect(log.some((l) => l[0] === 'delete' && l[1] === 'note_hearts')).toBe(true)

  // 点一下(不是长按)没有菜单;自己的纸条没有回应那一排;按空白处关掉
  await hers.click()
  await expect(page.locator('.note-menu')).toHaveCount(0)
  await hold(page, bubble(page, '晚上吃什么'))
  await expect(page.locator('.note-menu-bar')).toHaveCount(0)
  await page.mouse.click(5, 800)
  await expect(page.locator('.note-menu')).toHaveCount(0)

  await page.getByLabel('小纸条内容').pressSequentially('今')
  await expect.poll(() => log.some((l) => l[1]?.includes?.('broadcast') && JSON.stringify(l[2]).includes('typing'))).toBe(true)
  expect(errors).toEqual([])
})

test('还没运行 SQL:没有已读、回应、收藏,纸条照常', async ({ page }) => {
  const errors = collectErrors(page)
  const log = await mockSupabase(page, { notes: [note('n1', ME, '在吗', 1)] }, { missing: ['note_hearts', 'note_keeps'] })
  await page.goto('/notes')
  await expect(bubble(page, '在吗')).toBeVisible()
  await expect(page.locator('.note-read')).toHaveCount(0)
  await page.getByLabel('小纸条内容').fill('在')
  await page.getByRole('button', { name: '发送' }).click()
  await expect.poll(() => inserts(log, 'notes').map((n) => Object.keys(n).sort())).toEqual([['added_by', 'content', 'id']])
  expect(errors).toEqual([])
})

test('按发送马上出现,不用等网络;送不出去可以再送一次', async ({ page }) => {
  const tables = { notes: [note('n1', HER, '在吗', 5)] }
  await mockSupabase(page, tables)
  let mode = 'slow'
  await page.route(`${API}/rest/v1/notes*`, async (route) => {
    if (route.request().method() !== 'POST') return route.fallback()
    if (mode === 'slow') await new Promise((r) => setTimeout(r, 2000))
    if (mode === 'fail') return route.fulfill({ status: 400, headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' }, body: '{"message":"坏掉了"}' })
    return route.fallback()
  })
  await page.goto('/notes')
  await expect(bubble(page, '在吗')).toBeVisible()
  const input = page.getByLabel('小纸条内容')
  const send = page.getByRole('button', { name: '发送' })
  await input.fill('第一行\n第二行')
  expect((await input.boundingBox()).height).toBeGreaterThan(60) // 自己长高
  await send.click()
  await expect(bubble(page, '第二行')).toBeVisible({ timeout: 800 })
  await expect(input).toHaveValue('')
  await expect.poll(() => tables.notes.length, { timeout: 5000 }).toBe(2)
  await expect(bubble(page, '第二行')).toHaveCount(1)

  mode = 'fail'
  await input.fill('再见')
  await send.click()
  await expect(page.getByRole('button', { name: '没送出去,再送一次' })).toBeVisible()
  await expect(bubble(page, '再见')).toBeVisible()
  mode = 'ok'
  await page.getByRole('button', { name: '没送出去,再送一次' }).click()
  await expect.poll(() => tables.notes.filter((n) => n.content === '再见').length).toBe(1)
  await expect(page.getByRole('button', { name: '没送出去,再送一次' })).toHaveCount(0)
})

test('回复某一张:带着原本那句;引用很久以前的也看得到', async ({ page }) => {
  const errors = collectErrors(page)
  const many = Array.from({ length: 100 }, (_, i) => note(`m${i}`, HER, `纸条${i}`, 10 + i))
  const tables = { notes: [note('r', HER, '回你这张', 1, { reply_to: 'old' }), ...many, note('old', ME, '很久以前的话', 9999)] }
  const log = await mockSupabase(page, tables)
  await page.goto('/notes')
  await expect(bubble(page, '回你这张').locator('.note-quote')).toHaveText('很久以前的话')

  await hold(page, bubble(page, '回你这张'))
  await choose(page, '回复')
  await expect(page.locator('.notes-replying')).toContainText('回复 小美')
  await expect(page.getByLabel('小纸条内容')).toBeFocused()
  await page.getByLabel('小纸条内容').fill('好啊')
  await page.getByRole('button', { name: '发送' }).click()
  await expect(bubble(page, '好啊').locator('.note-quote')).toHaveText('回你这张')
  await expect(page.locator('.notes-replying')).toHaveCount(0)
  await expect.poll(() => inserts(log, 'notes').map((n) => n.reply_to)).toEqual(['r'])
  expect(errors).toEqual([])
})

test('发照片:先看得到,原图和小图都上传,文字跟着第一张;点开看大图;删掉时照片一起删', async ({ page }) => {
  const errors = collectErrors(page)
  const tables = { notes: [note('n1', HER, '在吗', 5)] }
  const log = await mockSupabase(page, tables)
  await page.goto('/notes')
  await page.getByLabel('发照片').setInputFiles([PHOTO, PHOTO])
  await expect(page.locator('.notes-picked-item')).toHaveCount(2)
  await page.getByLabel('小纸条内容').fill('午餐')
  await page.getByRole('button', { name: '发送' }).click()
  await expect(page.locator('.notes-list .note-photo img')).toHaveCount(2)
  await expect.poll(() => inserts(log, 'notes').map((n) => n.content)).toEqual(['午餐', ''])
  const paths = inserts(log, 'notes').map((n) => n.photo)
  expect(paths[0]).toMatch(new RegExp(`^${ME}/[0-9a-f-]+_\\d+x\\d+\\.jpg$`))
  const uploads = log.filter((l) => l[0] === 'storage' && l[1] === 'POST').map((l) => l[2].replace('/storage/v1/object/notes/', ''))
  expect(uploads).toEqual(paths.flatMap((p) => [p, p.replace('.jpg', '.thumb.jpg')]))

  await page.locator('.notes-list .note-photo').last().click()
  await expect(page.getByRole('dialog', { name: '大图' }).locator('img')).toBeVisible()
  await page.getByRole('button', { name: '关闭' }).click()

  await hold(page, page.locator('.notes-list .note-bubble.has-photo').last())
  await expect(page.getByRole('menuitem', { name: '复制' })).toHaveCount(0) // 没有字可以复制
  await choose(page, '删除')
  await expect(page.locator('.notes-list .note-photo')).toHaveCount(1)
  expect(log.some((l) => l[0] === 'storage' && l[1] === 'DELETE')).toBe(true)
  expect(errors).toEqual([])
})

test('链接按得开;只有链接的变成小卡片', async ({ page }) => {
  await mockSupabase(page, {
    notes: [note('a', HER, 'https://www.instagram.com/p/abc/', 2), note('b', HER, '看这个https://example.com/x好好笑', 3)],
  })
  await page.goto('/notes')
  await expect(page.locator('.note-link-card')).toHaveAttribute('href', 'https://www.instagram.com/p/abc/')
  await expect(page.locator('.note-link-card')).toContainText('instagram.com')
  const inline = bubble(page, '好好笑').locator('a')
  await expect(inline).toHaveText('https://example.com/x')
  await expect(inline).toHaveAttribute('target', '_blank')
})

test('往上滑载更早的,画面不跳;在看旧的时候来了新的,不会被拉下去', async ({ page }) => {
  const errors = collectErrors(page)
  const tables = { notes: Array.from({ length: 230 }, (_, i) => note(`m${i}`, i % 2 ? ME : HER, `纸条${i}号`, 10 + i)) }
  const log = await mockSupabase(page, tables)
  await page.goto('/notes')
  await expect(bubble(page, '纸条0号')).toBeInViewport()
  await expect(page.locator('.notes-list .note-bubble')).toHaveCount(100)

  await page.evaluate(() => window.scrollTo(0, 300))
  const seenNote = bubble(page, '纸条95号')
  await expect(page.locator('.notes-list .note-bubble')).toHaveCount(200)
  await expect(seenNote).toBeInViewport()
  await page.waitForTimeout(200)
  await page.evaluate(() => window.scrollTo(0, 0))
  await expect(page.locator('.notes-list .note-bubble')).toHaveCount(230)
  await page.waitForTimeout(200)

  // 对方发了新的(回到 app 会重新拿一次)
  const before = await page.evaluate(() => window.scrollY)
  const seenCalls = () => log.filter((l) => l[0] === 'rpc' && l[1] === 'mark_seen').length
  const calls = seenCalls()
  tables.notes.unshift(note('new', HER, '刚刚的', 0))
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  const pill = page.getByRole('button', { name: '1 张新的' })
  await expect(pill).toBeVisible()
  await expect(page.locator('.notes-list .note-bubble')).toHaveCount(231) // 旧的还在
  expect(await page.evaluate(() => window.scrollY)).toBe(before)
  expect(seenCalls()).toBe(calls) // 还没看到,不算已读
  await pill.click()
  await expect.poll(() => atBottom(page)).toBe(true)
  await expect(pill).toHaveCount(0)
  await expect.poll(seenCalls).toBe(calls + 1)
  expect(errors).toEqual([])
})

test('加进清单:名字和放哪里先猜好', async ({ page }) => {
  const errors = collectErrors(page)
  const log = await mockSupabase(page, {
    notes: [note('c', HER, '明天考试', 1), note('b', HER, '牛奶没了', 2), note('a', HER, '礼拜六想吃 PJ 那家火锅', 3)],
  })
  await page.goto('/notes')
  const open = async (text) => {
    await hold(page, bubble(page, text))
    await choose(page, '加进清单')
  }
  await open('火锅')
  await expect(page.getByLabel('名字')).toHaveValue('PJ 那家火锅')
  await page.getByRole('button', { name: '加进去' }).click()
  await expect(page.getByRole('link', { name: '加进一起吃一起看了' })).toBeVisible()
  expect(inserts(log, 'wishlist_items')).toEqual([{ name: 'PJ 那家火锅', category: 'food' }])

  await open('牛奶')
  await page.getByRole('button', { name: '加进去' }).click()
  await expect(page.getByRole('link', { name: '加进购物清单了' })).toBeVisible()
  expect(inserts(log, 'shopping_items')).toEqual([{ name: '牛奶' }])

  await open('考试')
  const tomorrow = new Date()
  tomorrow.setDate(tomorrow.getDate() + 1)
  await expect(page.getByLabel('日期')).toHaveValue(dayStr(tomorrow))
  await page.getByRole('radio', { name: '回忆' }).click()
  await page.getByRole('button', { name: '加进去' }).click()
  await expect(page).toHaveURL(/\/memories$/)
  await expect(page.locator('.sheet input').first()).toHaveValue('考试')
  expect(errors).toEqual([])
})

test('收藏:长按收进来,收藏页看得到、拿得掉', async ({ page }) => {
  const errors = collectErrors(page)
  const kept = note('a', HER, '谢谢你陪我', 3)
  const tables = { notes: [kept], note_keeps: [] }
  const log = await mockSupabase(page, tables, { defaults: { note_keeps: { note: kept } } })
  await page.goto('/notes')
  await hold(page, bubble(page, '谢谢你陪我'))
  await choose(page, '收藏')
  await expect(page.locator('.note-kept')).toBeVisible()
  await expect.poll(() => inserts(log, 'note_keeps')).toEqual([{ note_id: 'a' }])
  await page.getByRole('link', { name: '收藏' }).click()
  await expect(page.locator('.keep')).toContainText('小美，今天')
  await page.getByRole('button', { name: '取消收藏' }).click()
  await expect(page.locator('.keep')).toHaveCount(0)
  await expect(page.locator('.notes-empty')).toBeVisible()
  expect(tables.note_keeps).toEqual([])
  expect(errors).toEqual([])
})

test('最后一张纸条贴着输入栏:手指滑到底、打字时、选完照片,中间都不会空一大块', async ({ page }) => {
  await mockSupabase(page, { notes: Array.from({ length: 30 }, (_, i) => note(`m${i}`, i % 2 ? ME : HER, `纸条${i}号`, 10 + i)) })
  await page.goto('/notes')
  const last = page.locator('.notes-list .note-row').last()
  const gap = async () => {
    const [a, b] = [await last.boundingBox(), await page.locator('.notes-bottom').boundingBox()]
    return b.y - (a.y + a.height)
  }
  await expect(bubble(page, '纸条0号')).toBeInViewport()
  await page.waitForTimeout(500)
  const normal = await gap()
  expect(normal).toBeLessThan(50)

  await page.mouse.move(200, 400)
  await page.mouse.wheel(0, -500)
  await page.waitForTimeout(300)
  await page.mouse.wheel(0, 200)
  await expect(page.locator('.tab-bar')).toHaveAttribute('data-hidden', 'true') // 中间往下滑:照样收起来
  await page.mouse.wheel(0, 900)
  await expect(page.locator('.tab-bar')).toHaveAttribute('data-hidden', 'false')
  await expect.poll(gap).toBeCloseTo(normal, 0)

  await page.getByLabel('小纸条内容').focus()
  await expect(page.locator('.tab-bar')).toHaveAttribute('data-hidden', 'true')
  await page.waitForTimeout(600)
  expect(await gap()).toBeCloseTo(normal, 0)
  await page.getByLabel('小纸条内容').blur()

  await page.getByLabel('发照片').focus()
  await expect(page.locator('.tab-bar')).toHaveAttribute('data-hidden', 'false')
})
