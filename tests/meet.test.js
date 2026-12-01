import { test } from 'node:test'
import assert from 'node:assert/strict'
import { meetLabel, nextMeet } from '../src/lib/meet.js'

test('平常:星期一到五见面,周末倒数到星期一', () => {
  // 2026-11-28 星期六、11-29 星期天、11-30 星期一、12-02 星期三
  assert.deepEqual(nextMeet('2026-11-28'), { day: '2026-11-30', left: 2, manual: false })
  assert.equal(meetLabel(nextMeet('2026-11-29')), '明天见')
  assert.equal(nextMeet('2026-12-02').left, 0)
})

test('自己设的日子优先(放假不见面、周末约了);过了就回到平常', () => {
  assert.deepEqual(nextMeet('2026-12-02', ['2026-12-10']), { day: '2026-12-10', left: 8, manual: true })
  assert.equal(nextMeet('2026-11-28', ['2026-11-28']).left, 0) // 星期六约了
  assert.equal(nextMeet('2026-12-11', ['2026-12-10']).manual, false)
})
