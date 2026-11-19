// 小纸条:已读、长按送爱心、"正在写…"
import { test, expect } from '@playwright/test'
import { HER, ME, collectErrors, inserts, minutesAgo, mockSupabase } from './mock.js'

test('已读只在对方看过的最后一张;长按对方的纸条送爱心,再长按收回;打字会告诉对方', async ({ page }) => {
  const errors = collectErrors(page)
  const tables = {
    notes: [
      { id: 'n3', content: '还没看到这张', added_by: ME, created_at: minutesAgo(1) },
      { id: 'n2', content: '晚上吃什么', added_by: ME, created_at: minutesAgo(10) },
      { id: 'n1', content: '想你', added_by: HER, created_at: minutesAgo(20) },
    ],
    note_hearts: [],
  }
  const log = await mockSupabase(page, tables, { rpc: { partner_seen_at: () => minutesAgo(5) } })
  await page.goto('/notes')

  const read = page.locator('.note-read')
  await expect(read).toHaveCount(1)
  await expect(page.locator('.note-row', { has: read })).toContainText('晚上吃什么')

  const hers = page.locator('.note-bubble', { hasText: '想你' })
  const box = await hers.boundingBox()
  const longPress = async () => {
    await page.mouse.move(box.x + 10, box.y + 10)
    await page.mouse.down()
    await page.waitForTimeout(600)
    await page.mouse.up()
  }
  await longPress()
  await expect(hers.locator('.note-heart')).toBeVisible()
  await expect.poll(() => inserts(log, 'note_hearts')).toEqual([{ note_id: 'n1' }])
  await longPress()
  await expect(hers.locator('.note-heart')).toHaveCount(0)
  expect(log.some((l) => l[0] === 'delete' && l[1] === 'note_hearts')).toBe(true)

  // 点一下(不是长按)不会送
  await hers.click()
  await expect(hers.locator('.note-heart')).toHaveCount(0)

  await page.getByLabel('小纸条内容').pressSequentially('今')
  await expect.poll(() => log.some((l) => l[1]?.includes?.('broadcast') && JSON.stringify(l[2]).includes('typing'))).toBe(true)
  expect(errors).toEqual([])
})

test('还没运行 notes_extras.sql:没有已读和爱心,纸条照常', async ({ page }) => {
  const errors = collectErrors(page)
  await mockSupabase(page, { notes: [{ id: 'n1', content: '在吗', added_by: ME, created_at: minutesAgo(1) }] }, { missing: ['note_hearts'] })
  await page.goto('/notes')
  await expect(page.locator('.note-bubble')).toHaveText('在吗')
  await expect(page.locator('.note-read')).toHaveCount(0)
  expect(errors).toEqual([])
})
