import { test, expect } from '@playwright/test'
import { mockSupabase, dayStr, daysAgo, HER, ME } from './mock.js'

const d = (n) => dayStr(daysAgo(n))
const setup = async (page, fill) => {
  const tables = {
    daily_questions: [
      { day: d(1), text: '昨天的题' },
      { day: d(4), text: '四天前的题' },
    ],
    daily_answers: [],
  }
  const log = await mockSupabase(page, tables, {
    rpc: {
      pick_daily_question: ({ d }) => ({ day: d, text: '今天的题' }),
      answer_status: () => [ME, HER].flatMap((user_id) => [1, 4].map((n) => ({ day: d(n), user_id }))),
      fill_daily_questions: fill(tables),
    },
  })
  await page.goto('/question')
  return log
}

test('没人打开的日子也留在往期,点进去可以补答', async ({ page }) => {
  const log = await setup(page, (tables) => ({ days, texts }) => {
    days.forEach((day, i) => tables.daily_questions.push({ day, text: texts[i] }))
    return null
  })
  const rows = page.locator('.q-history-item')
  await expect(rows).toHaveCount(4)
  await expect(rows.nth(0)).toContainText('昨天的题')
  await expect(rows.nth(3)).toContainText('四天前的题')
  await expect(rows.nth(1).locator('.is-dim')).toHaveCount(2) // 两个人都没答:头像淡的
  await expect(rows.nth(0).locator('.is-dim')).toHaveCount(0)

  const text = await rows.nth(1).locator('.q-history-question').innerText()
  await rows.nth(1).click()
  await expect(page.locator('.q-text')).toHaveText(text)
  await page.getByLabel('我的回答').fill('补答一下')
  await page.getByRole('button', { name: '回答', exact: true }).click()
  await expect(page.locator('.q-answer-text')).toHaveText('补答一下')
  expect(log.find(([a, t]) => a !== 'rpc' && t === 'daily_answers')[2]).toMatchObject({ day: d(2), answer: '补答一下' })
  expect(log.filter(([a, n]) => a === 'rpc' && n === 'fill_daily_questions')).toHaveLength(1)
})
