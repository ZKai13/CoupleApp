// 从网页找主程序文件名(用来判断有没有新版本)。跑法:npm test
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { entryOf } from '../src/lib/appUpdate.js'

test('从 HTML 找到主程序文件名', () => {
  const html = '<link rel="modulepreload" href="/assets/react-Dku_34Ze.js"><script type="module" crossorigin src="/assets/index-DWX4aWqU.js"></script>'
  assert.equal(entryOf(html), '/assets/index-DWX4aWqU.js')
  assert.equal(entryOf('/assets/index-DWX4aWqU.js'), '/assets/index-DWX4aWqU.js')
  assert.equal(entryOf('<html>没有</html>'), null)
})
