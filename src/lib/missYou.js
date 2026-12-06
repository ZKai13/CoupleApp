import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from './supabase'
import { insertOrQueue, useOutbox } from './outbox'
import { useCachedState } from './cache'

// 今天 0 点(手机的本地时间),变成数据库认得的时间格式
function startOfToday() {
  const now = new Date()
  return new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString()
}

// "想你"按钮:今天两个人各点了几次 + 点一下的动作。
// 自己写的 hook(名字以 use 开头),把查数据库、实时同步这些事包起来,首页只管拿结果来用
export function useMissYou(userId) {
  // 数据库里今天的每一次:[{ id, from_user }]
  const [rows, setRows] = useCachedState('home:miss', [], { daily: true })
  // 刚按、还在送去数据库路上的(先算进去,画面不用等网络):[id, ...]
  const [sending, setSending] = useState([])
  // 连按的时候会同时问好几次数据库,回来的顺序不一定:只用"最后一次问的"那个答案,
  // 不然旧的答案(还没算到刚按的)会把数字盖小,看起来像少算了
  const askRef = useRef(0)

  const load = useCallback(() => {
    const ask = ++askRef.current
    supabase
      .from('miss_you')
      .select('id, from_user')
      .gte('created_at', startOfToday())
      .then(({ data, error }) => {
        if (error || ask !== askRef.current) return
        setRows(data ?? [])
        // 已经在数据库里的,就不用再记着"在路上"
        const ids = new Set((data ?? []).map((r) => r.id))
        setSending((list) => list.filter((id) => !ids.has(id)))
      })
  }, [])

  useEffect(() => {
    load()

    // 实时同步:对方一点,这边的次数马上 +1
    const channel = supabase
      .channel('home_miss_you')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'miss_you' }, load)
      .subscribe()

    // 放在后台过了午夜,回来时要从 0 重新算
    function onVisible() {
      if (document.visibilityState === 'visible') load()
    }
    document.addEventListener('visibilitychange', onVisible)

    return () => {
      supabase.removeChannel(channel)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [load])

  // 点一下:每一下都先给一个自己的编号(id),画面马上 +1。
  // 数据库拿回来的资料里出现了这个编号,就不再重复算;送失败才拿掉
  const send = useCallback(async () => {
    const id = crypto.randomUUID()
    setSending((list) => [...list, id])
    const { error, queued } = await insertOrQueue('miss_you', { id })
    // 失败:拿掉。放进待寄信箱了:改由下面"待寄的次数"算,也拿掉,不然会算两次
    if (error || queued) setSending((list) => list.filter((x) => x !== id))
    if (error) load()
  }, [load])

  // 还在待寄信箱里、今天按的:也算进"今天几次"
  const today = startOfToday()
  const waiting = useOutbox('miss_you').filter((x) => x.row.created_at >= today).length
  // 补送出去了(待寄的变少):重新拿一次,改成数据库里的数字
  const lastWaiting = useRef(waiting)
  useEffect(() => {
    if (waiting < lastWaiting.current) load()
    lastWaiting.current = waiting
  }, [waiting, load])

  const saved = new Set(rows.map((r) => r.id))
  const onTheWay = sending.filter((id) => !saved.has(id)).length
  return {
    mine: rows.filter((r) => r.from_user === userId).length + onTheWay + waiting,
    theirs: rows.filter((r) => r.from_user !== userId).length,
    send,
  }
}
