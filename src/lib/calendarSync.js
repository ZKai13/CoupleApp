import { supabase } from './supabase'

const FRESH_MS = 10 * 60_000
let last = null // { at, result }:首页和行程页共用同一次

// 请云端小程序去看 Google / iCloud 有没有新的。10 分钟内叫过就用那一次,不会一直去问。
// 回答 true = 有拿到新的,要重新读
export function syncCalendars() {
  if (last && Date.now() - last.at < FRESH_MS) return last.result
  const mine = { at: Date.now() }
  mine.result = supabase.functions
    .invoke('calendar-sync', { body: { action: 'sync' } })
    .then(({ data, error }) => {
      if (error && last === mine) last = null // 没网络:下次再试,现在先看上次拿到的
      return data?.updated === true
    })
    .catch(() => false)
  last = mine
  return mine.result
}
