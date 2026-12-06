import { useEffect, useState } from 'react'
import { todayStr } from './dates'

// 「先显示上次看到的,背景再拿新的」:首页一打开就有内容,不用每次都从灰块开始。
// 像冰箱里留着昨晚的菜:饿了先拿出来吃,同时去煮新的,煮好了再换上。
//
// 用法和 useState 一样:const [items, setItems] = useCachedState('home:items', null)
// - 每次 setItems,新的值都会存一份(内存 + 手机的 localStorage)
// - 下次打开(切回首页、关掉 app 再开)先拿存着的当起点,网络回来再换成新的
// - daily: true 的只在"同一天"有效(今日一问、今天吃了多少…),过了午夜就不拿昨天的
const PREFIX = 'cache:'
const memory = new Map() // 同一次打开 app 里换页:直接从内存拿,最快

function read(key, daily) {
  let saved = memory.get(key)
  if (saved === undefined) {
    try {
      const raw = localStorage.getItem(PREFIX + key)
      saved = raw ? JSON.parse(raw) : undefined
    } catch {
      saved = undefined
    }
  }
  if (!saved || (daily && saved.day !== todayStr())) return undefined
  return saved
}

export function readCache(key, { daily = false } = {}) {
  return read(key, daily)?.value
}

export function useCachedState(key, initial, { daily = false } = {}) {
  // fresh:这一次打开以后,有没有真的拿到过资料(还没拿到时不存,免得把上次的内容盖掉)
  const [state, setState] = useState(() => {
    const saved = read(key, daily)
    return { value: saved ? saved.value : initial, fresh: false }
  })

  useEffect(() => {
    if (!state.fresh) return
    const saved = { day: todayStr(), value: state.value }
    memory.set(key, saved)
    try {
      localStorage.setItem(PREFIX + key, JSON.stringify(saved))
    } catch {
      // 存不下也没关系,下次就从网络拿
    }
  }, [key, state])

  // 和 useState 的 set 一样:可以给新值,也可以给 (旧值) => 新值
  const [setValue] = useState(() => (next) =>
    setState((s) => ({ value: typeof next === 'function' ? next(s.value) : next, fresh: true })),
  )

  return [state.value, setValue]
}

// 退出登录:把存着的全部清掉(下一个登入的人不会看到上一个人的东西)
export function clearCache() {
  memory.clear()
  try {
    Object.keys(localStorage)
      .filter((k) => k.startsWith(PREFIX) || k === 'signedUrls')
      .forEach((k) => localStorage.removeItem(k))
  } catch {
    // 没关系
  }
}
