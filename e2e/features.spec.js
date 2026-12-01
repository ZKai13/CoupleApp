// 其他功能:每天一张、一起存钱、默契测验、时光胶囊、日历、约会点子、年度回顾、心愿实现
import { test, expect } from '@playwright/test'
import { HER, ME, PHOTO, collectErrors, dayStr, daysAgo, inserts, mockSupabase, updates } from './mock.js'

test('每天一张:首页拍一张、说一句,马上看得到', async ({ page }) => {
  const errors = collectErrors(page)
  const tables = { daily_photos: [{ id: 'p1', user_id: HER, day: dayStr(), path: `${HER}/a.jpg`, caption: '在图书馆', created_at: new Date().toISOString() }] }
  const log = await mockSupabase(page, tables)
  await page.goto('/')
  // "今天"卡片里自己那一格的照片框(按下去会开相机/相册)
  await expect(page.getByRole('button', { name: '拍今天的一张' })).toBeVisible()
  await page.locator('.status-person.is-me input[type=file]').setInputFiles(PHOTO)
  await page.locator('.daily-caption').fill('午餐')
  await page.getByRole('button', { name: '发出去' }).click()
  await expect.poll(() => inserts(log, 'daily_photos')[0]).toMatchObject({ user_id: ME, day: dayStr(), caption: '午餐' })
  expect(log.some((l) => l[0] === 'storage' && l[2].includes('/daily/'))).toBe(true)
  await expect(page.getByRole('button', { name: '看凯今天的一张' })).toBeVisible()
  await expect(page.getByRole('button', { name: '看小美今天的一张' })).toBeVisible()
  expect(errors).toEqual([])
})

test('每天一张像限时动态:首页只有头像和一圈,按下去才全屏看,看过圈变灰;5 秒自动关', async ({ page }) => {
  const errors = collectErrors(page)
  const tables = { daily_photos: [{ id: 'p1', user_id: HER, day: dayStr(), path: `${HER}/a.jpg`, caption: '在图书馆', created_at: new Date().toISOString() }] }
  await mockSupabase(page, tables)
  await page.goto('/')
  const herRing = page.getByRole('button', { name: '看小美今天的一张' })
  await expect(herRing).toHaveClass(/is-new/)
  await expect(page.locator('.status-card img, .home-card .story-img')).toHaveCount(0) // 首页上看不到照片本身

  await herRing.click()
  const story = page.getByRole('dialog', { name: '小美今天的一张' })
  await expect(story).toBeVisible()
  await expect(story.locator('.story-caption')).toHaveText('在图书馆')
  await expect(story.locator('.story-img')).toBeVisible()
  await story.click({ position: { x: 200, y: 400 } }) // 点一下关掉
  await expect(story).toHaveCount(0)
  await expect(herRing).toHaveClass(/is-seen/)

  // 重新整理:还是记得看过了
  await page.reload()
  await expect(page.getByRole('button', { name: '看小美今天的一张' })).toHaveClass(/is-seen/)
  // 不动它:5 秒后自己关
  await page.getByRole('button', { name: '看小美今天的一张' }).click()
  await expect(page.getByRole('dialog', { name: '小美今天的一张' })).toBeVisible()
  await expect(page.getByRole('dialog', { name: '小美今天的一张' })).toHaveCount(0, { timeout: 8000 })
  expect(errors).toEqual([])
})

test('一起存钱:存到满会盖章、移到"存满了";新的目标', async ({ page }) => {
  const errors = collectErrors(page)
  const tables = {
    saving_goals: [{ id: 'g1', title: '新年礼物', target_cents: 50000, created_by: HER, done_at: null, created_at: daysAgo(3).toISOString() }],
    saving_deposits: [{ id: 'd1', goal_id: 'g1', user_id: HER, amount_cents: 40000, created_at: daysAgo(2).toISOString() }],
  }
  const log = await mockSupabase(page, tables, { defaults: { saving_deposits: { user_id: ME }, saving_goals: { created_by: ME } } })
  await page.goto('/savings')
  await page.locator('.savings-card', { hasText: '新年礼物' }).getByRole('button', { name: '存一笔' }).click()
  await page.getByLabel('金额').fill('10000')
  await page.locator('.savings-form .sheet-primary').click()
  await expect(page.locator('.savings-seal')).toBeVisible()
  await expect(page.locator('.savings-section')).toHaveText('存满了')
  expect(updates(log, 'saving_goals')[0][2].done_at).toBeTruthy()

  await page.getByRole('button', { name: '新的存钱目标' }).click()
  await page.getByPlaceholder(/存来做什么/).fill('买相机')
  await page.getByLabel('目标金额').fill('250000')
  await page.locator('.savings-form .sheet-primary').click()
  await expect.poll(() => inserts(log, 'saving_goals')[0]).toEqual({ title: '买相机', target_cents: 250000 })
  expect(errors).toEqual([])
})

test('默契测验:答完 10 步交出去,对方早答好了就马上揭晓', async ({ page }) => {
  const errors = collectErrors(page)
  const tables = {
    quiz_rounds: [{ id: 'r1', questions: [1, 2, 3, 4, 5], created_by: HER, created_at: new Date().toISOString() }],
    quiz_answers: [{ round_id: 'r1', user_id: HER, mine: [0, 1, 2, 3, 0], guess: [1, 1, 1, 1, 1] }],
  }
  const log = await mockSupabase(page, tables, {
    defaults: { quiz_answers: { user_id: ME } },
    rpc: { quiz_status: () => tables.quiz_answers.map((a) => ({ round_id: a.round_id, user_id: a.user_id })) },
  })
  await page.goto('/quiz')
  await expect(page.locator('.quiz-now-text')).toContainText('轮到你')
  await page.getByRole('button', { name: '开始答' }).click()
  for (let step = 0; step < 10; step++) {
    await page.locator('.quiz-option').first().click()
    await page.waitForTimeout(220)
  }
  await expect(page.locator('.quiz-score')).toBeVisible()
  expect(inserts(log, 'quiz_answers')[0]).toEqual({ round_id: 'r1', mine: [0, 0, 0, 0, 0], guess: [0, 0, 0, 0, 0] })
  await expect(page.locator('.quiz-reveal-item')).toHaveCount(5)
  expect(errors).toEqual([])
})

test('时光胶囊:到日子的信可以打开(只算第一次),还没到的只有信封;写一封新的', async ({ page }) => {
  const errors = collectErrors(page)
  const tables = {
    letters: [{ id: 'L1', from_user: HER, to_user: ME, body: '谢谢你一直陪着我', open_on: dayStr(), opened_at: null, created_at: daysAgo(100).toISOString() }],
    anniversaries: [{ id: 'a', title: '在一起', date: '2025-06-01', is_main: true }],
  }
  const log = await mockSupabase(page, tables, {
    defaults: { letters: { from_user: ME } },
    rpc: { sealed_letters: () => [{ id: 'S1', from_user: HER, open_on: '2099-12-25', created_at: new Date().toISOString() }] },
  })
  await page.goto('/')
  await page.locator('.letter-notice').click()
  await expect(page.locator('.letters-row.is-sealed')).toContainText('才能打开')
  await page.locator('.letters-row.is-ready').click()
  await expect(page.locator('.letter-body')).toHaveText('谢谢你一直陪着我')
  expect(updates(log, 'letters')).toHaveLength(1)
  await page.locator('.sheet-close').click()

  await page.getByRole('button', { name: '写一封信' }).click()
  await page.locator('.letters-textarea').fill('明年一起去日本')
  await page.getByRole('button', { name: '下个纪念日' }).click()
  await page.getByRole('button', { name: '封起来' }).click()
  await expect.poll(() => inserts(log, 'letters')[0]).toMatchObject({ to_user: HER, body: '明年一起去日本' })
  expect(inserts(log, 'letters')[0].open_on > dayStr()).toBe(true)
  expect(errors).toEqual([])
})

test('日历:纪念日、约会、固定支出、跨天的事都排上去;加一件事', async ({ page }) => {
  const errors = collectErrors(page)
  const today = dayStr()
  const tables = {
    anniversaries: [{ id: 'b', title: '小美生日', date: `2004-${today.slice(5)}`, is_main: false }],
    recurring_expenses: [{ id: 'r', title: 'Netflix', amount_cents: 5500, day_of_month: Number(today.slice(8)) }],
    calendar_events: [{ id: 'e', title: '考试周', kind: 'exam', start_day: today, end_day: today, created_by: HER }],
  }
  const log = await mockSupabase(page, tables, { defaults: { calendar_events: { created_by: ME } } })
  await page.goto('/calendar')
  const detail = page.locator('.cal-items')
  await expect(detail).toContainText('小美生日')
  await expect(detail).toContainText('Netflix')
  await expect(detail).toContainText('考试周')
  await page.getByRole('button', { name: '加一件事' }).click()
  await page.getByPlaceholder(/期末考试周/).fill('去槟城')
  await page.locator('.cal-kind', { hasText: '旅行' }).click()
  await page.getByRole('button', { name: '加进去' }).click()
  await expect.poll(() => inserts(log, 'calendar_events')[0]).toEqual({ title: '去槟城', kind: 'trip', start_day: today, end_day: today })
  expect(errors).toEqual([])
})

test('约会点子:抽一张,"就这个"把名字和行程填进约会邀请', async ({ page }) => {
  await mockSupabase(page, { date_invites: [] })
  await page.goto('/dates')
  await page.locator('.dates-idea-entry').click()
  await page.locator('.dates-idea-kind', { hasText: '出门' }).click()
  const title = await page.locator('.dates-idea-title').textContent()
  await page.getByRole('button', { name: '就这个' }).click()
  await expect(page.locator('.sheet input').first()).toHaveValue(title)
})

test('年度回顾:有资料的那几页才出现,开头结尾一定有', async ({ page }) => {
  const errors = collectErrors(page)
  const ts = (d) => `${d}T05:00:00Z`
  const year = new Date().getFullYear()
  await mockSupabase(page, {
    anniversaries: [{ id: 'a', title: '在一起', date: `${year - 1}-06-01`, is_main: true }],
    miss_you: [...Array(12)].map((_, i) => ({ id: `m${i}`, from_user: i % 3 ? ME : HER, created_at: ts(`${year}-03-0${1 + (i % 9)}`) })),
    expenses: [{ amount_cents: 12000, category: 'food', is_private: false, spent_on: `${year}-05-01` }],
  })
  await page.goto('/recap')
  const big = page.locator('.recap-big')
  await expect(big.first()).toHaveText(String(year))
  await expect(big.last()).toHaveText(String(year + 1))
  expect(await big.allTextContents()).toEqual(expect.arrayContaining(['12次', 'RM120']))
  expect(errors).toEqual([])
})

test('小心愿:帮 ta 实现会盖"实现了"的章', async ({ page }) => {
  const tables = { wishes: [{ id: 'w1', title: '去看海边的日出', note: null, is_done: false, added_by: HER, done_by: null, done_at: null, created_at: new Date().toISOString() }], wish_comments: [] }
  const log = await mockSupabase(page, tables)
  await page.goto('/wishes')
  await page.getByRole('tab', { name: /小美/ }).click()
  await page.locator('.wishes-grant').click()
  await expect(page.locator('.wishes-stamp')).toBeVisible()
  await expect(page.locator('.wishes-stamp')).toHaveCount(0)
  expect(updates(log, 'wishes')[0][2]).toMatchObject({ is_done: true, done_by: ME })
})

test('每天一张的照片墙:拍立得一天一排,两个人并排;点一排看大图', async ({ page }) => {
  const errors = collectErrors(page)
  const today = dayStr()
  const first = `${today.slice(0, 7)}-01`
  await mockSupabase(page, {
    daily_photos: [
      { id: 'a', user_id: ME, day: first, path: `${ME}/a.jpg`, caption: '早餐', created_at: new Date().toISOString() },
      { id: 'b', user_id: HER, day: first, path: `${HER}/b.jpg`, caption: '上课', created_at: new Date().toISOString() },
      { id: 'c', user_id: HER, day: '2020-01-05', path: `${HER}/c.jpg`, created_at: new Date().toISOString() },
    ],
  })
  await page.goto('/daily')
  await expect(page.locator('.daily-pair.is-both')).toHaveCount(1)
  await expect(page.locator('.daily-pair')).toHaveCount(1) // 别的月份的照片不会混进来
  await expect(page.locator('.daily-summary')).toContainText('一起拍了 1 天')
  await page.locator('.daily-pair.is-both').click()
  const sheet = page.getByRole('dialog')
  await expect(sheet.locator('.daily-viewer-caption')).toHaveText(['早餐', '上课'])
  await expect(sheet.getByRole('button', { name: '删掉这张' })).toHaveCount(1) // 只能删自己的
  await sheet.locator('.sheet-close').click()
  await page.getByRole('button', { name: '上个月' }).click()
  await expect(page.locator('.daily-pair')).toHaveCount(0)
  await expect(page.locator('.daily-wall-empty')).toBeVisible()
  await expect(page.getByRole('button', { name: '下个月' })).toBeEnabled()
  expect(errors).toEqual([])
})

test('一起吃一起看:标"吃过了"→ 记成回忆 → 回忆页的新建面板已经填好名字和标签', async ({ page }) => {
  const errors = collectErrors(page)
  await mockSupabase(page, {
    wishlist_items: [{ id: 'w', name: '老街炒粿条', category: 'food', price_range: '20-40', location: '怡保老街', photo_url: null, is_done: false, added_by: ME, created_at: new Date().toISOString() }],
    memories: [],
  })
  await page.goto('/wishlist')
  await page.getByRole('button', { name: '标记吃过了' }).click()
  await page.getByRole('button', { name: '记成回忆' }).click()
  await expect(page).toHaveURL(/\/memories$/)
  await expect(page.getByRole('dialog')).toBeVisible()
  await expect(page.getByRole('dialog').getByRole('textbox').first()).toHaveValue('老街炒粿条')
  expect(errors).toEqual([])
})
