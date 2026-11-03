// 检查云端小程序的文件是不是最新的(改了 src/lib/food.js 却忘了跑 npm run build-food-function,这里会失败)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { buildFunction } from '../scripts/build-food-function.mjs'

test('supabase/functions/food-estimate/index.ts 是最新的', async () => {
  const onDisk = await readFile(new URL('../supabase/functions/food-estimate/index.ts', import.meta.url), 'utf8')
  assert.equal(onDisk, await buildFunction(), '跑一次 npm run build-food-function')
})
