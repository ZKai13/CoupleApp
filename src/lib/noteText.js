// 小纸条的文字小工具:找出链接、猜"加进清单"要放哪里、叫什么名字、哪一天

import { toDateStr } from './dates.js'

// 链接:只认英文字母和符号,所以"https://a.com/b好吃"不会把"好吃"也当成网址
const URL_RE = /(?:https?:\/\/|www\.)[\x21-\x7e]+/gi

// "看这个 https://a.com 好吗" → [{ text: '看这个 ' }, { text: 'https://a.com', href }, { text: ' 好吗' }]
export function splitLinks(content) {
  const parts = []
  let last = 0
  for (const match of content.matchAll(URL_RE)) {
    const text = match[0].replace(/[.,!?;:'")\]]+$/, '') // 句尾的标点不算网址
    let href
    try {
      href = new URL(/^www\./i.test(text) ? `https://${text}` : text).href
    } catch {
      continue
    }
    if (match.index > last) parts.push({ text: content.slice(last, match.index) })
    parts.push({ text, href })
    last = match.index + text.length
  }
  if (last < content.length) parts.push({ text: content.slice(last) })
  return parts
}

// 整张纸条只有一个链接(显示成一张小卡片)
export function onlyLink(content) {
  const parts = splitLinks(content.trim())
  return parts.length === 1 && parts[0].href ? parts[0].href : null
}

const WEEK = { 日: 0, 天: 0, 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6 }
const DAY_WORDS = '今天|今晚|明天|明晚|后天|下?(?:个)?(?:礼拜|星期|周|拜)[一二三四五六日天]|(?:这个|下个|这)?周末'

// 纸条里说的是哪一天:明天、礼拜六、下星期三…。没说就是 null
export function guessDay(content, now = new Date()) {
  const word = content.match(new RegExp(DAY_WORDS))?.[0]
  if (!word) return null
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const move = (n) => {
    day.setDate(day.getDate() + n)
    return toDateStr(day)
  }
  if (/^今/.test(word)) return move(0)
  if (/^明/.test(word)) return move(1)
  if (word === '后天') return move(2)
  const target = word.endsWith('周末') ? 6 : WEEK[word.at(-1)]
  // 一个星期从星期一开始算:"下星期三" = 下一个星期里的星期三
  if (word.startsWith('下')) return move(7 - ((day.getDay() + 6) % 7) + ((target + 6) % 7))
  return move((target - day.getDay() + 7) % 7)
}

// 猜放去哪里:'eat' 想吃 / 'watch' 想看 / 'shopping' / 'calendar' / 'memory'
export function guessTarget(note) {
  const text = note.content
  if (note.photo) return 'memory'
  if (/没了|没有了|用完|吃完了|喝完了|买/.test(text)) return 'shopping'
  if (/电影|戏院|影集|动漫|netflix|想看|一起看/i.test(text)) return 'watch'
  if (/吃|喝|餐|火锅|咖啡|甜品|蛋糕/.test(text)) return 'eat'
  if (guessDay(text)) return 'calendar'
  return 'eat'
}

// 猜名字:把"礼拜六想吃""没了"这些拿掉,只留东西的名字;拿光了就用原本的
export function guessName(content) {
  const line = content.replace(URL_RE, ' ').split('\n').find((l) => l.trim())?.trim() ?? ''
  const short = line
    .replace(new RegExp(`^(?:${DAY_WORDS})`), '')
    .replace(/^[,,、\s]*(?:我们|我)?(?:一起)?(?:可以|要不要|好)?(?:想要|想|要|记得|帮我)?(?:一起)?(?:去)?(?:吃|喝|看|买)/, '')
    .replace(/(?:没有了|没了|用完了?|吃完了|喝完了)[吧啊呀了。.!!]*$/, '')
    .replace(/[吗吧啊呀呢。.!!??~~]+$/, '')
    .trim()
  return (short || line).slice(0, 50)
}

// 照片的大小写在文件名里(…_1080x810.jpg):还没下载好就先留好位置,聊天才不会一跳一跳
export function photoRatio(path) {
  const m = path?.match(/_(\d+)x(\d+)\.jpg$/)
  return m ? Number(m[1]) / Number(m[2]) : 1
}

// 搜索结果的一行字:把搜到的字分出来(画成红色)。很长的纸条,从搜到的地方前面一点点开始
// splitMatch('想吃火锅', ['火锅']) → [{ text: '想吃' }, { text: '火锅', hit: true }]
export function splitMatch(content, words) {
  const line = content.replace(/\s+/g, ' ').trim()
  const wanted = words.filter(Boolean).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  if (wanted.length === 0) return [{ text: line }]
  const re = new RegExp(`(${wanted.join('|')})`, 'gi')
  const first = line.search(re)
  const short = first > 40 ? `…${line.slice(first - 16)}` : line
  // split 的括号会把搜到的字也留在结果里:单数位置的就是搜到的
  return short.split(re).map((text, i) => (i % 2 ? { text, hit: true } : { text })).filter((p) => p.text)
}

// 搜索用的 "%火锅%":% 和 _ 在数据库里有特别意思,前面加 \ 才会当成普通的字
export const likeText = (word) => `%${word.replace(/[\\%_]/g, '\\$&')}%`
