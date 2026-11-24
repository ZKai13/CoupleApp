// 年度回顾:把一年的数字整理成一页一页(一页一件事)。没有数据的那页就不出现
// data 由 pages/Recap.jsx 从数据库拿回来;这里只负责"怎么说",方便测试

const money = (cents) => (cents / 100).toLocaleString('en-US', { maximumFractionDigits: 0 })

// 一串值里出现最多的那个(一样多就取先出现的)
export function mostCommon(values) {
  const count = new Map()
  for (const v of values) if (v) count.set(v, (count.get(v) ?? 0) + 1)
  let best = null
  for (const [v, n] of count) if (!best || n > best[1]) best = [v, n]
  return best ? { value: best[0], count: best[1] } : null
}

// labels:{ other: 对方的名字, category: (value) => 分类名字, status: (value) => 状态文字, name: (userId) => 名字 }
// period:不是看一整年,而是看"在一起的前 N 天"时传 { days: N }
export function buildSlides(year, data, labels, period = null) {
  const other = labels.other || 'ta'
  const slides = [
    period
      ? { key: 'intro', kind: 'intro', big: String(period.days), unit: '天', line: `我们的前 ${period.days} 天` }
      : { key: 'intro', kind: 'intro', big: String(year), line: '我们的这一年' },
  ]
  const add = (slide) => slides.push(slide)

  // 第一张小纸条(看前 N 天才有):把那句话原原本本放出来
  if (period && data.firstNote) {
    const who = labels.name?.(data.firstNote.added_by) ?? ''
    add({ key: 'first-note', kind: 'quote', kicker: '第一张小纸条', big: data.firstNote.content, line: `${who} · ${data.firstNote.day}` })
  }

  if (!period && data.daysTogether > 0) {
    add({ key: 'days', kicker: data.isCurrentYear ? '到今天' : `到 ${year} 年最后一天`, big: data.daysTogether, unit: '天', line: '我们在一起' })
  }

  const miss = (data.missMine ?? 0) + (data.missTheirs ?? 0)
  if (miss > 0) {
    add({ key: 'miss', kicker: '按了想你', big: miss, unit: '次', line: `你想了${other} ${data.missMine ?? 0} 次 · ${other}想了你 ${data.missTheirs ?? 0} 次` })
  }

  if (data.notes > 0) add({ key: 'notes', kicker: '传了', big: data.notes, unit: '张小纸条', line: '每一张都有好好看' })

  if (data.spentCents > 0) {
    const top = data.topCategory
    add({
      key: 'money',
      kicker: '一起花了',
      big: `RM${money(data.spentCents)}`,
      line: top ? `最多花在「${labels.category(top.value)}」,RM${money(top.cents)}` : '',
    })
  }

  const outings = [
    data.dates > 0 && `约会 ${data.dates} 次`,
    data.memories > 0 && `记下 ${data.memories} 个回忆`,
    data.places > 0 && `去了 ${data.places} 个地方`,
  ].filter(Boolean)
  if (outings.length) {
    const big = data.dates || data.memories || data.places
    const unit = data.dates ? '次约会' : data.memories ? '个回忆' : '个地方'
    add({ key: 'out', kicker: '一起出去', big, unit, line: outings.join(' · ') })
  }

  if (data.photos > 0) add({ key: 'photos', kicker: '每天一张', big: data.photos, unit: '张', line: '你们一起拍下的日常' })

  if (data.answers > 0) add({ key: 'answers', kicker: '一起回答了', big: data.answers, unit: '道每日一问', line: '又更了解对方一点' })

  if ((data.gymMine ?? 0) + (data.gymTheirs ?? 0) > 0) {
    add({
      key: 'gym',
      kicker: '练了',
      big: (data.gymMine ?? 0) + (data.gymTheirs ?? 0),
      unit: '天',
      line: `你 ${data.gymMine ?? 0} 天 · ${other} ${data.gymTheirs ?? 0} 天`,
    })
  }

  if (data.statusMine || data.statusTheirs) {
    const parts = [
      data.statusMine && `你最常「${labels.status(data.statusMine.value)}」`,
      data.statusTheirs && `${other}最常「${labels.status(data.statusTheirs.value)}」`,
    ].filter(Boolean)
    add({ key: 'status', kicker: period ? '这些日子' : '这一年', big: labels.status((data.statusMine ?? data.statusTheirs).value), line: parts.join(' · ') })
  }

  if (data.savedCents > 0 || data.goalsDone > 0) {
    add({
      key: 'savings',
      kicker: '一起存了',
      big: `RM${money(data.savedCents)}`,
      line: data.goalsDone > 0 ? `存满了 ${data.goalsDone} 个目标` : '离目标越来越近',
    })
  }

  slides.push(
    period
      ? { key: 'outro', kind: 'outro', big: '∞', line: '以后的每一天,也要好好在一起' }
      : { key: 'outro', kind: 'outro', big: `${year + 1}`, line: '明年也要好好在一起' },
  )
  // 最后一页:对方写给你的长信(惊喜里写的,只有收的人、那天才看得到)
  if (period && data.letter?.letter) {
    slides.push({ key: 'letter', kind: 'letter', kicker: '给你的信', body: data.letter.letter, from: labels.name?.(data.letter.from_user) ?? '' })
  }
  return slides
}
