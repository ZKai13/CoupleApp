import test from 'node:test'
import assert from 'node:assert/strict'
import { builtinQuestion, missingQuestions } from '../src/lib/questions.js'

test('往期缺的日子:从第一题到昨天,中间没有的都补上;今天和第一题之前不算', () => {
  const history = [{ day: '2027-01-01' }, { day: '2026-12-29' }]
  assert.deepEqual(missingQuestions(history, '2027-01-04'), [
    { day: '2026-12-30', text: builtinQuestion('2026-12-30') },
    { day: '2026-12-31', text: builtinQuestion('2026-12-31') },
    { day: '2027-01-02', text: builtinQuestion('2027-01-02') },
    { day: '2027-01-03', text: builtinQuestion('2027-01-03') },
  ])
})

test('没有缺、或还没有任何题目:不用补', () => {
  assert.deepEqual(missingQuestions([], '2027-01-04'), [])
  assert.deepEqual(missingQuestions([{ day: '2027-01-03' }], '2027-01-04'), [])
})
