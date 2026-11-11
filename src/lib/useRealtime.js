import { useEffect, useRef } from 'react'
import { supabase } from './supabase'

// 拿资料 + 实时同步,一行搞定:先 load 一次,之后这几张表有任何变动就再 load。
// 同一个动作常常一次改好几张表(例如记账 + 删掉待确认),变动会一个接一个进来:
// 等 150ms 没有新的变动才真的 load 一次,不会连续重拿好几次
//   useRealtime('savings', ['saving_goals', 'saving_deposits'], load)
// deps 变了(例如换了月份)就重新开始
export function useRealtime(name, tables, load, deps = []) {
  const loadRef = useRef(load)
  useEffect(() => {
    loadRef.current = load
  })

  useEffect(() => {
    let timer
    const later = () => {
      clearTimeout(timer)
      timer = setTimeout(() => loadRef.current(), 150)
    }
    loadRef.current()
    let channel = supabase.channel(name)
    for (const table of tables) channel = channel.on('postgres_changes', { event: '*', schema: 'public', table }, later)
    channel.subscribe()
    return () => {
      clearTimeout(timer)
      supabase.removeChannel(channel)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)
}
