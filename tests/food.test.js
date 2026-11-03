// 测试"整理 Gemini 回答"的部分:不用 API 钥匙,也不用联网。跑法:npm test
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { FOOD_PROMPT, NOTE_MAX, extractJson, foodPrompt, parseFoodResponse } from '../src/lib/food.js'

const clean = '{"items":[{"name":"Coconut rice (nasi lemak)","grams":250,"kcal":420,"protein":12,"carbs":55,"fat":17}],"total_kcal":420}'

test('乖乖只回 JSON', () => {
  assert.equal(parseFoodResponse(clean).total_kcal, 420)
})

test('包在 ```json 围栏里', () => {
  assert.equal(parseFoodResponse('```json\n' + clean + '\n```').items.length, 1)
})

test('包在没写语言的 ``` 围栏里', () => {
  assert.equal(parseFoodResponse('```\n' + clean + '\n```').items[0].grams, 250)
})

test('前后多说了几句话', () => {
  assert.equal(parseFoodResponse('Here is the estimate:\n' + clean + '\nEnjoy!').items[0].kcal, 420)
})

test('数字写成字符串、带单位、有空值', () => {
  const messy = '{"items":[{"name":"Teh tarik","grams":"250g","kcal":"180 kcal","protein":null,"carbs":30,"fat":-1}]}'
  const [item] = parseFoodResponse(messy).items
  assert.deepEqual(item, { name: 'Teh tarik', grams: 250, kcal: 180, protein: 0, carbs: 30, fat: 0 })
})

test('总卡路里自己加,不信 AI 算的', () => {
  const wrongTotal =
    '{"items":[{"name":"A","grams":100,"kcal":200,"protein":1,"carbs":1,"fat":1},{"name":"B","grams":50,"kcal":150.4,"protein":1,"carbs":1,"fat":1}],"total_kcal":999}'
  assert.equal(parseFoodResponse(wrongTotal).total_kcal, 350)
})

test('照片里没有食物', () => {
  assert.deepEqual(parseFoodResponse('{"items":[],"total_kcal":0}'), { items: [], total_kcal: 0 })
})

test('没有名字的给一个默认名字', () => {
  assert.equal(parseFoodResponse('{"items":[{"grams":10,"kcal":5}]}').items[0].name, 'Unknown food')
})

test('完全不是 JSON:报清楚的错', () => {
  assert.throws(() => extractJson('Sorry, I cannot see any food.'), /找不到 JSON/)
})

test('JSON 坏掉:报清楚的错', () => {
  assert.throws(() => extractJson('{"items": [ {"name": "x", }'), /格式坏了|找不到 JSON/)
})

test('没有 items:报清楚的错', () => {
  assert.throws(() => parseFoodResponse('{"food":"rice"}'), /没有 items/)
})

test('补一句话:接在提示词后面', () => {
  const p = foodPrompt('  饭只吃了一半 ')
  assert.ok(p.startsWith(FOOD_PROMPT))
  assert.ok(p.includes('<note>饭只吃了一半</note>'))
})

test('没补话(空白、null):就是原本的提示词', () => {
  assert.equal(foodPrompt('   '), FOOD_PROMPT)
  assert.equal(foodPrompt(null), FOOD_PROMPT)
})

test('补的话太长:只取前面 200 个字', () => {
  const p = foodPrompt('饭'.repeat(500))
  assert.equal((p.match(/饭/g) ?? []).length, NOTE_MAX)
})
