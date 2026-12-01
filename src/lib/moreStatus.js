import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import { today, todayStr } from './dates'
import { builtinQuestion } from './questions'
import { storyTimeline } from './story'
import { periodSummary } from './periods'

// "更多"最上面四张大卡片:每张一行"现在的状态",有事要做的(hot)整张变淡粉色。
// 打开面板时拿一次;哪一样拿不到(表还没建、没网络)就不写那一行,不影响别的
// 回传 { '/question': { text, hot }, '/anniversary': …, '/letters': …, '/period': … }
export function useMoreStatus(userId, partnerName) {
  const [status, setStatus] = useState({})
  const other = partnerName ?? 'ta'

  useEffect(() => {
    let alive = true
    const day = todayStr()
    const safe = (p) => Promise.resolve(p).catch(() => ({ data: null, error: true }))

    Promise.all([
      safe(supabase.rpc('pick_daily_question', { d: day, fallback: builtinQuestion(day) })),
      safe(supabase.rpc('answer_status', { since: day })),
      safe(supabase.from('anniversaries').select('*')),
      safe(supabase.from('letters').select('id, to_user, open_on, opened_at').eq('to_user', userId).is('opened_at', null)),
      safe(supabase.from('periods').select('id, start_on, end_on')),
    ]).then(([q, answers, anniv, letters, periods]) => {
      if (!alive) return
      const next = {}

      // 每日一问:轮到谁
      if (q.data) {
        const who = (answers.data ?? []).map((r) => r.user_id)
        const mine = who.includes(userId)
        const theirs = who.some((id) => id !== userId)
        next['/question'] = mine && theirs
          ? { text: '都答好了' }
          : mine
            ? { text: `等${other}回答` }
            : theirs
              ? { text: `${other}答好了,等你`, hot: true }
              : { text: '还没回答', hot: true }
      }

      // 纪念日:下一个日子,7 天内变粉色
      if (anniv.data) {
        const main = anniv.data.find((a) => a.is_main)
        const { next: soon } = storyTimeline(main, anniv.data.filter((a) => !a.is_main), today())
        if (soon) next['/anniversary'] = { text: soon.left === 0 ? `${soon.title} · 就是今天` : `${soon.title} · ${soon.left} 天`, hot: soon.left <= 7 }
      }

      // 时光胶囊:到了日子、还没打开的信
      if (letters.data) {
        const ready = letters.data.filter((l) => l.open_on <= day).length
        next['/letters'] = ready
          ? { text: `${ready} 封可以打开了`, hot: true }
          : letters.data.length
            ? { text: `还有 ${letters.data.length} 封在路上` }
            : { text: '写一封信' }
      }

      // 经期:第几天 / 距离下次 / 推迟
      if (periods.data) {
        const s = periodSummary(periods.data, day)
        next['/period'] = s.current
          ? { text: `经期第 ${s.current.day} 天`, hot: true }
          : s.late
            ? { text: `推迟了 ${s.late} 天`, hot: true }
            : s.nextStart
              ? { text: `距离下次 ${s.daysToNext} 天` }
              : { text: '记一下' }
      }

      setStatus(next)
    })
    return () => {
      alive = false
    }
  }, [userId, other])

  return status
}
