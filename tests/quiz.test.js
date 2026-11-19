// 测试默契小测验。跑法:npm test
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { QUIZ, RETIRED_BELOW, ROUND_SIZE, matchPercent, pickQuestions, scoreRound } from '../src/lib/quiz.js'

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

import { DATE_IDEAS, IDEA_KINDS, drawIdea } from '../src/lib/dateIdeas.js'

test('约会点子:id 不重复、种类都认得、抽的时候不重复刚刚那张', () => {
  assert.equal(new Set(DATE_IDEAS.map((i) => i.id)).size, DATE_IDEAS.length)
  const kinds = IDEA_KINDS.map((k) => k.value)
  for (const idea of DATE_IDEAS) assert.ok(kinds.includes(idea.kind), idea.title)
  for (let n = 0; n < 50; n++) {
    const a = drawIdea('home')
    assert.equal(a.kind, 'home')
    assert.notEqual(drawIdea('home', a.id).id, a.id)
  }
})

test('挑题:没出过的不够 5 题,用最久以前出过的补,不会马上重复上一轮', () => {
  const all = QUIZ.filter((q) => q.id >= RETIRED_BELOW).map((q) => q.id)
  const last = all.slice(0, 5) // 最新一轮
  const older = all.slice(5) // 更早以前(最后面的最旧)
  const used = [...last, ...older.slice(0, -2)] // 只剩 2 题没出过
  const picked = pickQuestions(used)
  assert.equal(new Set(picked).size, ROUND_SIZE)
  assert.ok(older.slice(-2).every((id) => picked.includes(id)))
  assert.ok(picked.every((id) => !last.includes(id)))
})

test('第一批 50 题不会再出;能出的题至少 300 题、题目不重复', () => {
  const active = QUIZ.filter((q) => q.id >= RETIRED_BELOW)
  assert.ok(active.length >= 300)
  assert.equal(new Set(QUIZ.map((q) => q.q)).size, QUIZ.length)
  for (let i = 0; i < 200; i++) assert.ok(pickQuestions([]).every((id) => id >= RETIRED_BELOW))
  // 一题都没出过的话,前 60 轮都不会重复
  const used = []
  for (let round = 0; round < 60; round++) {
    const picked = pickQuestions(used)
    assert.ok(picked.every((id) => !used.includes(id)))
    used.unshift(...picked)
  }
})
