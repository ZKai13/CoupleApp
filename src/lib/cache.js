import { useEffect, useState } from 'react'
import { todayStr } from './dates'

// 首页的资料怎么"先有东西看":
// - 刚打开 app(从主屏幕点进来):先显示骨架灰块,等最新的资料回来(看得出"正在拿新的")
// - 在 app 里换页再回到首页:直接用刚刚的内容(存在内存里),不会每次都闪一下灰块
// - 没网络,或网络太慢(超过 4 秒还没回来):才拿手机里存的上次内容出来,不会一直卡在灰块
//
// 用法和 useState 一样:const [items, setItems] = useCachedState('home:items', null)
// - 每次 setItems,新的值都会存一份(内存 + 手机的 localStorage)
// - daily: true 的只在"同一天"有效(今日一问、今天吃了多少…),过了午夜就不拿昨天的
const PREFIX = 'cache:'
const SLOW_MS = 4000
const memory = new Map() // 同一次打开 app 里换页:直接从内存拿,最快

const valid = (saved, daily) => Boolean(saved) && !(daily && saved.day !== todayStr())

// 手机里存的(上次打开 app 时的)
function readSaved(key, daily) {
  try {
    const raw = localStorage.getItem(PREFIX + key)
    const saved = raw ? JSON.parse(raw) : undefined
    return valid(saved, daily) ? saved : undefined
  } catch {
    return undefined
  }
}

// 现在一打开就能用的:这次打开 app 里拿过的(内存);没网络时也可以用手机里存的
function read(key, daily) {
  const inMemory = memory.get(key)
  if (valid(inMemory, daily)) return inMemory
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return readSaved(key, daily)
  return undefined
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

  // 刚打开 app 在等网络:太慢的话(或断线了),先拿手机里存的上次内容出来,不要一直是灰块
  useEffect(() => {
    if (state.fresh || memory.has(key)) return
    const timer = setTimeout(() => {
      const saved = readSaved(key, daily)
      if (saved) setState((s) => (s.fresh ? s : { value: saved.value, fresh: false }))
    }, SLOW_MS)
    return () => clearTimeout(timer)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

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
