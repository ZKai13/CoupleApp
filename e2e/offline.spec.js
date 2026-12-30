// 没网络也能用:记账、小纸条、想你先存在手机上,有网络自动补送,不会重复
import { test, expect } from '@playwright/test'
import { HER, ME, collectErrors, dayStr, inserts, mockSupabase } from './mock.js'

// 假装断网:资料库的请求全部失败 + 手机说自己没网络(网页本身照常,像真的手机已经存好 app)
async function goOffline(page) {
  await page.route('http://localhost:54321/**', (r) => (page.__offline ? r.abort('internetdisconnected') : r.fallback()))
  page.__offline = true
  await page.evaluate(() => {
    window.__off = true
    Object.defineProperty(navigator, 'onLine', { get: () => !window.__off, configurable: true })
    window.dispatchEvent(new Event('offline'))
  })
}

async function goOnline(page) {
  page.__offline = false
  await page.evaluate(() => {
    window.__off = false
    window.dispatchEvent(new Event('online'))
  })
}

// 键盘收起来,Tab 栏才会出现
async function showTabBar(page) {
  await page.evaluate(() => {
    document.activeElement?.blur()
    window.dispatchEvent(new Event('tabbar-reset'))
  })
}

test('断网时记账、发纸条、按想你;有网络后自动送出,每样一份', async ({ page }) => {
  const errors = collectErrors(page)
  const now = new Date().toISOString()
  const tables = {
    expenses: [{ id: 'e1', paid_by: HER, title: '晚餐', amount_cents: 3000, split: 'half', is_private: false, category: 'food', payment_method: 'tng', spent_on: dayStr(), created_at: now }],
    notes: [{ id: 'n1', content: '早安', added_by: HER, created_at: now }],
    miss_you: [],
  }
  const log = await mockSupabase(page, tables, { defaults: { miss_you: { from_user: ME } } })
  // 有网络时先进去一次:资料存在手机上
  await page.goto('/notes')
  await expect(page.locator('.note-bubble', { hasText: '早安' })).toBeVisible()
  await page.goto('/expenses')
  await expect(page.locator('.expenses-item-title', { hasText: '晚餐' })).toBeVisible()

  await goOffline(page)
  await expect(page.locator('.offline-banner')).toContainText('没有网络')

  // 记账
  await page.getByRole('button', { name: '记一笔' }).click()
  await page.getByLabel('金额').fill('12.50')
  await page.getByPlaceholder(/花在哪/).fill('奶茶')
  await page.getByRole('button', { name: '记下来' }).click()
  await expect(page.locator('.expenses-queued')).toHaveCount(1)
  await expect(page.locator('.offline-banner')).toContainText('1 样')

  // 小纸条:上次的看得到,新的标"等待送出"
  await page.locator('.tab-bar-item', { hasText: '小纸条' }).click()
  await expect(page.locator('.note-bubble', { hasText: '早安' })).toBeVisible()
  await page.locator('.notes-composer textarea').fill('没信号也想你')
  await page.getByRole('button', { name: '发送' }).click()
  await expect(page.locator('.note-meta', { hasText: '等待送出' })).toHaveCount(1)

  // 想你
  await showTabBar(page)
  await page.locator('.tab-bar-item', { hasText: '首页' }).click()
  await page.locator('.home-miss').click()
  await expect(page.locator('.home-miss-mine-number')).toHaveText('1')

  // 回到记账:上次的账 + 等待送出的那一笔
  await page.locator('.tab-bar-item', { hasText: '记账' }).click()
  await expect(page.locator('.expenses-item-title')).toHaveText(['奶茶', '晚餐'])
  expect(inserts(log, 'expenses')).toEqual([])

  // 有网络了:自动补送
  await goOnline(page)
  await expect(page.locator('.offline-banner')).toHaveCount(0)
  await expect(page.locator('.expenses-queued')).toHaveCount(0)
  expect(inserts(log, 'expenses').map((r) => r.title)).toEqual(['奶茶'])
  expect(inserts(log, 'notes').map((r) => r.content)).toEqual(['没信号也想你'])
  expect(inserts(log, 'miss_you')).toHaveLength(1)
  const ids = [...inserts(log, 'expenses'), ...inserts(log, 'notes'), ...inserts(log, 'miss_you')].map((r) => r.id)
  expect(new Set(ids).size).toBe(3)
  expect(await page.evaluate(() => localStorage.getItem('outbox'))).toBe('[]')
  expect(errors).toEqual([])
})

test('补送时发现上次其实送成功了(同一个 id 已经有了):当作完成,不会变两笔', async ({ page }) => {
  const tables = { notes: [] }
  const log = await mockSupabase(page, tables)
  // 待寄信箱里已经有一张,而且资料库里其实也有了
  await page.addInitScript(() => {
    localStorage.setItem('outbox', JSON.stringify([{ table: 'notes', row: { id: 'same-id', content: '晚安', created_at: new Date().toISOString() } }]))
  })
  tables.notes.push({ id: 'same-id', content: '晚安', added_by: ME, created_at: new Date().toISOString() })
  await page.goto('/notes')
  await expect.poll(() => page.evaluate(() => localStorage.getItem('outbox'))).toBe('[]')
  expect(tables.notes).toHaveLength(1)
  expect(inserts(log, 'notes')).toEqual([])
})
