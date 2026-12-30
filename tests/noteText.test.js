import { test } from 'node:test'
import assert from 'node:assert/strict'
import { guessDay, guessName, guessTarget, likeText, onlyLink, photoRatio, splitLinks, splitMatch } from '../src/lib/noteText.js'

test('链接:中文紧接着也分得开,句尾标点不算', () => {
  assert.deepEqual(splitLinks('看这个https://a.com/b好吃'), [
    { text: '看这个' },
    { text: 'https://a.com/b', href: 'https://a.com/b' },
    { text: '好吃' },
  ])
  assert.deepEqual(splitLinks('www.a.com.'), [{ text: 'www.a.com', href: 'https://www.a.com/' }, { text: '.' }])
  assert.deepEqual(splitLinks('没有链接'), [{ text: '没有链接' }])
  assert.deepEqual(splitLinks('https://'), [{ text: 'https://' }])
  assert.equal(onlyLink(' https://a.com/x '), 'https://a.com/x')
  assert.equal(onlyLink('看 https://a.com/x'), null)
})

test('哪一天', () => {
  const wed = new Date(2026, 11, 30) // 星期三
  assert.equal(guessDay('明天考试', wed), '2026-12-31')
  assert.equal(guessDay('礼拜六想吃火锅', wed), '2027-01-02')
  assert.equal(guessDay('星期三见', wed), '2026-12-30')
  assert.equal(guessDay('下星期三交功课', wed), '2027-01-06')
  assert.equal(guessDay('下个礼拜日', wed), '2027-01-10')
  assert.equal(guessDay('周末去哪', wed), '2027-01-02')
  assert.equal(guessDay('想你', wed), null)
})

test('放去哪里、叫什么', () => {
  const at = (content, photo) => guessTarget({ content, photo })
  assert.equal(at('礼拜六想吃 PJ 那家火锅'), 'eat')
  assert.equal(at('想看阿凡达'), 'watch')
  assert.equal(at('牛奶没了'), 'shopping')
  assert.equal(at('明天考试'), 'calendar')
  assert.equal(at('', 'a.jpg'), 'memory')
  assert.equal(guessName('礼拜六想吃 PJ 那家火锅'), 'PJ 那家火锅')
  assert.equal(guessName('牛奶没了'), '牛奶')
  assert.equal(guessName('记得买洗发水!'), '洗发水')
  assert.equal(guessName('明天考试'), '考试')
  assert.equal(guessName('想吃'), '想吃')
  assert.equal(guessName('https://a.com'), '')
})

test('照片比例', () => {
  assert.equal(photoRatio('u/x_1080x810.jpg'), 1080 / 810)
  assert.equal(photoRatio('u/x.jpg'), 1)
})

test('搜索:搜到的字分出来;很长的从搜到的地方附近开始;特别的符号当成普通的字', () => {
  assert.deepEqual(splitMatch('想吃 PJ 火锅', ['pj', '火锅']), [{ text: '想吃 ' }, { text: 'PJ', hit: true }, { text: ' ' }, { text: '火锅', hit: true }])
  assert.deepEqual(splitMatch('c++ 考完了', ['c++']), [{ text: 'c++', hit: true }, { text: ' 考完了' }])
  const long = splitMatch(`${'啊'.repeat(100)}火锅`, ['火锅'])
  assert.equal(long[0].text, `…${'啊'.repeat(16)}`)
  assert.equal(long[1].hit, true)
  assert.equal(likeText('50%_a'), '%50\\%\\_a%')
})
