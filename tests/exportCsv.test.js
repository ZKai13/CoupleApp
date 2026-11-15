// 测试导出记账的 CSV。跑法:npm test
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildExpensesCsv } from '../src/lib/exportCsv.js'

const names = { me: '凯', her: '小美' }

test('BOM 开头、每笔一行、名字和分类换成中文', () => {
  const csv = buildExpensesCsv(
    [
      { spent_on: '2026-11-01', title: '火锅, 两个人', category: 'food', amount_cents: 8000, paid_by: 'me', split: 'half', payment_method: 'tng', is_private: false, fronted_cents: 12000 },
      { spent_on: '2026-11-02', title: '帮她买"药"', category: 'health', amount_cents: 3000, paid_by: 'me', split: 'other', payment_method: 'cash', is_private: false },
      { spent_on: '2026-11-03', title: '面包', category: 'nope', amount_cents: 500, paid_by: 'her', split: 'self', is_private: true },
    ],
    [{ created_at: '2026-11-05T10:00:00Z', payer: 'her', amount_cents: 1500 }],
    names,
  )
  assert.ok(csv.startsWith('﻿日期,名称'))
  const lines = csv.slice(1).split('\r\n')
  assert.equal(lines[1], '2026-11-01,"火锅, 两个人",吃饭,80.00,凯,平分,TNG,我们的,120.00')
  assert.equal(lines[2], '2026-11-02,"帮她买""药""",医疗,30.00,凯,帮小美出,现金,我们的,')
  assert.equal(lines[3], '2026-11-03,面包,其他,5.00,小美,自己的,,小美的,')
  assert.equal(lines.at(-1), '2026-11-05,小美,15.00')
})
