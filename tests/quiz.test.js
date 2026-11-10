// 测试默契小测验。跑法:npm test
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { QUIZ, ROUND_SIZE, matchPercent, pickQuestions, scoreRound } from '../src/lib/quiz.js'

test('题库:id 不重复、每题 4 个不重复的选项', () => {
  assert.equal(new Set(QUIZ.map((q) => q.id)).size, QUIZ.length)
  for (const q of QUIZ) {
    assert.equal(q.options.length, 4, q.q)
    assert.equal(new Set(q.options).size, 4, q.q)
  }
})

test('挑题:5 题、不重复、优先挑没出过的', () => {
  const used = QUIZ.slice(0, QUIZ.length - ROUND_SIZE).map((q) => q.id)
  const picked = pickQuestions(used)
  assert.equal(picked.length, ROUND_SIZE)
  assert.equal(new Set(picked).size, ROUND_SIZE)
  assert.ok(picked.every((id) => !used.includes(id)))
})

test('挑题:都出过了就从全部里挑', () => {
  const picked = pickQuestions(QUIZ.map((q) => q.id))
  assert.equal(picked.length, ROUND_SIZE)
})

test('算分和默契度', () => {
  const me = { mine: [0, 1, 2, 3, 0], guess: [1, 1, 1, 1, 1] }
  const them = { mine: [1, 1, 0, 0, 0], guess: [0, 1, 2, 0, 0] }
  const s = scoreRound(me, them)
  assert.deepEqual(s, { meCorrect: 2, themCorrect: 4, total: 5 })
  assert.equal(matchPercent([s]), 60)
  assert.equal(matchPercent([]), null)
})
