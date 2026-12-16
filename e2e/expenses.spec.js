// 记账:垫钱、已还、拍收据、分类自动猜、固定支出、搬账本
import { test, expect } from '@playwright/test'
import { HER, ME, PHOTO, collectErrors, dayStr, inserts, mockSupabase, updates } from './mock.js'

const expense = (over) => ({
  paid_by: ME,
  title: '奶茶',
  amount_cents: 1200,
  split: 'half',
  is_private: false,
  category: 'drink',
  payment_method: 'tng',
  spent_on: dayStr(),
  created_at: new Date().toISOString(),
  fronted_cents: 0,
  ...over,
})

// 打开"记一笔",填金额和名字
async function openAdd(page, amount, title) {
  await page.getByRole('button', { name: '记一笔' }).click()
  await page.getByLabel('金额').fill(amount)
  await page.getByPlaceholder(/花在哪/).fill(title)
}

test('帮朋友垫钱:只有我们的部分算花费,朋友还欠的另外记,按已还就消失', async ({ page }) => {
  const errors = collectErrors(page)
  const log = await mockSupabase(page, { expenses: [] }, { defaults: { expenses: { paid_by: ME } } })
  await page.goto('/expenses')
  await openAdd(page, '20000', '火锅')
  await page.getByRole('switch', { name: '帮别人垫了' }).click()
  await page.getByRole('button', { name: '多一个人' }).click()
  await page.getByRole('button', { name: '多一个人' }).click() // 5 个人,我们 2 份
  await expect(page.locator('.expenses-front-input')).toHaveValue('80.00')
  await page.getByRole('button', { name: '记下来' }).click()

  await expect.poll(() => inserts(log, 'expenses').length).toBe(1)
  const row = inserts(log, 'expenses')[0]
  expect(row).toMatchObject({ title: '火锅', amount_cents: 8000, fronted_cents: 12000 })
  expect(row.id).toBeTruthy() // 手机先给好 id(没网络时补送不会重复)
  await expect(page.locator('.expenses-summary-total')).toContainText('80.00')

  await page.locator('.expenses-owed', { hasText: '朋友还欠' }).click()
  await page.locator('.expenses-owed-done').click()
  await expect.poll(() => updates(log, 'expenses').map((u) => Object.keys(u[2]))).toEqual([['fronted_repaid_at']])
  await expect(page.locator('.expenses-owed', { hasText: '朋友还欠' })).toHaveCount(0)
  expect(errors).toEqual([])
})

test('拍收据:AI 填好金额、店名、日期、分类;勾出我们点的,税按比例分', async ({ page }) => {
  const errors = collectErrors(page)
  const log = await mockSupabase(
    page,
    { expenses: [] },
    {
      functions: {
        'food-estimate': () => ({
          merchant: 'Haidilao Pavilion',
          total: 110,
          date: '2026-11-08',
          category: 'food',
          items: [
            { name: 'Beef slices', price: 40 },
            { name: 'Prawn paste', price: 30 },
            { name: 'Tea x4', price: 30 },
          ],
        }),
      },
    },
  )
  await page.goto('/expenses')
  await page.getByRole('button', { name: '记一笔' }).click()
  await page.locator('.expenses-amount-row input[type=file]').setInputFiles(PHOTO)
  await expect(page.getByLabel('金额')).toHaveValue('110.00')
  await expect(page.getByPlaceholder(/花在哪/)).toHaveValue('Haidilao Pavilion')
  await expect(page.getByLabel('日期')).toHaveValue('2026-11-08')
  await expect(page.locator('[aria-label="分类"] [aria-checked=true]')).toContainText('吃饭')
  expect(log.find((l) => l[0] === 'function')[2].task).toBe('receipt')

  await page.getByRole('switch', { name: '帮别人垫了' }).click()
  await page.getByRole('checkbox', { name: /Beef slices/ }).click()
  await page.getByRole('checkbox', { name: /Prawn paste/ }).click()
  await expect(page.locator('.expenses-front-input')).toHaveValue('77.00') // 70 / 100 × 110
  await page.getByRole('button', { name: '记下来' }).click()
  await expect.poll(() => inserts(log, 'expenses')[0]).toMatchObject({ amount_cents: 7700, fronted_cents: 3300 })
  expect(errors).toEqual([])
})

test('分类自动猜:关键字和以前记过的名字', async ({ page }) => {
  await mockSupabase(page, { expenses: [{ id: 'h', ...expense({ title: '海底捞', category: 'fun' }) }] })
  await page.goto('/expenses')
  await page.getByRole('button', { name: '记一笔' }).click()
  const picked = page.locator('[aria-label="分类"] [aria-checked=true]')
  await page.getByPlaceholder(/花在哪/).fill('Grab 回家')
  await expect(picked).toContainText('交通')
  await page.getByPlaceholder(/花在哪/).fill('海底捞')
  await expect(picked).toContainText('娱乐')
  // 自己选过就不再改
  await page.locator('[aria-label="分类"] [role=radio]', { hasText: '吃饭' }).click()
  await page.getByPlaceholder(/花在哪/).fill('Grab')
  await expect(picked).toContainText('吃饭')
})

test('固定支出:到期出现在待确认,记的时候记住新金额;"每月都记"会新增一笔', async ({ page }) => {
  const errors = collectErrors(page)
  const tables = {
    expenses: [],
    recurring_expenses: [
      { id: 'r1', user_id: ME, title: 'Netflix', amount_cents: 5500, category: 'bills', payment_method: 'maybank', split: 'half', is_private: false, day_of_month: 1, done_month: '2000-01' },
    ],
  }
  const log = await mockSupabase(page, tables, { defaults: { expenses: { paid_by: ME } } })
  await page.goto('/expenses')
  const inbox = page.locator('.expenses-inbox')
  await expect(inbox).toContainText('Netflix')
  await inbox.locator('.expenses-inbox-main').click()
  await expect(page.getByLabel('金额')).toHaveValue('55.00')
  await page.getByLabel('金额').fill('5990')
  await page.getByRole('button', { name: '记下来' }).click()
  await expect(inbox).toHaveCount(0)
  await expect.poll(() => updates(log, 'recurring_expenses')[0]?.[2]).toMatchObject({ amount_cents: 5990, done_month: dayStr().slice(0, 7) })

  await openAdd(page, '80000', '房租')
  await page.getByRole('switch', { name: '每个月都记' }).click()
  await page.getByRole('button', { name: '记下来' }).click()
  await expect.poll(() => inserts(log, 'recurring_expenses')[0]).toMatchObject({ title: '房租', amount_cents: 80000, day_of_month: new Date().getDate() })
  expect(errors).toEqual([])
})

test('改一笔:可以从"只有我"搬回"我们的"', async ({ page }) => {
  const log = await mockSupabase(page, { expenses: [{ id: 'p1', ...expense({ is_private: true, split: 'self' }) }] })
  await page.goto('/expenses')
  await page.getByRole('tab', { name: '我的' }).click()
  await page.getByRole('button', { name: '修改奶茶' }).click()
  await page.getByRole('radiogroup', { name: '记到哪一本' }).getByRole('radio', { name: '我们的' }).click()
  await page.getByRole('button', { name: '保存修改' }).click()
  await expect.poll(() => updates(log, 'expenses')[0]?.[2]).toMatchObject({ is_private: false, split: 'half' })
  await expect(page.getByRole('button', { name: '修改奶茶' })).toBeVisible()
})

test('对方的私人账本只能看', async ({ page }) => {
  await mockSupabase(page, { expenses: [{ id: 'x', ...expense({ paid_by: HER, is_private: true, title: '她的面包' }) }] })
  await page.goto('/expenses')
  await page.getByRole('tab', { name: /小美/ }).click()
  await expect(page.locator('.expenses-item-title', { hasText: '她的面包' })).toBeVisible()
  await expect(page.getByRole('button', { name: '修改她的面包' })).toHaveCount(0)
})

test('分析页环形图:没有自己颜色的分类合成灰色"其他",整圈画满', async ({ page }) => {
  const rows = [
    ['housing', 150000],
    ['food', 8000],
    ['bills', 22000],
    ['electronics', 30000],
  ].map(([category, amount_cents], i) => ({ id: `a${i}`, ...expense({ category, amount_cents, title: category }) }))
  await mockSupabase(page, { expenses: rows })
  await page.goto('/analysis')
  const slices = page.locator('.analysis-slice')
  await expect(slices).toHaveCount(3) // 吃饭、住房、其他(水电网费 + 电子产品)
  expect(await slices.evaluateAll((els) => els.map((e) => e.getAttribute('stroke')))).toContain('var(--chart-rest)')
  await expect(page.locator('.analysis-donut-center')).toContainText('住房')
})

test('新分类:记一笔时"更多"里看得到 21 个,打名字会自动选', async ({ page }) => {
  await mockSupabase(page, { expenses: [] })
  await page.goto('/expenses')
  await page.getByRole('button', { name: '记一笔' }).click()
  await page.locator('.expenses-category-more').click()
  await expect(page.locator('[aria-label="分类"] [role=radio]')).toHaveCount(21)
  const picked = page.locator('[aria-label="分类"] [aria-checked=true]')
  for (const [title, label] of [['房租', '住房'], ['Sephora', '美妆护肤'], ['Netflix', '会员订阅'], ['TNB', '水电网费'], ['剪头发', '理发美容'], ['Llaollao', '甜品']]) {
    await page.getByPlaceholder(/花在哪/).fill(title)
    await expect(picked).toContainText(label)
  }
})

test('帮对方出:对方欠全部,列表写"帮小美出"', async ({ page }) => {
  const log = await mockSupabase(page, { expenses: [] }, { defaults: { expenses: { paid_by: ME } } })
  await page.goto('/expenses')
  await openAdd(page, '3000', '帮她买药')
  await page.getByRole('radiogroup', { name: '怎么分' }).getByRole('radio', { name: '帮小美出' }).click()
  await page.getByRole('button', { name: '记下来' }).click()
  await expect.poll(() => inserts(log, 'expenses')[0]).toMatchObject({ split: 'other', amount_cents: 3000 })
  await expect(page.locator('.expenses-summary-balance')).toHaveText('小美欠我 RM30.00')
  await expect(page.locator('.expenses-item-meta', { hasText: '帮小美出' })).toBeVisible()
})

test('搜索 / 筛选:搜名字看所有月份的总额;筛谁付的、分类;关掉就回到这个月', async ({ page }) => {
  const old = new Date()
  old.setMonth(old.getMonth() - 2)
  const oldDay = `${old.getFullYear()}-${String(old.getMonth() + 1).padStart(2, '0')}-10`
  await mockSupabase(page, {
    expenses: [
      { id: 's1', ...expense({ title: '海底捞火锅', amount_cents: 15000, category: 'food' }) },
      { id: 's2', ...expense({ title: '火锅外卖', amount_cents: 5000, category: 'food', paid_by: HER, spent_on: oldDay }) },
      { id: 's3', ...expense({ title: 'Grab', amount_cents: 1200, category: 'transport' }) },
    ],
  })
  await page.goto('/expenses')
  await page.getByRole('button', { name: '搜索' }).click()
  await page.getByLabel('搜索账单').fill('火锅')
  await expect(page.locator('.expenses-summary-label')).toHaveText('所有月份 · 找到 2 笔')
  await expect(page.locator('.expenses-summary-total')).toContainText('200.00')
  await page.locator('.expenses-filter', { hasText: '我付的' }).click()
  await expect(page.locator('.expenses-summary-label')).toHaveText('所有月份 · 找到 1 笔')

  await page.getByLabel('搜索账单').fill('')
  await page.locator('.expenses-filter', { hasText: '我付的' }).click()
  await page.locator('.expenses-filter', { hasText: '交通' }).click()
  await expect(page.locator('.expenses-item-title')).toHaveText(['Grab'])

  await page.getByRole('button', { name: '搜索' }).click() // 关掉
  await expect(page.locator('.expenses-summary-label')).toContainText('一共花了')
  await expect(page.locator('.expenses-item-title')).toHaveCount(2) // 回到这个月
})

test('金额像 TNG:只打数字,最后两位是仙;删一个往回退', async ({ page }) => {
  await mockSupabase(page, { expenses: [] })
  await page.goto('/expenses')
  await page.getByRole('button', { name: '记一笔' }).click()
  const input = page.getByLabel('金额')
  await expect(input).toHaveAttribute('inputmode', 'numeric')
  await input.pressSequentially('1348')
  await expect(input).toHaveValue('13.48')
  await input.press('0')
  await expect(input).toHaveValue('134.80')
  await input.press('Backspace')
  await input.press('Backspace')
  await expect(input).toHaveValue('1.34')
})

test('金额框:原本有数字时,全选再打新的会整个换掉(不会接在后面)', async ({ page }) => {
  await mockSupabase(page, { expenses: [] })
  await page.goto('/expenses')
  await page.getByRole('button', { name: '记一笔' }).click()
  const input = page.getByLabel('金额')
  await input.pressSequentially('5500')
  await expect(input).toHaveValue('55.00')
  await input.blur()
  for (let i = 0; i < 10; i++) {
    await input.fill('5990')
    await expect(input).toHaveValue('59.90')
    await input.blur()
    await input.fill('5500')
    await expect(input).toHaveValue('55.00')
    await input.blur()
  }
})
