import { useEffect, useRef, useState } from 'react'
import { supabase } from './supabase'
import { useCachedState } from './cache'
import { useRealtime } from './useRealtime'
import { syncCalendars } from './calendarSync'
import { parseDate, toDateStr } from './dates'
import { addDays, itemsOn, nextUp } from './schedule'

const SHOWN = 'home:nextUp' // 上次谁有这一行(只记是谁,不记行程内容)

function readShown() {
  try {
    return JSON.parse(localStorage.getItem(SHOWN)) ?? []
  } catch {
    return []
  }
}

// 首页用:每个人现在在做什么、或下一件是几点。
// 用法:const next = useNextUp(); next(user.id) → 那一件 | null(今天没有了)| 'loading'(先放灰块)
export function useNextUp() {
  // 每分钟看一次时间:下课了就换成下一件;过了午夜就换成新的一天
  const [now, setNow] = useState(() => new Date())
  const day = toDateStr(now)
  const [data, setData] = useCachedState('home:schedule', null, { daily: true, memoryOnly: true })
  const [shown] = useState(readShown)

  async function load() {
    const [events, linked] = await Promise.all([
      supabase.from('schedule_events').select('*').lte('day', day).or(`weekly.eq.true,day.eq.${day}`),
      supabase.rpc('linked_events_between', {
        p_from: parseDate(day).toISOString(),
        p_to: parseDate(addDays(day, 1)).toISOString(),
        p_first: day,
        p_last: day,
      }),
    ])
    // 拿不到就留着上次的;一次都没拿到过就当作没有,不要一直是灰块
    setData((old) => ({
      day,
      events: events.data ?? (old?.day === day ? old.events : []),
      linked: linked.data ?? (old?.day === day ? old.linked : []),
    }))
  }
  useRealtime('home_schedule', ['schedule_events'], load, [day])

  const loadRef = useRef(load)
  useEffect(() => {
    loadRef.current = load
  })
  useEffect(() => {
    let on = true
    const sync = () => syncCalendars().then((updated) => on && updated && loadRef.current())
    sync()
    const timer = setInterval(() => setNow(new Date()), 60_000)
    // 从后台回来:时间可能过了很久,马上重新看
    function onVisible() {
      if (document.visibilityState !== 'visible') return
      setNow(new Date())
      loadRef.current()
      sync()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      on = false
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])

  const items = data?.day === day ? itemsOn(day, data.events, data.linked) : null
  const minute = now.getHours() * 60 + now.getMinutes()
  const next = (id) => (items ? nextUp(items.filter((i) => i.user_id === id), minute) : shown.includes(id) ? 'loading' : null)

  // 记住谁有这一行:下次打开先留位置,下面的东西不会被往下推
  const have = items && JSON.stringify([...new Set(items.map((i) => i.user_id))].filter((id) => next(id)))
  useEffect(() => {
    if (!have) return
    try {
      localStorage.setItem(SHOWN, have)
    } catch {
      // 存不下也没关系
    }
  }, [have])

  return next
}
